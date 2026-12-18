/**
 * phrase-session: sends one spoken phrase to a camera's speaker, then runs the phrase's follow-up
 * action (for example opening the gate after "Come in").
 * States: idle -> starting -> speaking -> idle, or -> error (shown briefly, then idle).
 * The TTS clip is fetched while the line connects, so the wait is the longer of the two.
 * In:  { startTurn() -> Promise<turn>, loadClip() -> Promise<clip> (fetch-tts-clip + clip-to-track),
 *        onChange(snapshot), afterSpoken() (runs the follow-up action; may be a no-op) }
 * Out: { get(), run(), stop() (cuts the phrase short; no follow-up action), dispose() }
 *      snapshot = { state, reason? }
 */
import { createSessionState } from "./session-state.js";

export function createPhraseSession({ startTurn, loadClip, onChange, afterSpoken }) {
  const status = createSessionState(onChange);
  let active = null; // { turn, clip }

  async function run() {
    if (!["idle", "error"].includes(status.get().state)) return;
    status.set("starting");
    const [turnResult, clipResult] = await Promise.allSettled([startTurn(), loadClip()]);
    const turn = turnResult.value;
    const clip = clipResult.value;
    if (turnResult.status === "rejected" || clipResult.status === "rejected") {
      clip?.stop();
      await turn?.end();
      status.fail((turnResult.reason || clipResult.reason)?.message || "failed");
      return;
    }

    active = { turn, clip };
    let spoken = false;
    try {
      await turn.line.setTrack(clip.track);
      status.set("speaking");
      await clip.play();
      spoken = true;
    } catch (err) {
      console.warn("[go2rtc-talk] phrase playback failed:", err?.message || err);
    }
    clip.stop();
    await turn.end();
    active = null;
    if (!spoken) { status.fail("playback failed"); return; }
    status.set("idle");
    if (!stopped) afterSpoken?.();
  }

  let stopped = false;
  async function stop() {
    if (!active) return;
    stopped = true;
    active.clip.stop(); // ends play(); run() then ends the turn and goes back to idle
  }

  return {
    get: status.get,
    run: () => { stopped = false; return run(); },
    stop,
    async dispose() { await stop(); status.dispose(); },
  };
}
