/**
 * detect-speech: says when you start and stop speaking into the mic. You are speaking from the
 * first loud moment, and stop once it has been quiet for the hold time (so gaps between words,
 * and the camera's late echo of your last word, still count as speaking).
 * Settings are read on every check, so changes made while talking apply straight away.
 * In:  { level: { db(), close() } (mic-level), settings() -> { holdMs, triggerDb },
 *        onChange(speaking: bool), everyMs = 20 }, deps (tests only: { now, setInterval, clearInterval })
 * Out: stop() (also closes the level meter)
 */
const CHECK_EVERY_MS = 20;

export function detectSpeech({ level, settings, onChange, everyMs = CHECK_EVERY_MS }, deps = {}) {
  const { now = () => Date.now(), setInterval: every = globalThis.setInterval, clearInterval: cancel = globalThis.clearInterval } = deps;
  let speaking = false;
  let lastLoud = -Infinity;

  const timer = every(() => {
    const { holdMs, triggerDb } = settings();
    const t = now();
    if (level.db() >= triggerDb) lastLoud = t;
    const next = t - lastLoud <= holdMs;
    if (next !== speaking) {
      speaking = next;
      onChange(speaking);
    }
  }, everyMs);

  return () => {
    cancel(timer);
    level.close();
  };
}
