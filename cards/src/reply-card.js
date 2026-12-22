/**
 * reply-card: <go2rtc-reply-card>, the Write Reply tile. A tap opens a pop-up on this screen;
 * whatever is typed there is spoken by the camera's speaker, over the same go2rtc line and with the
 * same "who has the speaker" rules as the Talk and Phrase tiles. Only the screen that opened the
 * pop-up sees it, and the text never passes through a helper or an automation.
 * Everything shared with the other tiles is in speaker-tile-card.js; this file wires the pop-up
 * (reply-dialog) to a phrase session that speaks the typed text.
 */
import { SpeakerTileCard } from "./speaker-tile-card.js";
import { firstSpeakerEntity } from "./talk-card.js";
import { readReplyConfig } from "./nodes/config/read-reply-config.js";
import { REPLY_FORM } from "./nodes/config/editor-schemas.js";
import { createPhraseSession } from "./nodes/session/phrase-session.js";
import { fetchTtsClip } from "./nodes/audio/fetch-tts-clip.js";
import { clipToTrack } from "./nodes/audio/clip-to-track.js";
import { pickPhraseView } from "./nodes/view/pick-phrase-view.js";
import { openReplyDialog } from "./nodes/dialog/reply-dialog.js";

export class Go2rtcReplyCard extends SpeakerTileCard {
  static getConfigForm() { return REPLY_FORM; }
  static getStubConfig(hass) {
    const engine = Object.keys(hass?.states || {}).find((id) => id.startsWith("tts.")) || "";
    return { entity: firstSpeakerEntity(hass) || "", tts_engine: engine };
  }

  readConfig(raw) { return readReplyConfig(raw); }

  createSession() {
    return createPhraseSession({
      startTurn: () => this.startTurn("phrase"),
      loadClip: async () => clipToTrack(await fetchTtsClip(this.hassObject, { ...this.config.voice, message: this._text })),
      onChange: () => this.sessionChanged(),
    });
  }

  pickView(state) { return pickPhraseView(state); }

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
}
