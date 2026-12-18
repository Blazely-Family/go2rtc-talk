/**
 * claim-turn: asks for, and gives back, a camera's speaker so two panels never talk at once.
 * With the integration, the claim is decided in Home Assistant (one holder per speaker; a second
 * claim is refused with "busy") and every panel sees who holds it. Without it, the claim only
 * checks go2rtc for an existing talker first.
 * In:  hass, speaker, { clientId, from, kind: "voice" | "phrase" }
 * Out: claimTurn -> Promise (rejects with Error("busy") when someone else has the speaker);
 *      releaseTurn -> Promise (never rejects)
 */
import { fetchTalkers } from "./poll-go2rtc-busy.js";

export async function claimTurn(hass, speaker, { clientId, from, kind }) {
  if (!speaker.entityId) {
    if ((await fetchTalkers(speaker.streamsUrl)) > 0) throw new Error("busy");
    return;
  }
  try {
    await hass.callService("go2rtc_talk", "claim", { client_id: clientId, from, kind }, { entity_id: speaker.entityId });
  } catch (err) {
    throw new Error(String(err?.translation_key || err?.message || err).includes("busy") ? "busy" : "claim failed");
  }
}

export async function releaseTurn(hass, speaker, { clientId }) {
  if (!speaker.entityId) return;
  try {
    await hass.callService("go2rtc_talk", "release", { client_id: clientId }, { entity_id: speaker.entityId });
  } catch { /* the integration also frees a claim once go2rtc shows nobody connected */ }
}
