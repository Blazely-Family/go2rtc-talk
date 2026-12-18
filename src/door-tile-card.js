/**
 * door-tile-card: what both cards have in common, as a base class. It
 *   - reads the door settings and finds the door (resolve-door) once Home Assistant is ready,
 *   - follows who has the door's speaker (read-door-state, or watch-go2rtc-busy without the
 *     integration),
 *   - draws the tile (render-tile) and re-draws only when something it shows has changed,
 *   - wires presses (press-control) and ends any talk when the card leaves the screen.
 * A subclass supplies the parts that differ:
 *   readConfig(raw) -> config        createSession(door) -> session (get/stop/dispose + its own verbs)
 *   pickView(state) -> view          pressHandlers() -> { mode, onToggle, onStart, onStop }
 *   sessionBusy() -> bool (true while this card is using the speaker)
 */
import { resolveDoor } from "./nodes/door/resolve-door.js";
import { readDoorState } from "./nodes/door/read-door-state.js";
import { watchGo2rtcBusy } from "./nodes/door/watch-go2rtc-busy.js";
import { claimTurn, releaseTurn } from "./nodes/door/claim-turn.js";
import { openTalkLine } from "./nodes/line/talk-line.js";
import { takeTurn } from "./nodes/session/take-turn.js";
import { createTile, updateTile } from "./nodes/render/render-tile.js";
import { attachPress } from "./nodes/input/press-control.js";
import { loadHaElements } from "./nodes/ha/load-ha-elements.js";
import { STYLES } from "./nodes/render/styles.js";

const UNKNOWN_STATE = { known: false, busy: false, from: null, kind: null };

export class DoorTileCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._clientId = globalThis.crypto?.randomUUID?.() || String(Math.random()).slice(2);
    this._doorState = UNKNOWN_STATE;
    this._go2rtcBusy = false;
    this._door = null;
    this._session = null;
    this._lastViewKey = "";
    this._onVisibility = () => { if (document.visibilityState === "hidden") this.stopUsingSpeaker(); };
  }

  // ---- Home Assistant card API -----------------------------------------------------------
  setConfig(raw) {
    this._config = this.readConfig(raw);   // throws a readable error for HA to show
    this._teardownDoor();
    this._render(true);
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._door && !this._resolving) this._resolveDoor();
    const next = this._door ? readDoorState(hass, this._door) : UNKNOWN_STATE;
    if (next.busy !== this._doorState.busy || next.from !== this._doorState.from || next.kind !== this._doorState.kind) {
      this._doorState = next;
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
  /** A turn on this door's speaker: claim it, then open the line (see take-turn.js).
   *  listen: also bring the camera's sound back on the same line (a call). */
  startTurn(kind, { listen = false } = {}) {
    const door = this._door;
    const who = { clientId: this._clientId, from: this._config.from || this._hass?.user?.name || "A panel", kind };
    return takeTurn({
      claim: () => claimTurn(this._hass, door, who),
      release: () => releaseTurn(this._hass, door, who),
      openLine: () => openTalkLine({ wsUrl: door.wsUrl, iceServers: door.iceServers, listen }),
    });
  }

  /** Ends whatever this card is doing with the speaker; the card stays ready for the next press. */
  stopUsingSpeaker() { this._session?.stop(); }

  /** Called by sessions on every change. */
  sessionChanged() { this._render(); }

  get hassObject() { return this._hass; }
  get config() { return this._config; }

  // ---- internals -------------------------------------------------------------------------
  async _resolveDoor() {
    if (!this._hass || !this._config) return;
    this._resolving = true;
    try {
      this._door = await resolveDoor(this._hass, this._config);
      this._session = this.createSession(this._door);
      this._doorState = readDoorState(this._hass, this._door);
      this._startWatching();
    } catch (err) {
      console.warn("[go2rtc-talk] door not found:", err?.message || err);
      this._doorError = true;
    } finally {
      this._resolving = false;
      this._render(true);
    }
  }

  _teardownDoor() {
    this._stopWatching?.();
    this._stopWatching = null;
    this.stopUsingSpeaker();
    this._session?.dispose();
    this._session = null;
    this._door = null;
    this._doorError = false;
    this._doorState = UNKNOWN_STATE;
    this._go2rtcBusy = false;
    if (this._hass) this._resolveDoor();
  }

  _startWatching() {
    if (this._stopWatching || !this._door || this._door.entityId || !this.isConnected) return;
    this._stopWatching = watchGo2rtcBusy({
      streamsUrl: this._door.streamsUrl,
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
    const view = this._doorError
      ? { icon: this._config.icon, primary: this._config.name, secondary: "Door not found", color: "var(--disabled-color)", disabled: true }
      : this.pickView({
        session: this._session?.get() || { state: "idle" },
        doorState: this._doorState,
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
