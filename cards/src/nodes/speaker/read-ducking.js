/**
 * read-ducking: this speaker's ducking settings, read live from its setting entities (the go2rtc
 * Talk integration's Duck camera sound switch and Duck hold / level / trigger numbers).
 * Ducking turns the camera's sound down on the talker's screen while they speak, for cameras that
 * send the talker's own voice back.
 * In:  hass, speaker (from resolve-speaker)
 * Out: { on: bool, holdMs, level (0..1, the camera's volume while ducked), triggerDb }
 *      on is false for a speaker without the integration, or while the switch is off or missing.
 */
import { siblingState } from "./sibling-state.js";

export const DUCK_DEFAULTS = { holdMs: 600, level: 0.1, triggerDb: -40 };

export function readDucking(hass, speaker) {
  const id = speaker?.entityId;
  if (!id) return { on: false, ...DUCK_DEFAULTS };
  return {
    on: siblingState(hass, id, "duck") === "on",
    holdMs: numberOr(siblingState(hass, id, "duck_hold"), DUCK_DEFAULTS.holdMs),
    level: numberOr(siblingState(hass, id, "duck_level"), DUCK_DEFAULTS.level * 100) / 100,
    triggerDb: numberOr(siblingState(hass, id, "duck_trigger"), DUCK_DEFAULTS.triggerDb),
  };
}

function numberOr(value, fallback) {
  const n = Number(value);
  return value !== null && Number.isFinite(n) ? n : fallback;
}
