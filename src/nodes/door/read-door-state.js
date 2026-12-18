/**
 * read-door-state: who is using a door's speaker right now, from the go2rtc Talk integration.
 * The integration gives each door a device with three entities; the card is set up with the
 * "Talking" binary sensor and finds the other two on the same device by their translation keys.
 * In:  hass, door (from resolve-door)
 * Out: { known: bool (false when the door has no integration entity), busy: bool,
 *        from: string | null (who is talking), kind: "voice" | "phrase" | null }
 */
const FROM_KEY = "talking_from";
const KIND_KEY = "talk_type";

export function readDoorState(hass, door) {
  if (!door?.entityId) return { known: false, busy: false, from: null, kind: null };
  const busy = hass.states[door.entityId]?.state === "on";
  if (!busy) return { known: true, busy: false, from: null, kind: null };
  return {
    known: true,
    busy: true,
    from: siblingState(hass, door.entityId, FROM_KEY),
    kind: siblingState(hass, door.entityId, KIND_KEY),
  };
}

function siblingState(hass, entityId, translationKey) {
  const deviceId = hass.entities?.[entityId]?.device_id;
  if (!deviceId) return null;
  const sibling = Object.values(hass.entities).find(
    (e) => e.device_id === deviceId && e.translation_key === translationKey,
  );
  const state = sibling && hass.states[sibling.entity_id]?.state;
  return state && state !== "unknown" && state !== "unavailable" ? state : null;
}
