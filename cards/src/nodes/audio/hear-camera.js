/**
 * hear-camera: the listening half of a call, wired from smaller nodes: play the camera's sound
 * on this screen (play-incoming), and duck it while you speak (mic-level -> detect-speech ->
 * duck-while-speaking) when the speaker's Duck camera sound switch is on.
 * If this browser can't measure the mic, the call still works, just without ducking.
 * In:  { host (the card's shadow root), stream (the camera's sound), micTrack,
 *        settings() -> read-ducking's { on, holdMs, level, triggerDb } }
 * Out: stop()
 */
import { playIncoming } from "./play-incoming.js";
import { micLevel } from "./mic-level.js";
import { detectSpeech } from "./detect-speech.js";
import { duckWhileSpeaking } from "./duck-while-speaking.js";

export function hearCamera({ host, stream, micTrack, settings }) {
  const player = playIncoming(host, stream);
  let stopDucking = () => {};
  try {
    const level = micLevel(micTrack);
    stopDucking = duckWhileSpeaking({
      player,
      settings,
      detect: (onChange) => detectSpeech({ level, settings, onChange }),
    });
  } catch (err) {
    console.warn("[go2rtc-talk] can't measure the mic, so no ducking:", err?.name || err);
  }
  return () => {
    stopDucking();
    player.stop();
  };
}
