/**
 * poll-go2rtc-busy: for speakers set up without the integration, asks go2rtc whether someone is
 * already sending sound to the stream. A talker is a connection that carries audio only (a
 * viewer always has video too).
 * In:  streamsUrl (from go2rtc-urls), fetch (injectable for tests)
 * Out: countTalkers(json) -> number; fetchTalkers(streamsUrl) -> Promise<number> (0 if go2rtc
 *      can't be asked, so a network blip never locks the button)
 */
const TIMEOUT_MS = 2500;

export function countTalkers(streamInfo) {
  const consumers = streamInfo?.consumers || [];
  return consumers.filter((c) => {
    const medias = (c.medias || []).map((m) => String(m).toLowerCase());
    return medias.length > 0 && medias.every((m) => m.startsWith("audio"));
  }).length;
}

export async function fetchTalkers(streamsUrl, fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn(streamsUrl, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) return 0;
    return countTalkers(await res.json());
  } catch {
    return 0;
  }
}
