/**
 * go2rtc-urls: builds the two go2rtc addresses a speaker needs from its base URL and stream name.
 * In:  baseUrl (e.g. "https://go2rtc.example.lan:1984", a trailing /api/ws is tolerated), stream
 * Out: { wsUrl: "wss://…/api/ws?src=STREAM", streamsUrl: "https://…/api/streams?src=STREAM" }
 */
export function go2rtcUrls(baseUrl, stream) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "").replace(/\/api\/(ws|webrtc|streams)$/i, "");
  const src = "src=" + encodeURIComponent(stream);
  return {
    wsUrl: base.replace(/^http/i, "ws") + "/api/ws?" + src,
    streamsUrl: base + "/api/streams?" + src,
  };
}
