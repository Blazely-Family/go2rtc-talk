/**
 * voice-session: one live talk from this panel's microphone to a camera's speaker.
 * States: idle -> starting -> live -> idle, or -> error (shown briefly, then idle).
 * The mic and the line start together; the mic is only put on the line once both are ready, and
 * both are switched off the moment the talk ends. A talk also ends by itself after maxMs, or if
 * the line drops.
 * When the line brings the camera's sound back (a call), it plays from the moment the talk is live
 * until it ends. listen also gets the mic track, so it can tell when you are speaking (ducking).
 * In:  { startTurn() -> Promise<turn> (take-turn bound to this speaker), openMic() -> Promise<mic>,
 *        listen(stream, micTrack) -> stop() (hear-camera bound to the card), maxMs, onChange(snapshot) }
 * Out: { get(), begin(), end(), stop() (same as end; used when the card leaves the screen),
 *        dispose() }   snapshot = { state, reason?, startedAt? }
 */
import { createSessionState } from "./session-state.js";

export function createVoiceSession({ startTurn, openMic, listen, maxMs, onChange }) {
  const status = createSessionState(onChange);
  let attempt = 0;      // bumps on every begin/end so a slow start that was cancelled cleans up
  let current = null;   // { turn, mic, maxTimer, unwatch, stopListening }

  async function begin() {
    if (!["idle", "error"].includes(status.get().state)) return;
    const mine = ++attempt;
    status.set("starting");
    const [turnResult, micResult] = await Promise.allSettled([startTurn(), openMic()]);
    const turn = turnResult.value;
    const mic = micResult.value;

    if (mine !== attempt || turnResult.status === "rejected" || micResult.status === "rejected") {
      mic?.stop();
      await turn?.end();
      if (mine !== attempt) return; // end() was pressed while starting; it already set idle
      status.fail((turnResult.reason || micResult.reason)?.message || "failed");
      return;
    }

    await turn.line.setTrack(mic.track);
    const stopListening = turn.line.incoming && listen ? listen(turn.line.incoming, mic.track) : () => {};
    const unwatch = turn.line.onClosed(() => finish("lost"));
    const maxTimer = maxMs > 0 ? setTimeout(() => finish(), maxMs) : null;
    current = { turn, mic, maxTimer, unwatch, stopListening };
    status.set("live", { startedAt: Date.now() });
  }

  async function finish(reason) {
    attempt++;
    const ending = current;
    current = null;
    if (ending) {
      clearTimeout(ending.maxTimer);
      ending.unwatch();
      ending.stopListening();
      ending.mic.stop();
      await ending.turn.end();
    }
    if (reason) status.fail(reason);
    else status.set("idle");
  }

  const end = () => (status.get().state === "starting" || current ? finish() : Promise.resolve());
  return {
    get: status.get,
    begin,
    end,
    stop: end,
    async dispose() { await end(); status.dispose(); },
  };
}
