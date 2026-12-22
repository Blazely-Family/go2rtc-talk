// src/nodes/speaker/go2rtc-urls.js
function go2rtcUrls(baseUrl, stream) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "").replace(/\/api\/(ws|webrtc|streams)$/i, "");
  const src = "src=" + encodeURIComponent(stream);
  return {
    wsUrl: base.replace(/^http/i, "ws") + "/api/ws?" + src,
    streamsUrl: base + "/api/streams?" + src
  };
}

// src/nodes/speaker/resolve-speaker.js
async function resolveSpeaker(hass, config) {
  if (config.entity) {
    const info = await hass.callWS({ type: "go2rtc_talk/speaker", entity_id: config.entity });
    return makeSpeaker({ name: info.name, entityId: config.entity, url: info.url, stream: info.stream, canSay: !!info.say, config });
  }
  return makeSpeaker({ name: config.stream, entityId: null, url: config.url, stream: config.stream, canSay: false, config });
}
function makeSpeaker({ name, entityId, url, stream, canSay, config }) {
  return {
    canSay,
    key: entityId || `${url}#${stream}`,
    name,
    entityId,
    ...go2rtcUrls(url, stream),
    iceServers: config.ice_servers || []
  };
}

// src/nodes/speaker/sibling-state.js
function siblingState(hass, entityId, translationKey) {
  const deviceId = hass?.entities?.[entityId]?.device_id;
  if (!deviceId) return null;
  const sibling = Object.values(hass.entities).find(
    (e) => e.device_id === deviceId && e.translation_key === translationKey
  );
  const state = sibling && hass.states[sibling.entity_id]?.state;
  return state && state !== "unknown" && state !== "unavailable" ? state : null;
}

// src/nodes/speaker/read-speaker-state.js
var FROM_KEY = "talking_from";
var KIND_KEY = "talk_type";
function readSpeakerState(hass, speaker) {
  if (!speaker?.entityId) return { known: false, busy: false, from: null, kind: null };
  const busy = hass.states[speaker.entityId]?.state === "on";
  if (!busy) return { known: true, busy: false, from: null, kind: null };
  return {
    known: true,
    busy: true,
    from: siblingState(hass, speaker.entityId, FROM_KEY),
    kind: siblingState(hass, speaker.entityId, KIND_KEY)
  };
}

// src/nodes/speaker/poll-go2rtc-busy.js
var TIMEOUT_MS = 2500;
function countTalkers(streamInfo) {
  const consumers = streamInfo?.consumers || [];
  return consumers.filter((c) => {
    const medias = (c.medias || []).map((m) => String(m).toLowerCase());
    return medias.length > 0 && medias.every((m) => m.startsWith("audio"));
  }).length;
}
async function fetchTalkers(streamsUrl, fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(streamsUrl, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) return 0;
    return countTalkers(await res.json());
  } catch {
    return 0;
  }
}

// src/nodes/speaker/watch-go2rtc-busy.js
function watchGo2rtcBusy({ streamsUrl, shouldCheck, onChange, intervalMs = 3e3 }) {
  let last = false;
  let stopped = false;
  const check = async () => {
    if (stopped || !shouldCheck()) return;
    const busy = await fetchTalkers(streamsUrl) > 0;
    if (!stopped && busy !== last) {
      last = busy;
      onChange(busy);
    }
  };
  check();
  const timer = setInterval(check, intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

// src/nodes/speaker/claim-turn.js
async function claimTurn(hass, speaker, { clientId, from, kind }) {
  if (!speaker.entityId) {
    if (await fetchTalkers(speaker.streamsUrl) > 0) throw new Error("busy");
    return;
  }
  try {
    await hass.callService("go2rtc_talk", "claim", { client_id: clientId, from, kind }, { entity_id: speaker.entityId });
  } catch (err) {
    throw new Error(String(err?.translation_key || err?.message || err).includes("busy") ? "busy" : "claim failed");
  }
}
async function releaseTurn(hass, speaker, { clientId }) {
  if (!speaker.entityId) return;
  try {
    await hass.callService("go2rtc_talk", "release", { client_id: clientId }, { entity_id: speaker.entityId });
  } catch {
  }
}

// src/nodes/line/go2rtc-signal.js
function signalGo2rtc(pc, wsUrl, onError) {
  let closed = false;
  const ws = new WebSocket(wsUrl);
  const send = (type, value) => {
    if (!closed && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, value }));
  };
  pc.addEventListener("icecandidate", (e) => send("webrtc/candidate", e.candidate ? e.candidate.candidate : ""));
  ws.addEventListener("open", async () => {
    try {
      await pc.setLocalDescription(await pc.createOffer());
      send("webrtc/offer", pc.localDescription.sdp);
    } catch (err) {
      fail("offer: " + (err?.message || err));
    }
  });
  ws.addEventListener("message", (event) => {
    if (closed) return;
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.type === "webrtc/answer") {
      pc.setRemoteDescription({ type: "answer", sdp: msg.value }).catch((err) => fail("answer: " + err?.message));
    } else if (msg.type === "webrtc/candidate" && msg.value) {
      pc.addIceCandidate({ candidate: msg.value, sdpMid: "0" }).catch(() => {
      });
    } else if (msg.type === "error") {
      fail(String(msg.value || "go2rtc error"));
    }
  });
  ws.addEventListener("error", () => fail("could not reach go2rtc"));
  function fail(reason) {
    if (closed) return;
    onError?.(reason);
  }
  return {
    close() {
      closed = true;
      try {
        ws.close();
      } catch {
      }
    }
  };
}

// src/nodes/line/talk-line.js
var DEFAULT_TIMEOUT_MS = 1e4;
function openTalkLine({ wsUrl, iceServers = [], connectTimeoutMs = DEFAULT_TIMEOUT_MS, listen = false }, deps = {}) {
  const { RTCPeerConnection: PC = globalThis.RTCPeerConnection, MediaStream: Stream = globalThis.MediaStream, signal = signalGo2rtc } = deps;
  const pc = new PC({ iceServers });
  const incoming = listen ? new Stream() : null;
  if (listen) {
    pc.addTransceiver("audio", { direction: "recvonly" });
    pc.addEventListener("track", (e) => incoming.addTrack(e.track));
  }
  const transceiver = pc.addTransceiver("audio", { direction: "sendonly" });
  const closedListeners = /* @__PURE__ */ new Set();
  let open = true;
  let settle;
  const ready = new Promise((resolve, reject) => {
    settle = { resolve, reject };
  });
  ready.catch(() => {
  });
  const timer = setTimeout(() => shut("timed out connecting"), connectTimeoutMs);
  const signalling = signal(pc, wsUrl, (reason) => shut(reason));
  pc.addEventListener("connectionstatechange", () => {
    const state = pc.connectionState;
    if (state === "connected") {
      clearTimeout(timer);
      settle.resolve();
    } else if (state === "failed" || state === "closed") {
      shut("connection " + state);
    } else if (state === "disconnected") {
      setTimeout(() => {
        if (pc.connectionState === "disconnected") shut("connection lost");
      }, 4e3);
    }
  });
  function shut(reason) {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    signalling.close();
    try {
      pc.close();
    } catch {
    }
    settle.reject(new Error(reason || "closed"));
    closedListeners.forEach((fn) => fn(reason));
  }
  return {
    ready,
    setTrack: (track) => transceiver.sender.replaceTrack(track || null),
    incoming,
    isOpen: () => open,
    close: () => shut("closed"),
    onClosed(fn) {
      closedListeners.add(fn);
      return () => closedListeners.delete(fn);
    }
  };
}

// src/nodes/session/take-turn.js
async function takeTurn({ claim, release, openLine }) {
  await claim();
  let line;
  try {
    line = openLine();
    await line.ready;
  } catch (err) {
    line?.close();
    await release();
    console.warn("[go2rtc-talk] line failed:", err?.message || err);
    throw new Error("connect failed");
  }
  let ended = false;
  return {
    line,
    async end() {
      if (ended) return;
      ended = true;
      line.close();
      await release();
    }
  };
}

// src/nodes/session/session-state.js
var ERROR_SHOW_MS = 4e3;
function createSessionState(onChange, errorShowMs = ERROR_SHOW_MS) {
  let snapshot = { state: "idle" };
  let errorTimer = null;
  function set(state, details = {}) {
    clearTimeout(errorTimer);
    snapshot = { state, ...details };
    onChange?.(snapshot);
  }
  return {
    get: () => snapshot,
    set,
    fail(reason) {
      set("error", { reason });
      errorTimer = setTimeout(() => set("idle"), errorShowMs);
    },
    dispose() {
      clearTimeout(errorTimer);
    }
  };
}

// src/nodes/session/phrase-session.js
function createPhraseSession({ startTurn, loadClip, onChange, afterSpoken }) {
  const status = createSessionState(onChange);
  let active = null;
  async function run() {
    if (!["idle", "error"].includes(status.get().state)) return;
    status.set("starting");
    const [turnResult, clipResult] = await Promise.allSettled([startTurn(), loadClip()]);
    const turn = turnResult.value;
    const clip = clipResult.value;
    if (turnResult.status === "rejected" || clipResult.status === "rejected") {
      clip?.stop();
      await turn?.end();
      status.fail((turnResult.reason || clipResult.reason)?.message || "failed");
      return;
    }
    active = { turn, clip };
    let spoken = false;
    try {
      await turn.line.setTrack(clip.track);
      status.set("speaking");
      await clip.play();
      spoken = true;
    } catch (err) {
      console.warn("[go2rtc-talk] phrase playback failed:", err?.message || err);
    }
    clip.stop();
    await turn.end();
    active = null;
    if (!spoken) {
      status.fail("playback failed");
      return;
    }
    status.set("idle");
    if (!stopped) afterSpoken?.();
  }
  let stopped = false;
  async function stop() {
    if (!active) return;
    stopped = true;
    active.clip.stop();
  }
  return {
    get: status.get,
    run: () => {
      stopped = false;
      return run();
    },
    stop,
    async dispose() {
      await stop();
      status.dispose();
    }
  };
}

// src/nodes/session/say-session.js
function createSaySession({ say, onChange, afterSpoken }) {
  const status = createSessionState(onChange);
  async function run() {
    if (!["idle", "error"].includes(status.get().state)) return;
    status.set("speaking");
    try {
      await say();
    } catch (err) {
      status.fail(err?.message || "say failed");
      return;
    }
    status.set("idle");
    afterSpoken?.();
  }
  return {
    get: status.get,
    run,
    async stop() {
    },
    dispose() {
      status.dispose();
    }
  };
}

// src/nodes/speaker/say-through-ha.js
async function sayThroughHa(hass, speaker, { clientId, from }, phrase) {
  const data = { message: phrase.message, tts_engine: phrase.engine, from, client_id: clientId };
  if (phrase.language) data.language = phrase.language;
  if (phrase.options && Object.keys(phrase.options).length) data.options = phrase.options;
  try {
    await hass.callService("go2rtc_talk", "say", data, { entity_id: speaker.entityId });
  } catch (err) {
    const why = String(err?.translation_key || err?.message || err);
    console.warn("[go2rtc-talk] say failed:", why);
    throw new Error(why.includes("busy") ? "busy" : "say failed");
  }
}

// src/nodes/audio/fetch-tts-clip.js
function ttsMediaId({ engine, message, language, options }) {
  const params = new URLSearchParams({ message });
  if (language) params.set("language", language);
  for (const [key, value] of Object.entries(options || {})) params.set(key, String(value));
  return `media-source://tts/${engine}?${params.toString()}`;
}
async function fetchTtsClip(hass, phrase, fetchFn = globalThis.fetch) {
  try {
    const resolved = await hass.callWS({ type: "media_source/resolve_media", media_content_id: ttsMediaId(phrase) });
    const res = await fetchFn(hass.hassUrl(resolved.url));
    if (!res.ok) throw new Error(String(res.status));
    return await res.arrayBuffer();
  } catch (err) {
    console.warn("[go2rtc-talk] tts clip failed:", err?.message || err);
    throw new Error("tts failed");
  }
}

// src/nodes/audio/clip-to-track.js
var TAIL_MS = 300;
async function clipToTrack(bytes, AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext) {
  const ctx = new AudioCtx();
  const buffer = await ctx.decodeAudioData(bytes);
  const destination = ctx.createMediaStreamDestination();
  const [track] = destination.stream.getAudioTracks();
  let source = null;
  return {
    track,
    async play() {
      await ctx.resume();
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(destination);
      await new Promise((resolve) => {
        source.onended = resolve;
        source.start();
      });
      await new Promise((resolve) => setTimeout(resolve, TAIL_MS));
    },
    stop() {
      try {
        source?.stop();
      } catch {
      }
      track.stop();
      ctx.close().catch(() => {
      });
    }
  };
}

// src/nodes/render/render-tile.js
function createTile(root, styles) {
  root.innerHTML = `
    <style>${styles}</style>
    <ha-card>
      <div class="tile" role="button" tabindex="0">
        <ha-tile-icon><ha-icon slot="icon"></ha-icon></ha-tile-icon>
        <div class="info"><span class="primary"></span><span class="secondary"></span></div>
      </div>
    </ha-card>`;
  return {
    card: root.querySelector("ha-card"),
    tile: root.querySelector(".tile"),
    icon: root.querySelector("ha-icon"),
    primary: root.querySelector(".primary"),
    secondary: root.querySelector(".secondary")
  };
}
function updateTile(parts, view, press) {
  const { tile, icon, primary, secondary } = parts;
  if (icon.icon !== view.icon) icon.icon = view.icon;
  if (primary.textContent !== view.primary) primary.textContent = view.primary;
  if (secondary.textContent !== view.secondary) secondary.textContent = view.secondary;
  tile.style.setProperty("--tile-color", view.color);
  tile.classList.toggle("active", !!view.active);
  tile.classList.toggle("disabled", !!view.disabled);
  tile.classList.toggle("hold", press === "hold");
  tile.setAttribute("aria-disabled", view.disabled ? "true" : "false");
  tile.setAttribute("aria-label", `${view.primary}: ${view.secondary}`);
}

// src/nodes/input/press-control.js
function attachPress(element, { mode, onToggle, onStart, onStop }) {
  const listeners = [];
  const on = (type, fn, options) => {
    element.addEventListener(type, fn, options);
    listeners.push(() => element.removeEventListener(type, fn, options));
  };
  const isActivateKey = (e) => e.key === "Enter" || e.key === " ";
  on("contextmenu", (e) => e.preventDefault());
  if (mode === "hold") {
    let holding = false;
    const start = () => {
      if (!holding) {
        holding = true;
        onStart();
      }
    };
    const stop = () => {
      if (holding) {
        holding = false;
        onStop();
      }
    };
    on("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      element.setPointerCapture?.(e.pointerId);
      start();
    });
    on("pointerup", stop);
    on("pointercancel", stop);
    on("lostpointercapture", stop);
    on("keydown", (e) => {
      if (e.key === " " && !e.repeat) {
        e.preventDefault();
        start();
      }
    });
    on("keyup", (e) => {
      if (e.key === " ") {
        e.preventDefault();
        stop();
      }
    });
    on("blur", stop);
  } else {
    on("click", () => onToggle());
    on("keydown", (e) => {
      if (isActivateKey(e) && !e.repeat) {
        e.preventDefault();
        onToggle();
      }
    });
  }
  return () => listeners.forEach((off) => off());
}

// src/nodes/ha/load-ha-elements.js
var loading = null;
function loadHaElements() {
  if (customElements.get("ha-tile-icon")) return Promise.resolve();
  if (!loading) {
    const ready = customElements.whenDefined("ha-tile-icon");
    const giveUp = new Promise((resolve) => setTimeout(resolve, 1e4));
    const ask = (async () => {
      const helpers = await window.loadCardHelpers?.();
      try {
        helpers?.createCardElement({ type: "tile", entity: "sun.sun" });
      } catch {
      }
    })();
    loading = ask.then(() => Promise.race([ready, giveUp]));
  }
  return loading;
}

// src/nodes/render/styles.js
var STYLES = `
  :host { display: block; height: 100%; }
  ha-card { height: 100%; overflow: hidden; }
  .tile {
    display: flex; align-items: center; gap: 10px;
    height: 100%; box-sizing: border-box; padding: 10px;
    cursor: pointer; outline: none;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  }
  .tile.hold { touch-action: none; }
  .tile.disabled { cursor: default; }
  .tile:focus-visible { box-shadow: inset 0 0 0 2px var(--tile-color); border-radius: var(--ha-card-border-radius, 12px); }
  ha-tile-icon { flex: none; --tile-icon-color: var(--tile-color); }
  .tile.active ha-tile-icon { --tile-icon-opacity: 1; --tile-icon-hover-opacity: 1; }
  .tile.active ha-icon { color: var(--go2rtc-talk-active-icon-color, var(--primary-background-color)); }
  .info { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .primary, .secondary { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .primary {
    font-size: var(--ha-tile-info-primary-font-size, var(--ha-font-size-m, 14px));
    line-height: var(--ha-tile-info-primary-line-height, var(--ha-line-height-normal, 20px));
    font-weight: var(--ha-tile-info-primary-font-weight, var(--ha-font-weight-medium, 500));
    letter-spacing: var(--ha-tile-info-primary-letter-spacing, 0.1px);
    color: var(--ha-tile-info-primary-color, var(--primary-text-color));
  }
  .secondary {
    font-size: var(--ha-tile-info-secondary-font-size, var(--ha-font-size-s, 12px));
    line-height: var(--ha-tile-info-secondary-line-height, 16px);
    color: var(--ha-tile-info-secondary-color, var(--secondary-text-color));
  }
`;

// src/speaker-tile-card.js
var UNKNOWN_STATE = { known: false, busy: false, from: null, kind: null };
var SpeakerTileCard = class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._clientId = globalThis.crypto?.randomUUID?.() || String(Math.random()).slice(2);
    this._speakerState = UNKNOWN_STATE;
    this._go2rtcBusy = false;
    this._speaker = null;
    this._session = null;
    this._lastViewKey = "";
    this._onVisibility = () => {
      if (document.visibilityState === "hidden") this.stopUsingSpeaker();
    };
  }
  // ---- Home Assistant card API -----------------------------------------------------------
  setConfig(raw) {
    this._config = this.readConfig(raw);
    this._teardownSpeaker();
    this._render(true);
  }
  set hass(hass) {
    this._hass = hass;
    if (!this._speaker && !this._resolving) this._resolveSpeaker();
    const next = this._speaker ? readSpeakerState(hass, this._speaker) : UNKNOWN_STATE;
    if (next.busy !== this._speakerState.busy || next.from !== this._speakerState.from || next.kind !== this._speakerState.kind) {
      this._speakerState = next;
      this._render();
    }
  }
  getCardSize() {
    return 1;
  }
  getGridOptions() {
    return { columns: 6, rows: 1, min_columns: 3, min_rows: 1 };
  }
  connectedCallback() {
    loadHaElements().then(() => this._render(true));
    document.addEventListener("visibilitychange", this._onVisibility);
    this._startWatching();
  }
  disconnectedCallback() {
    document.removeEventListener("visibilitychange", this._onVisibility);
    this._stopWatching?.();
    this._stopWatching = null;
    this.stopUsingSpeaker();
  }
  // ---- for subclasses --------------------------------------------------------------------
  /** A turn on this speaker: claim it, then open the line (see take-turn.js).
   *  listen: also bring the camera's sound back on the same line (a call). */
  startTurn(kind, { listen = false } = {}) {
    const speaker = this._speaker;
    const who = { ...this._who(), kind };
    return takeTurn({
      claim: () => claimTurn(this._hass, speaker, who),
      release: () => releaseTurn(this._hass, speaker, who),
      openLine: () => openTalkLine({ wsUrl: speaker.wsUrl, iceServers: speaker.iceServers, listen })
    });
  }
  /** A session that speaks text. phrase() -> { engine, message, language?, options? } is read at
   *  each press (the Reply card's text changes every time); afterSpoken runs once it has played. */
  createSpokenSession({ phrase, afterSpoken }) {
    const speaker = this._speaker;
    const onChange = () => this.sessionChanged();
    if (speaker.canSay) {
      return createSaySession({ say: () => sayThroughHa(this._hass, speaker, this._who(), phrase()), onChange, afterSpoken });
    }
    return createPhraseSession({
      startTurn: () => this.startTurn("phrase"),
      loadClip: async () => clipToTrack(await fetchTtsClip(this._hass, phrase())),
      onChange,
      afterSpoken
    });
  }
  /** Ends whatever this card is doing with the speaker; the card stays ready for the next press. */
  stopUsingSpeaker() {
    this._session?.stop();
  }
  /** Called by sessions on every change. */
  sessionChanged() {
    this._render();
  }
  get hassObject() {
    return this._hass;
  }
  get config() {
    return this._config;
  }
  // ---- internals -------------------------------------------------------------------------
  _who() {
    return { clientId: this._clientId, from: this._config.from || this._hass?.user?.name || "A panel" };
  }
  async _resolveSpeaker() {
    if (!this._hass || !this._config) return;
    this._resolving = true;
    try {
      this._speaker = await resolveSpeaker(this._hass, this._config);
      this._session = this.createSession(this._speaker);
      this._speakerState = readSpeakerState(this._hass, this._speaker);
      this._startWatching();
    } catch (err) {
      console.warn("[go2rtc-talk] speaker not found:", err?.message || err);
      this._speakerError = true;
    } finally {
      this._resolving = false;
      this._render(true);
    }
  }
  _teardownSpeaker() {
    this._stopWatching?.();
    this._stopWatching = null;
    this.stopUsingSpeaker();
    this._session?.dispose();
    this._session = null;
    this._speaker = null;
    this._speakerError = false;
    this._speakerState = UNKNOWN_STATE;
    this._go2rtcBusy = false;
    if (this._hass) this._resolveSpeaker();
  }
  _startWatching() {
    if (this._stopWatching || !this._speaker || this._speaker.entityId || !this.isConnected) return;
    this._stopWatching = watchGo2rtcBusy({
      streamsUrl: this._speaker.streamsUrl,
      shouldCheck: () => document.visibilityState === "visible" && !this.sessionBusy(),
      onChange: (busy) => {
        this._go2rtcBusy = busy;
        this._render();
      }
    });
  }
  _render(force = false) {
    if (!this._config) return;
    if (!this._parts) {
      this._parts = createTile(this.shadowRoot, STYLES);
      this._detachPress = null;
    }
    const press = this.pressHandlers();
    if (force || this._pressMode !== press.mode) {
      this._detachPress?.();
      this._pressMode = press.mode;
      this._detachPress = attachPress(this._parts.tile, {
        mode: press.mode,
        onToggle: () => {
          if (this._canPress()) press.onToggle?.();
        },
        onStart: () => {
          if (this._canPress()) press.onStart?.();
        },
        onStop: () => press.onStop?.()
      });
    }
    const view = this._speakerError ? { icon: this._config.icon, primary: this._config.name, secondary: "Speaker not found", color: "var(--disabled-color)", disabled: true } : this.pickView({
      session: this._session?.get() || { state: "idle" },
      speakerState: this._speakerState,
      go2rtcBusy: this._go2rtcBusy,
      config: this._config,
      now: Date.now()
    });
    const key = JSON.stringify(view);
    if (!force && key === this._lastViewKey) return;
    this._lastViewKey = key;
    this._view = view;
    updateTile(this._parts, view, press.mode);
  }
  _canPress() {
    return !!this._session && !this._view?.disabled;
  }
};

// src/nodes/config/read-speaker-config.js
function readSpeakerConfig(raw) {
  const entity = raw.entity || null;
  const url = raw.url || null;
  const stream = raw.stream || null;
  if (!entity && !(url && stream)) {
    throw new Error("Set `entity` (a go2rtc Talk speaker), or `url` and `stream` for go2rtc directly.");
  }
  return {
    entity,
    url,
    stream,
    from: raw.from || null,
    ice_servers: Array.isArray(raw.ice_servers) ? raw.ice_servers : []
  };
}

// src/nodes/config/read-talk-config.js
var DEFAULT_MAX_SECONDS = 300;
function readTalkConfig(raw) {
  const press = raw.press === "hold" ? "hold" : "tap";
  const maxSeconds = Number.isFinite(Number(raw.max_seconds)) ? Number(raw.max_seconds) : DEFAULT_MAX_SECONDS;
  return {
    ...readSpeakerConfig(raw),
    name: raw.name || "Talk",
    icon: raw.icon || "mdi:microphone",
    color: raw.color || null,
    press,
    listen: raw.listen !== false,
    noiseSuppression: raw.noise_suppression !== false,
    maxMs: Math.max(0, maxSeconds) * 1e3
  };
}

// src/nodes/config/editor-schemas.js
var SPEAKER_FIELDS = [
  { name: "entity", selector: { entity: { filter: { integration: "go2rtc_talk", domain: "binary_sensor" } } } },
  {
    name: "",
    type: "expandable",
    title: "Without the integration",
    schema: [
      { name: "url", selector: { text: {} } },
      { name: "stream", selector: { text: {} } }
    ]
  }
];
var LOOK_FIELDS = [
  { name: "name", selector: { text: {} } },
  { name: "icon", selector: { icon: {} } },
  { name: "color", selector: { ui_color: {} } }
];
var LABELS = {
  entity: "Speaker (go2rtc Talk)",
  url: "go2rtc address, as this browser reaches it",
  stream: "go2rtc stream with the camera's speaker",
  name: "Name",
  icon: "Icon",
  color: "Colour",
  press: "How to talk",
  listen: "Hear the camera while talking (on this screen only)",
  noise_suppression: "Clean background noise from the microphone (turn off if voices sound robotic)",
  max_seconds: "Stop by itself after (seconds, 0 = never)",
  message: "Words to speak",
  tts_engine: "Text-to-speech",
  language: "Language (optional)",
  label: "Second line",
  after_action: "Then do",
  title: "Pop-up heading",
  placeholder: "Hint in the empty box",
  send_label: "Send button",
  max_length: "Longest message (characters)"
};
var computeLabel = (field) => LABELS[field.name] || field.name;
var TALK_FORM = {
  schema: [
    ...SPEAKER_FIELDS,
    ...LOOK_FIELDS,
    {
      name: "press",
      selector: {
        select: {
          mode: "list",
          options: [
            { value: "tap", label: "Tap to start, tap to stop (two-way)" },
            { value: "hold", label: "Hold to talk (walkie-talkie)" }
          ]
        }
      }
    },
    { name: "listen", default: true, selector: { boolean: {} } },
    { name: "noise_suppression", default: true, selector: { boolean: {} } },
    { name: "max_seconds", selector: { number: { min: 0, max: 3600, step: 10, mode: "box" } } }
  ],
  computeLabel
};
var PHRASE_FORM = {
  schema: [
    ...SPEAKER_FIELDS,
    { name: "message", required: true, selector: { text: { multiline: true } } },
    { name: "tts_engine", required: true, selector: { entity: { filter: { domain: "tts" } } } },
    { name: "language", selector: { text: {} } },
    ...LOOK_FIELDS,
    { name: "label", selector: { text: {} } },
    { name: "after_action", selector: { ui_action: {} } }
  ],
  computeLabel
};
var REPLY_FORM = {
  schema: [
    ...SPEAKER_FIELDS,
    { name: "tts_engine", required: true, selector: { entity: { filter: { domain: "tts" } } } },
    { name: "language", selector: { text: {} } },
    ...LOOK_FIELDS,
    { name: "label", selector: { text: {} } },
    {
      name: "",
      type: "expandable",
      title: "Pop-up",
      schema: [
        { name: "title", selector: { text: {} } },
        { name: "placeholder", selector: { text: {} } },
        { name: "send_label", selector: { text: {} } },
        { name: "max_length", selector: { number: { min: 10, max: 1e3, step: 10, mode: "box" } } }
      ]
    }
  ],
  computeLabel
};

// src/nodes/session/voice-session.js
function createVoiceSession({ startTurn, openMic: openMic2, listen, maxMs, onChange }) {
  const status = createSessionState(onChange);
  let attempt = 0;
  let current = null;
  async function begin() {
    if (!["idle", "error"].includes(status.get().state)) return;
    const mine = ++attempt;
    status.set("starting");
    const [turnResult, micResult] = await Promise.allSettled([startTurn(), openMic2()]);
    const turn = turnResult.value;
    const mic = micResult.value;
    if (mine !== attempt || turnResult.status === "rejected" || micResult.status === "rejected") {
      mic?.stop();
      await turn?.end();
      if (mine !== attempt) return;
      status.fail((turnResult.reason || micResult.reason)?.message || "failed");
      return;
    }
    await turn.line.setTrack(mic.track);
    const stopListening = turn.line.incoming && listen ? listen(turn.line.incoming, mic.track) : () => {
    };
    const unwatch = turn.line.onClosed(() => finish("lost"));
    const maxTimer = maxMs > 0 ? setTimeout(() => finish(), maxMs) : null;
    current = { turn, mic, maxTimer, unwatch, stopListening };
    status.set("live", { startedAt: Date.now() });
  }
  async function finish(reason) {
    attempt++;
    const ending = current;
    current = null;
    if (ending) {
      clearTimeout(ending.maxTimer);
      ending.unwatch();
      ending.stopListening();
      ending.mic.stop();
      await ending.turn.end();
    }
    if (reason) status.fail(reason);
    else status.set("idle");
  }
  const end = () => status.get().state === "starting" || current ? finish() : Promise.resolve();
  return {
    get: status.get,
    begin,
    end,
    stop: end,
    async dispose() {
      await end();
      status.dispose();
    }
  };
}

// src/nodes/audio/open-mic.js
function micConstraints({ noiseSuppression = true } = {}) {
  return {
    audio: {
      echoCancellation: { ideal: true },
      noiseSuppression: { ideal: noiseSuppression },
      autoGainControl: { ideal: true },
      channelCount: { ideal: 1 }
    },
    video: false
  };
}
async function openMic(options = {}, mediaDevices = globalThis.navigator?.mediaDevices) {
  if (!mediaDevices?.getUserMedia) throw new Error("no mic");
  let stream;
  try {
    stream = await mediaDevices.getUserMedia(micConstraints(options));
  } catch (err) {
    throw new Error(err?.name === "NotAllowedError" ? "mic blocked" : "no mic");
  }
  const [track] = stream.getAudioTracks();
  return { track, stop: () => stream.getTracks().forEach((t) => t.stop()) };
}

// src/nodes/audio/play-incoming.js
function playIncoming(host, stream) {
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.hidden = true;
  audio.srcObject = stream;
  host.appendChild(audio);
  audio.play().catch((err) => console.warn("[go2rtc-talk] incoming sound blocked:", err?.name || err));
  return {
    setVolume(volume) {
      const wanted = Math.min(1, Math.max(0, volume));
      audio.volume = wanted;
      audio.muted = wanted < 1 && Math.abs(audio.volume - wanted) > 0.01;
    },
    stop() {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
    }
  };
}

// src/nodes/audio/mic-level.js
var FFT_SIZE = 1024;
var SILENT_DB = -100;
function micLevel(track, deps = {}) {
  const { AudioContext: Ctx = globalThis.AudioContext || globalThis.webkitAudioContext, MediaStream: Stream = globalThis.MediaStream } = deps;
  const ctx = new Ctx();
  ctx.resume?.().catch(() => {
  });
  const source = ctx.createMediaStreamSource(new Stream([track]));
  const analyser = ctx.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  source.connect(analyser);
  const samples = new Float32Array(FFT_SIZE);
  return {
    db() {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      const rms = Math.sqrt(sum / samples.length);
      return rms > 0 ? Math.max(SILENT_DB, 20 * Math.log10(rms)) : SILENT_DB;
    },
    close() {
      source.disconnect();
      ctx.close?.().catch(() => {
      });
    }
  };
}

// src/nodes/audio/detect-speech.js
var CHECK_EVERY_MS = 20;
function detectSpeech({ level, settings, onChange, everyMs = CHECK_EVERY_MS }, deps = {}) {
  const { now = () => Date.now(), setInterval: every = globalThis.setInterval, clearInterval: cancel = globalThis.clearInterval } = deps;
  let speaking = false;
  let lastLoud = -Infinity;
  const timer = every(() => {
    const { holdMs, triggerDb } = settings();
    const t = now();
    if (level.db() >= triggerDb) lastLoud = t;
    const next = t - lastLoud <= holdMs;
    if (next !== speaking) {
      speaking = next;
      onChange(speaking);
    }
  }, everyMs);
  return () => {
    cancel(timer);
    level.close();
  };
}

// src/nodes/audio/duck-while-speaking.js
function duckWhileSpeaking({ player, detect, settings }) {
  const stopDetecting = detect((speaking) => {
    const { on, level } = settings();
    player.setVolume(speaking && on ? level : 1);
  });
  return () => {
    stopDetecting();
    player.setVolume(1);
  };
}

// src/nodes/audio/hear-camera.js
function hearCamera({ host, stream, micTrack, settings }) {
  const player = playIncoming(host, stream);
  let stopDucking = () => {
  };
  try {
    const level = micLevel(micTrack);
    stopDucking = duckWhileSpeaking({
      player,
      settings,
      detect: (onChange) => detectSpeech({ level, settings, onChange })
    });
  } catch (err) {
    console.warn("[go2rtc-talk] can't measure the mic, so no ducking:", err?.name || err);
  }
  return () => {
    stopDucking();
    player.stop();
  };
}

// src/nodes/speaker/read-ducking.js
var DUCK_DEFAULTS = { holdMs: 600, level: 0.1, triggerDb: -40 };
function readDucking(hass, speaker) {
  const id = speaker?.entityId;
  if (!id) return { on: false, ...DUCK_DEFAULTS };
  return {
    on: siblingState(hass, id, "duck") === "on",
    holdMs: numberOr(siblingState(hass, id, "duck_hold"), DUCK_DEFAULTS.holdMs),
    level: numberOr(siblingState(hass, id, "duck_level"), DUCK_DEFAULTS.level * 100) / 100,
    triggerDb: numberOr(siblingState(hass, id, "duck_trigger"), DUCK_DEFAULTS.triggerDb)
  };
}
function numberOr(value, fallback) {
  const n = Number(value);
  return value !== null && Number.isFinite(n) ? n : fallback;
}

// src/nodes/view/describe-busy.js
function describeBusy(speakerState, go2rtcBusy) {
  if (speakerState.busy) {
    const who = speakerState.from || "Someone";
    return speakerState.kind === "phrase" ? `${who} is sending a phrase` : `${who} is talking`;
  }
  return go2rtcBusy ? "Someone is talking" : null;
}

// src/nodes/view/describe-error.js
var WORDS = {
  busy: "Speaker busy",
  "mic blocked": "Microphone blocked",
  "no mic": "No microphone",
  "connect failed": "Couldn't reach the camera",
  "claim failed": "Couldn't reach Home Assistant",
  lost: "Connection lost",
  "tts failed": "Couldn't make the speech",
  "playback failed": "Couldn't play the speech",
  "say failed": "Couldn't play the speech"
};
function describeError(reason) {
  return WORDS[reason] || "Something went wrong";
}

// src/nodes/view/pick-color.js
var NAMED = /^[a-z]+(-[a-z]+)*$/;
function pickColor(setting, fallback) {
  if (!setting) return fallback;
  if (NAMED.test(setting) && !["none", "inherit", "transparent", "currentcolor"].includes(setting)) {
    return `var(--${setting}-color)`;
  }
  return setting;
}
var IDLE_FALLBACK = "var(--primary-color)";
var ACTIVE_COLOR = "var(--state-active-color, var(--amber-color))";
var DISABLED_COLOR = "var(--disabled-color)";

// src/nodes/view/pick-talk-view.js
function pickTalkView({ session, speakerState, go2rtcBusy, config, now }) {
  const base = { icon: config.icon, primary: config.name, active: false, disabled: false };
  const idleColor = pickColor(config.color, IDLE_FALLBACK);
  if (session.state === "live") {
    const elapsed = formatElapsed(now - (session.startedAt ?? now));
    const hint = config.press === "hold" ? "Talking" : "Live \xB7 tap to end";
    return { ...base, secondary: `${hint} \xB7 ${elapsed}`, color: ACTIVE_COLOR, active: true };
  }
  if (session.state === "starting") return { ...base, secondary: "Connecting\u2026", color: ACTIVE_COLOR };
  if (session.state === "error") return { ...base, secondary: describeError(session.reason), color: idleColor };
  const busy = describeBusy(speakerState, go2rtcBusy);
  if (busy) return { ...base, icon: "mdi:microphone-off", secondary: busy, color: DISABLED_COLOR, disabled: true };
  return { ...base, secondary: config.press === "hold" ? "Hold to talk" : "Tap to talk", color: idleColor };
}
function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1e3));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// src/talk-card.js
var TICK_MS = 1e3;
var Go2rtcTalkCard = class extends SpeakerTileCard {
  static getConfigForm() {
    return TALK_FORM;
  }
  static getStubConfig(hass) {
    return { entity: firstSpeakerEntity(hass) || "" };
  }
  readConfig(raw) {
    return readTalkConfig(raw);
  }
  createSession() {
    return createVoiceSession({
      startTurn: () => this.startTurn("voice", { listen: this.config.listen }),
      openMic: () => openMic({ noiseSuppression: this.config.noiseSuppression }),
      listen: (stream, micTrack) => hearCamera({
        host: this.shadowRoot,
        stream,
        micTrack,
        settings: () => readDucking(this._hass, this._speaker)
      }),
      maxMs: this.config.maxMs,
      onChange: (snapshot) => {
        this._tick(snapshot.state === "live");
        this.sessionChanged();
      }
    });
  }
  pickView(state) {
    return pickTalkView(state);
  }
  pressHandlers() {
    return {
      mode: this.config.press,
      onToggle: () => {
        const state = this._session?.get().state;
        if (state === "live" || state === "starting") this._session.end();
        else this._session?.begin();
      },
      onStart: () => this._session?.begin(),
      onStop: () => this._session?.end()
    };
  }
  sessionBusy() {
    const state = this._session?.get().state;
    return state === "starting" || state === "live";
  }
  stopUsingSpeaker() {
    this._tick(false);
    super.stopUsingSpeaker();
  }
  /** While live, re-draw every second so the clock on the tile moves. */
  _tick(on) {
    clearInterval(this._ticker);
    this._ticker = on ? setInterval(() => this._render(), TICK_MS) : null;
  }
};
function firstSpeakerEntity(hass) {
  return Object.values(hass?.entities || {}).find((e) => e.platform === "go2rtc_talk" && e.entity_id.startsWith("binary_sensor."))?.entity_id;
}

// src/nodes/config/read-phrase-config.js
function readPhraseConfig(raw) {
  if (!raw.message) throw new Error("Set `message`: the words to speak.");
  if (!raw.tts_engine) throw new Error("Set `tts_engine`: a text-to-speech entity, e.g. tts.example.");
  return {
    ...readSpeakerConfig(raw),
    name: raw.name || raw.message,
    icon: raw.icon || "mdi:account-voice",
    color: raw.color || null,
    label: raw.label || "Send",
    phrase: {
      engine: raw.tts_engine,
      message: raw.message,
      language: raw.language || null,
      options: raw.tts_options || {}
    },
    afterAction: raw.after_action && raw.after_action.action !== "none" ? raw.after_action : null
  };
}

// src/nodes/view/pick-phrase-view.js
function pickPhraseView({ session, speakerState, go2rtcBusy, config }) {
  const base = { icon: config.icon, primary: config.name, active: false, disabled: false };
  const idleColor = pickColor(config.color, IDLE_FALLBACK);
  if (session.state === "speaking") return { ...base, secondary: "Speaking\u2026", color: ACTIVE_COLOR, active: true };
  if (session.state === "starting") return { ...base, secondary: "Getting ready\u2026", color: ACTIVE_COLOR, disabled: true };
  if (session.state === "error") return { ...base, secondary: describeError(session.reason), color: idleColor };
  const busy = describeBusy(speakerState, go2rtcBusy);
  if (busy) return { ...base, secondary: busy, color: DISABLED_COLOR, disabled: true };
  return { ...base, secondary: config.label, color: idleColor };
}

// src/nodes/ha/fire-action.js
function fireAction(element, actionConfig) {
  if (!actionConfig) return;
  element.dispatchEvent(new CustomEvent("hass-action", {
    bubbles: true,
    composed: true,
    detail: { config: { tap_action: actionConfig }, action: "tap" }
  }));
}

// src/phrase-card.js
var Go2rtcPhraseCard = class extends SpeakerTileCard {
  static getConfigForm() {
    return PHRASE_FORM;
  }
  static getStubConfig(hass) {
    const engine = Object.keys(hass?.states || {}).find((id) => id.startsWith("tts.")) || "";
    return { entity: firstSpeakerEntity(hass) || "", message: "Hello! Someone will be with you shortly.", tts_engine: engine };
  }
  readConfig(raw) {
    return readPhraseConfig(raw);
  }
  createSession() {
    return this.createSpokenSession({
      phrase: () => this.config.phrase,
      afterSpoken: () => fireAction(this, this.config.afterAction)
    });
  }
  pickView(state) {
    return pickPhraseView(state);
  }
  pressHandlers() {
    return { mode: "tap", onToggle: () => this._session?.run() };
  }
  sessionBusy() {
    const state = this._session?.get().state;
    return state === "starting" || state === "speaking";
  }
};

// src/nodes/config/read-reply-config.js
var DEFAULT_MAX_LENGTH = 200;
function readReplyConfig(raw) {
  if (!raw.tts_engine) throw new Error("Set `tts_engine`: a text-to-speech entity, e.g. tts.example.");
  const name = raw.name || "Write Reply";
  const maxLength = Number.isFinite(Number(raw.max_length)) && Number(raw.max_length) > 0 ? Math.round(Number(raw.max_length)) : DEFAULT_MAX_LENGTH;
  return {
    ...readSpeakerConfig(raw),
    name,
    icon: raw.icon || "mdi:message-text-outline",
    color: raw.color || null,
    label: raw.label || "Type a message",
    dialog: {
      title: raw.title || name,
      placeholder: raw.placeholder || "What should the speaker say?",
      sendLabel: raw.send_label || "Send",
      maxLength
    },
    voice: {
      engine: raw.tts_engine,
      language: raw.language || null,
      options: raw.tts_options || {}
    }
  };
}

// src/nodes/dialog/clean-reply-text.js
function cleanReplyText(raw, maxLength) {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength).trim();
  return text || null;
}

// src/nodes/dialog/dialog-styles.js
var DIALOG_STYLES = `
  dialog.reply {
    box-sizing: border-box;
    width: min(560px, calc(100vw - 32px));
    max-width: none;
    /* Near the top, so the on-screen keyboard never covers the box. */
    margin: max(16px, 8vh) auto auto;
    padding: 24px 24px 16px;
    border: none;
    border-radius: var(--ha-dialog-border-radius, var(--ha-border-radius-3xl, 24px));
    background: var(--ha-dialog-surface-background, var(--card-background-color, var(--primary-background-color)));
    color: var(--primary-text-color);
    font-family: var(--ha-font-family-body, inherit);
    box-shadow: var(--ha-dialog-box-shadow, 0 8px 32px rgba(0, 0, 0, 0.4));
  }
  dialog.reply::backdrop { background: var(--ha-dialog-scrim-color, rgba(0, 0, 0, 0.6)); }
  dialog.reply form { display: flex; flex-direction: column; gap: 16px; margin: 0; }
  dialog.reply .head { display: flex; align-items: center; gap: 8px; }
  dialog.reply h2 {
    flex: 1; margin: 0;
    font-size: var(--ha-font-size-xl, 22px);
    font-weight: var(--ha-font-weight-normal, 400);
    line-height: var(--ha-line-height-condensed, 28px);
  }
  dialog.reply .close {
    display: flex; align-items: center; justify-content: center;
    width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
    background: none; color: var(--secondary-text-color); cursor: pointer;
  }
  dialog.reply .close:hover { background: var(--secondary-background-color); }
  dialog.reply input {
    box-sizing: border-box; width: 100%;
    padding: 14px 16px;
    border: 1px solid var(--outline-color, var(--divider-color));
    border-radius: var(--ha-border-radius-md, 8px);
    background: var(--input-fill-color, var(--secondary-background-color));
    color: var(--primary-text-color);
    font: inherit; font-size: var(--ha-font-size-l, 16px);
    outline: none;
  }
  dialog.reply input:focus { border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
  dialog.reply .count { margin-top: -10px; text-align: right; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
  dialog.reply .actions { display: flex; justify-content: flex-end; gap: 8px; }
  dialog.reply .actions button {
    min-width: 72px; padding: 10px 16px; border: none;
    border-radius: var(--ha-border-radius-pill, 9999px);
    font: inherit; font-weight: var(--ha-font-weight-medium, 500);
    cursor: pointer;
  }
  dialog.reply .cancel { background: none; color: var(--primary-color); }
  dialog.reply .send { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  dialog.reply .send:disabled { opacity: 0.38; cursor: default; }
`;

// src/nodes/dialog/reply-dialog.js
var nextId = 0;
function outside(dialog, event) {
  const box = dialog.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}
function buildDialog(host, { title, placeholder, sendLabel, maxLength }) {
  if (!host.querySelector("style[data-reply-dialog]")) {
    const style = document.createElement("style");
    style.dataset.replyDialog = "";
    style.textContent = DIALOG_STYLES;
    host.appendChild(style);
  }
  const id = `reply-title-${nextId++}`;
  const dialog = document.createElement("dialog");
  dialog.className = "reply";
  dialog.setAttribute("aria-labelledby", id);
  dialog.innerHTML = `
    <form method="dialog">
      <div class="head">
        <h2 id="${id}"></h2>
        <button type="button" class="close" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      <input type="text" autocomplete="off" autocapitalize="sentences" enterkeyhint="send" spellcheck="true">
      <div class="count"></div>
      <div class="actions">
        <button type="button" class="cancel">Cancel</button>
        <button type="submit" class="send" disabled></button>
      </div>
    </form>`;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector(".send").textContent = sendLabel;
  const input = dialog.querySelector("input");
  input.placeholder = placeholder;
  input.maxLength = maxLength;
  host.appendChild(dialog);
  return {
    dialog,
    form: dialog.querySelector("form"),
    input,
    count: dialog.querySelector(".count"),
    send: dialog.querySelector(".send"),
    cancel: dialog.querySelector(".cancel"),
    close: dialog.querySelector(".close")
  };
}
function openReplyDialog(host, options) {
  const parts = buildDialog(host, options);
  let settle;
  const result = new Promise((resolve) => {
    settle = resolve;
  });
  let done = false;
  const finish = (text) => {
    if (done) return;
    done = true;
    parts.input.blur();
    if (parts.dialog.open) parts.dialog.close();
    parts.dialog.remove();
    settle(text);
  };
  const refresh = () => {
    const text = cleanReplyText(parts.input.value, options.maxLength);
    parts.send.disabled = !text;
    parts.count.textContent = `${parts.input.value.length} / ${options.maxLength}`;
  };
  parts.input.addEventListener("input", refresh);
  parts.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = cleanReplyText(parts.input.value, options.maxLength);
    if (text) finish(text);
  });
  parts.cancel.addEventListener("click", () => finish(null));
  parts.close.addEventListener("click", () => finish(null));
  parts.dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    finish(null);
  });
  parts.dialog.addEventListener("click", (e) => {
    if (e.target === parts.dialog && outside(parts.dialog, e)) finish(null);
  });
  parts.dialog.addEventListener("close", () => finish(null));
  refresh();
  parts.dialog.showModal();
  parts.input.focus();
  return { result, close: () => finish(null) };
}

// src/reply-card.js
var Go2rtcReplyCard = class extends SpeakerTileCard {
  static getConfigForm() {
    return REPLY_FORM;
  }
  static getStubConfig(hass) {
    const engine = Object.keys(hass?.states || {}).find((id) => id.startsWith("tts.")) || "";
    return { entity: firstSpeakerEntity(hass) || "", tts_engine: engine };
  }
  readConfig(raw) {
    return readReplyConfig(raw);
  }
  createSession() {
    return this.createSpokenSession({ phrase: () => ({ ...this.config.voice, message: this._text }) });
  }
  pickView(state) {
    return pickPhraseView(state);
  }
  pressHandlers() {
    return { mode: "tap", onToggle: () => this._askAndSend() };
  }
  sessionBusy() {
    const state = this._session?.get().state;
    return state === "starting" || state === "speaking";
  }
  disconnectedCallback() {
    this._dialog?.close();
    super.disconnectedCallback();
  }
  async _askAndSend() {
    if (this._dialog) return;
    this._dialog = openReplyDialog(this.shadowRoot, this.config.dialog);
    const text = await this._dialog.result;
    this._dialog = null;
    if (!text || !this._session) return;
    this._text = text;
    await this._session.run();
  }
};

// src/go2rtc-talk-card.js
var VERSION = "0.5.0";
var CARDS = [
  { type: "go2rtc-talk-card", element: Go2rtcTalkCard, name: "go2rtc Talk", description: "Talk to a camera's speaker through go2rtc." },
  { type: "go2rtc-phrase-card", element: Go2rtcPhraseCard, name: "go2rtc Phrase", description: "Speak a text-to-speech phrase through a camera's speaker." },
  { type: "go2rtc-reply-card", element: Go2rtcReplyCard, name: "go2rtc Reply", description: "Type a message and have a camera's speaker say it." }
];
for (const card of CARDS) {
  if (!customElements.get(card.type)) customElements.define(card.type, card.element);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === card.type)) {
    window.customCards.push({ type: card.type, name: card.name, description: card.description, preview: false });
  }
}
console.info(`%c go2rtc-talk-card ${VERSION} `, "background: var(--primary-color, #03a9f4); color: #fff; border-radius: 4px;");
