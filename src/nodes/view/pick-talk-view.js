/**
 * pick-talk-view: what the Talk tile shows right now.
 * In:  { session snapshot (voice-session), speakerState (read-speaker-state), go2rtcBusy (bool),
 *        config (read-talk-config), now (ms) }
 * Out: view = { icon, primary, secondary, color, active (filled icon), disabled (presses ignored) }
 */
import { describeBusy } from "./describe-busy.js";
import { describeError } from "./describe-error.js";
import { pickColor, IDLE_FALLBACK, ACTIVE_COLOR, DISABLED_COLOR } from "./pick-color.js";

export function pickTalkView({ session, speakerState, go2rtcBusy, config, now }) {
  const base = { icon: config.icon, primary: config.name, active: false, disabled: false };
  const idleColor = pickColor(config.color, IDLE_FALLBACK);

  if (session.state === "live") {
    const elapsed = formatElapsed(now - (session.startedAt ?? now));
    const hint = config.press === "hold" ? "Talking" : "Live · tap to end";
    return { ...base, secondary: `${hint} · ${elapsed}`, color: ACTIVE_COLOR, active: true };
  }
  if (session.state === "starting") return { ...base, secondary: "Connecting…", color: ACTIVE_COLOR };
  if (session.state === "error") return { ...base, secondary: describeError(session.reason), color: idleColor };

  const busy = describeBusy(speakerState, go2rtcBusy);
  if (busy) return { ...base, icon: "mdi:microphone-off", secondary: busy, color: DISABLED_COLOR, disabled: true };

  return { ...base, secondary: config.press === "hold" ? "Hold to talk" : "Tap to talk", color: idleColor };
}

export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
