/**
 * go2rtc-talk-card: entry point. Registers the cards with Home Assistant:
 *   custom:go2rtc-talk-card    live talk from this panel's mic to a camera speaker
 *   custom:go2rtc-phrase-card  a quick-reply tile that speaks a TTS phrase through the same speaker
 *   custom:go2rtc-reply-card   a tile that opens a pop-up, and speaks whatever is typed there
 * All three send sound over go2rtc (WebRTC, send-only) and share who is using the speaker through the
 * go2rtc Talk integration. See README "How the code is laid out".
 */
import { Go2rtcTalkCard } from "./talk-card.js";
import { Go2rtcPhraseCard } from "./phrase-card.js";
import { Go2rtcReplyCard } from "./reply-card.js";

const VERSION = "0.5.0";

const CARDS = [
  { type: "go2rtc-talk-card", element: Go2rtcTalkCard, name: "go2rtc Talk", description: "Talk to a camera's speaker through go2rtc." },
  { type: "go2rtc-phrase-card", element: Go2rtcPhraseCard, name: "go2rtc Phrase", description: "Speak a text-to-speech phrase through a camera's speaker." },
  { type: "go2rtc-reply-card", element: Go2rtcReplyCard, name: "go2rtc Reply", description: "Type a message and have a camera's speaker say it." },
];

for (const card of CARDS) {
  if (!customElements.get(card.type)) customElements.define(card.type, card.element);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === card.type)) {
    window.customCards.push({ type: card.type, name: card.name, description: card.description, preview: false });
  }
}

console.info(`%c go2rtc-talk-card ${VERSION} `, "background: var(--primary-color, #03a9f4); color: #fff; border-radius: 4px;");
