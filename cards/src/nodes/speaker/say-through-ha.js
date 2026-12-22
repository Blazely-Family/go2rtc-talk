/**
 * say-through-ha: asks Home Assistant to speak text on a camera's speaker (the integration's say
 * action). Home Assistant plays it on the camera's own media player and holds the speaker while
 * it does, so this screen needs no direct path to go2rtc.
 * In:  hass, speaker (resolve-speaker, with canSay), { clientId, from }, phrase { engine, message, language?, options? }
 * Out: Promise that resolves once the camera has finished speaking;
 *      rejects with Error("busy") when someone else has the speaker, or Error("say failed").
 */
export async function sayThroughHa(hass, speaker, { clientId, from }, phrase) {
  const data = { message: phrase.message, tts_engine: phrase.engine, from, client_id: clientId };
  if (phrase.language) data.language = phrase.language;
  if (phrase.options && Object.keys(phrase.options).length) data.options = phrase.options;
  try {
    await hass.callService("go2rtc_talk", "say", data, { entity_id: speaker.entityId });
  } catch (err) {
    const why = String(err?.translation_key || err?.message || err);
    console.warn("[go2rtc-talk] say failed:", why);
    throw new Error(why.includes("busy") ? "busy" : "say failed");
  }
}
