/**
 * read-talk-config: reads the Talk card's settings and fills in defaults.
 * In:  raw card config
 * Out: { ...speaker settings (read-speaker-config), name, icon, color, press: "tap" | "hold", listen,
 *        noiseSuppression, maxMs }
 *   press "tap": tap to start talking, tap again to stop (two-way: you keep hearing the camera).
 *   press "hold": talk only while the button is held down (walkie-talkie).
 *   listen: bring the camera's sound back and play it on this screen while talking (a call).
 *           Default true; set false when another card on the page already plays the camera's sound.
 *   noise_suppression: ask the browser to clean background noise out of the mic. Default true;
 *           set false if voices come out robotic (some tablets suppress too hard).
 *   max_seconds: a talk ends by itself after this long (0 = never). Default 300.
 */
import { readSpeakerConfig } from "./read-speaker-config.js";

export const DEFAULT_MAX_SECONDS = 300;

export function readTalkConfig(raw) {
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
    maxMs: Math.max(0, maxSeconds) * 1000,
  };
}
