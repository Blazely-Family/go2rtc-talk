/**
 * read-speaker-state: who is using a camera's speaker right now, from the go2rtc Talk integration.
 * The integration gives each speaker a device with three entities; the card is set up with the
 * "Talking" binary sensor and finds the other two on the same device by their translation keys.
 * In:  hass, speaker (from resolve-speaker)
 * Out: { known: bool (false when the speaker has no integration entity), busy: bool,
 *        from: string | null (who is talking), kind: "voice" | "phrase" | null }
 */
import { siblingState } from "./sibling-state.js";

const FROM_KEY = "talking_from";
const KIND_KEY = "talk_type";

export function readSpeakerState(hass, speaker) {
  if (!speaker?.entityId) return { known: false, busy: false, from: null, kind: null };
  const busy = hass.states[speaker.entityId]?.state === "on";
  if (!busy) return { known: true, busy: false, from: null, kind: null };
  return {
    known: true,
    busy: true,
    from: siblingState(hass, speaker.entityId, FROM_KEY),
    kind: siblingState(hass, speaker.entityId, KIND_KEY),
  };
}
