/**
 * phrase-card: <go2rtc-phrase-card>, one quick-reply tile. A tap speaks the phrase through the
 * camera's speaker over the same go2rtc line the Talk card uses, then runs the phrase's follow-up
 * action. Everything shared with the Talk card is in speaker-tile-card.js.
 */
import { SpeakerTileCard } from "./speaker-tile-card.js";
import { firstSpeakerEntity } from "./talk-card.js";
import { readPhraseConfig } from "./nodes/config/read-phrase-config.js";
import { PHRASE_FORM } from "./nodes/config/editor-schemas.js";
import { createPhraseSession } from "./nodes/session/phrase-session.js";
import { fetchTtsClip } from "./nodes/audio/fetch-tts-clip.js";
import { clipToTrack } from "./nodes/audio/clip-to-track.js";
import { pickPhraseView } from "./nodes/view/pick-phrase-view.js";
import { fireAction } from "./nodes/ha/fire-action.js";

export class Go2rtcPhraseCard extends SpeakerTileCard {
  static getConfigForm() { return PHRASE_FORM; }
  static getStubConfig(hass) {
    const engine = Object.keys(hass?.states || {}).find((id) => id.startsWith("tts.")) || "";
    return { entity: firstSpeakerEntity(hass) || "", message: "Hello! Someone will be with you shortly.", tts_engine: engine };
  }

  readConfig(raw) { return readPhraseConfig(raw); }

  createSession() {
    return createPhraseSession({
      startTurn: () => this.startTurn("phrase"),
      loadClip: async () => clipToTrack(await fetchTtsClip(this.hassObject, this.config.phrase)),
      onChange: () => this.sessionChanged(),
      afterSpoken: () => fireAction(this, this.config.afterAction),
    });
  }

  pickView(state) { return pickPhraseView(state); }

  pressHandlers() {
    return { mode: "tap", onToggle: () => this._session?.run() };
  }

  sessionBusy() {
    const state = this._session?.get().state;
    return state === "starting" || state === "speaking";
  }
}
