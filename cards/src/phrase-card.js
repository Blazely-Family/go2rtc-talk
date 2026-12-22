/**
 * phrase-card: <go2rtc-phrase-card>, one quick-reply tile. A tap speaks the phrase through the
 * camera's speaker, then runs the phrase's follow-up action. The phrase goes through Home Assistant
 * when the speaker has a media player set, otherwise over this screen's own go2rtc line (see
 * createSpokenSession). Everything shared with the other tiles is in speaker-tile-card.js.
 */
import { SpeakerTileCard } from "./speaker-tile-card.js";
import { firstSpeakerEntity } from "./talk-card.js";
import { readPhraseConfig } from "./nodes/config/read-phrase-config.js";
import { PHRASE_FORM } from "./nodes/config/editor-schemas.js";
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
    return this.createSpokenSession({
      phrase: () => this.config.phrase,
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
