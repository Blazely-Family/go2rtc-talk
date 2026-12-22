/**
 * say-session: the Home Assistant way to send one spoken phrase (see say-through-ha.js), then run
 * the phrase's follow-up action. Used instead of phrase-session when the speaker lets Home
 * Assistant speak, so phrases and replies work on screens that can't reach go2rtc.
 * States: idle -> speaking -> idle, or -> error (shown briefly, then idle).
 * stop() does nothing: a message already handed to Home Assistant plays to the end, even if
 * this screen turns off.
 * In:  { say() -> Promise (resolves when spoken), onChange(snapshot), afterSpoken() (may be a no-op) }
 * Out: { get(), run(), stop(), dispose() }; snapshot = { state, reason? }
 */
import { createSessionState } from "./session-state.js";

export function createSaySession({ say, onChange, afterSpoken }) {
  const status = createSessionState(onChange);

  async function run() {
    if (!["idle", "error"].includes(status.get().state)) return;
    status.set("speaking");
    try {
      await say();
    } catch (err) {
      status.fail(err?.message || "say failed");
      return;
    }
    status.set("idle");
    afterSpoken?.();
  }

  return {
    get: status.get,
    run,
    async stop() {},
    dispose() { status.dispose(); },
  };
}
