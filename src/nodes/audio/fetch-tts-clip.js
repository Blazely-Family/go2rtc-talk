/**
 * fetch-tts-clip: gets a spoken phrase from Home Assistant's text-to-speech, as raw audio bytes.
 * Uses HA's media source (media-source://tts/<engine>?message=…), the same route the media
 * browser uses, so any signed-in user can do it and HA's TTS cache is reused.
 * In:  hass, { engine: "tts.some_engine", message, language?, options? (extra engine options) }
 * Out: Promise<ArrayBuffer>; rejects with Error("tts failed")
 */
export function ttsMediaId({ engine, message, language, options }) {
  const params = new URLSearchParams({ message });
  if (language) params.set("language", language);
  for (const [key, value] of Object.entries(options || {})) params.set(key, String(value));
  return `media-source://tts/${engine}?${params.toString()}`;
}

export async function fetchTtsClip(hass, phrase, fetchFn = globalThis.fetch) {
  try {
    const resolved = await hass.callWS({ type: "media_source/resolve_media", media_content_id: ttsMediaId(phrase) });
    const res = await fetchFn(hass.hassUrl(resolved.url));
    if (!res.ok) throw new Error(String(res.status));
    return await res.arrayBuffer();
  } catch (err) {
    console.warn("[go2rtc-talk] tts clip failed:", err?.message || err);
    throw new Error("tts failed");
  }
}
