/**
 * read-reply-config: reads the Reply card's settings and fills in defaults.
 * In:  raw card config
 * Out: { ...speaker settings (read-speaker-config), name, icon, color, label,
 *        dialog: { title, placeholder, sendLabel, maxLength },
 *        voice: { engine, language, options } }
 *   tts_engine: the text-to-speech entity that says what was typed.
 *   label: the second line of the tile when idle (default "Type a message").
 *   title / placeholder / send_label: the pop-up's heading, empty-box hint and send button.
 *   max_length: the longest message the box accepts (default 200 characters).
 */
import { readSpeakerConfig } from "./read-speaker-config.js";

const DEFAULT_MAX_LENGTH = 200;

export function readReplyConfig(raw) {
  if (!raw.tts_engine) throw new Error("Set `tts_engine`: a text-to-speech entity, e.g. tts.example.");
  const name = raw.name || "Write Reply";
  const maxLength = Number.isFinite(Number(raw.max_length)) && Number(raw.max_length) > 0
    ? Math.round(Number(raw.max_length))
    : DEFAULT_MAX_LENGTH;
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
      maxLength,
    },
    voice: {
      engine: raw.tts_engine,
      language: raw.language || null,
      options: raw.tts_options || {},
    },
  };
}
