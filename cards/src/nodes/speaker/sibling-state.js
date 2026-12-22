/**
 * sibling-state: the state of another entity on the same speaker device, found by its
 * translation key (the go2rtc Talk integration gives every speaker entity a fixed key).
 * In:  hass, entityId (the speaker's Talking entity), translationKey
 * Out: the sibling's state string, or null when it is missing, unknown or unavailable
 */
export function siblingState(hass, entityId, translationKey) {
  const deviceId = hass?.entities?.[entityId]?.device_id;
  if (!deviceId) return null;
  const sibling = Object.values(hass.entities).find(
    (e) => e.device_id === deviceId && e.translation_key === translationKey,
  );
  const state = sibling && hass.states[sibling.entity_id]?.state;
  return state && state !== "unknown" && state !== "unavailable" ? state : null;
}
