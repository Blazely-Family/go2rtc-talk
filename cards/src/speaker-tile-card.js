/**
 * speaker-tile-card: what all the cards have in common, as a base class. It
 *   - reads the speaker settings and finds the speaker (resolve-speaker) once Home Assistant is ready,
 *   - follows who has the camera's speaker (read-speaker-state, or watch-go2rtc-busy without the
 *     integration),
 *   - draws the tile (render-tile) and re-draws only when something it shows has changed,
 *   - wires presses (press-control) and ends any talk when the card leaves the screen.
 * A subclass supplies the parts that differ:
 *   readConfig(raw) -> config        createSession(speaker) -> session (get/stop/dispose + its own verbs)
 *   pickView(state) -> view          pressHandlers() -> { mode, onToggle, onStart, onStop }
 *   sessionBusy() -> bool (true while this card is using the speaker)
 * Cards that speak text (Phrase, Reply) build their session with createSpokenSession(), which
 * picks the route: through Home Assistant when the speaker allows it (say-session), otherwise
 * over this screen's own line to go2rtc (phrase-session).
 */
import { resolveSpeaker } from "./nodes/speaker/resolve-speaker.js";
import { readSpeakerState } from "./nodes/speaker/read-speaker-state.js";
import { watchGo2rtcBusy } from "./nodes/speaker/watch-go2rtc-busy.js";
import { claimTurn, releaseTurn } from "./nodes/speaker/claim-turn.js";
import { openTalkLine } from "./nodes/line/talk-line.js";
import { takeTurn } from "./nodes/session/take-turn.js";
import { createPhraseSession } from "./nodes/session/phrase-session.js";
import { createSaySession } from "./nodes/session/say-session.js";
import { sayThroughHa } from "./nodes/speaker/say-through-ha.js";
import { fetchTtsClip } from "./nodes/audio/fetch-tts-clip.js";
import { clipToTrack } from "./nodes/audio/clip-to-track.js";
import { createTile, updateTile } from "./nodes/render/render-tile.js";
import { attachPress } from "./nodes/input/press-control.js";
import { loadHaElements } from "./nodes/ha/load-ha-elements.js";
import { STYLES } from "./nodes/render/styles.js";

const UNKNOWN_STATE = { known: false, busy: false, from: null, kind: null };

export class SpeakerTileCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._clientId = globalThis.crypto?.randomUUID?.() || String(Math.random()).slice(2);
    this._speakerState = UNKNOWN_STATE;
    this._go2rtcBusy = false;
    this._speaker = null;
    this._session = null;
    this._lastViewKey = "";
    this._onVisibility = () => { if (document.visibilityState === "hidden") this.stopUsingSpeaker(); };
  }

  // ---- Home Assistant card API -----------------------------------------------------------
  setConfig(raw) {
    this._config = this.readConfig(raw);   // throws a readable error for HA to show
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

  getCardSize() { return 1; }
  getGridOptions() { return { columns: 6, rows: 1, min_columns: 3, min_rows: 1 }; }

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
      openLine: () => openTalkLine({ wsUrl: speaker.wsUrl, iceServers: speaker.iceServers, listen }),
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
      afterSpoken,
    });
  }

  /** Ends whatever this card is doing with the speaker; the card stays ready for the next press. */
  stopUsingSpeaker() { this._session?.stop(); }

  /** Called by sessions on every change. */
  sessionChanged() { this._render(); }

  get hassObject() { return this._hass; }
  get config() { return this._config; }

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
      onChange: (busy) => { this._go2rtcBusy = busy; this._render(); },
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
        onToggle: () => { if (this._canPress()) press.onToggle?.(); },
        onStart: () => { if (this._canPress()) press.onStart?.(); },
        onStop: () => press.onStop?.(),
      });
    }
    const view = this._speakerError
      ? { icon: this._config.icon, primary: this._config.name, secondary: "Speaker not found", color: "var(--disabled-color)", disabled: true }
      : this.pickView({
        session: this._session?.get() || { state: "idle" },
        speakerState: this._speakerState,
        go2rtcBusy: this._go2rtcBusy,
        config: this._config,
        now: Date.now(),
      });
    const key = JSON.stringify(view);
    if (!force && key === this._lastViewKey) return;
    this._lastViewKey = key;
    this._view = view;
    updateTile(this._parts, view, press.mode);
  }

  _canPress() { return !!this._session && !this._view?.disabled; }
}
