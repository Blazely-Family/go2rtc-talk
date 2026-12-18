/**
 * pick-phrase-view: what a Phrase tile shows right now.
 * In:  { session snapshot (phrase-session), speakerState, go2rtcBusy, config (read-phrase-config) }
 * Out: view = { icon, primary, secondary, color, active, disabled }
 */
import { describeBusy } from "./describe-busy.js";
import { describeError } from "./describe-error.js";
import { pickColor, IDLE_FALLBACK, ACTIVE_COLOR, DISABLED_COLOR } from "./pick-color.js";

export function pickPhraseView({ session, speakerState, go2rtcBusy, config }) {
  const base = { icon: config.icon, primary: config.name, active: false, disabled: false };
  const idleColor = pickColor(config.color, IDLE_FALLBACK);

  if (session.state === "speaking") return { ...base, secondary: "Speaking…", color: ACTIVE_COLOR, active: true };
  if (session.state === "starting") return { ...base, secondary: "Getting ready…", color: ACTIVE_COLOR, disabled: true };
  if (session.state === "error") return { ...base, secondary: describeError(session.reason), color: idleColor };

  const busy = describeBusy(speakerState, go2rtcBusy);
  if (busy) return { ...base, secondary: busy, color: DISABLED_COLOR, disabled: true };

  return { ...base, secondary: config.label, color: idleColor };
}
