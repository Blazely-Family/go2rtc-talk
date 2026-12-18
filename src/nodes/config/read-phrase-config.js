/**
 * read-phrase-config: reads the Phrase card's settings and fills in defaults.
 * In:  raw card config
 * Out: { ...speaker settings (read-speaker-config), name, icon, color, label,
 *        phrase: { engine, message, language, options }, afterAction }
 *   tts_engine + message: what is spoken (any Home Assistant TTS entity).
 *   label: the second line of the tile when idle (default "Send").
 *   after_action: a normal Home Assistant action run once the phrase has played.
 */
import { readSpeakerConfig } from "./read-speaker-config.js";

export function readPhraseConfig(raw) {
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
      options: raw.tts_options || {},
    },
    afterAction: raw.after_action && raw.after_action.action !== "none" ? raw.after_action : null,
  };
}
