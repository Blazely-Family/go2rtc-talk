/**
 * talk-card: <go2rtc-talk-card>, the live Talk button. Tap to talk (two-way) or hold to talk,
 * from this panel's microphone to the camera's speaker. By default a talk is a call: the camera's
 * sound comes back on the same line and plays on this screen only, for as long as the talk lasts,
 * turned down while you speak when the speaker's Duck camera sound switch is on (hear-camera).
 * Everything shared with the Phrase card is in speaker-tile-card.js; this file only wires the voice
 * session and the clock on the tile.
 */
import { SpeakerTileCard } from "./speaker-tile-card.js";
import { readTalkConfig } from "./nodes/config/read-talk-config.js";
import { TALK_FORM } from "./nodes/config/editor-schemas.js";
import { createVoiceSession } from "./nodes/session/voice-session.js";
import { openMic } from "./nodes/audio/open-mic.js";
import { hearCamera } from "./nodes/audio/hear-camera.js";
import { readDucking } from "./nodes/speaker/read-ducking.js";
import { pickTalkView } from "./nodes/view/pick-talk-view.js";

const TICK_MS = 1000;

export class Go2rtcTalkCard extends SpeakerTileCard {
  static getConfigForm() { return TALK_FORM; }
  static getStubConfig(hass) { return { entity: firstSpeakerEntity(hass) || "" }; }

  readConfig(raw) { return readTalkConfig(raw); }

  createSession() {
    return createVoiceSession({
      startTurn: () => this.startTurn("voice", { listen: this.config.listen }),
      openMic: () => openMic({ noiseSuppression: this.config.noiseSuppression }),
      listen: (stream, micTrack) => hearCamera({
        host: this.shadowRoot,
        stream,
        micTrack,
        settings: () => readDucking(this._hass, this._speaker),
      }),
      maxMs: this.config.maxMs,
      onChange: (snapshot) => { this._tick(snapshot.state === "live"); this.sessionChanged(); },
    });
  }

  pickView(state) { return pickTalkView(state); }

  pressHandlers() {
    return {
      mode: this.config.press,
      onToggle: () => {
        const state = this._session?.get().state;
        if (state === "live" || state === "starting") this._session.end();
        else this._session?.begin();
      },
      onStart: () => this._session?.begin(),
      onStop: () => this._session?.end(),
    };
  }

  sessionBusy() {
    const state = this._session?.get().state;
    return state === "starting" || state === "live";
  }

  stopUsingSpeaker() { this._tick(false); super.stopUsingSpeaker(); }

  /** While live, re-draw every second so the clock on the tile moves. */
  _tick(on) {
    clearInterval(this._ticker);
    this._ticker = on ? setInterval(() => this._render(), TICK_MS) : null;
  }
}

export function firstSpeakerEntity(hass) {
  return Object.values(hass?.entities || {}).find((e) => e.platform === "go2rtc_talk" && e.entity_id.startsWith("binary_sensor."))?.entity_id;
}
