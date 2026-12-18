/**
 * talk-line: one audio connection to a camera through go2rtc: always sends to its speaker, and
 * with `listen` also brings the camera's sound back (a call). The sending side carries no sound
 * until a track is put on it, so it can be fed the mic or a phrase clip without renegotiating
 * (RTCRtpSender.replaceTrack).
 * The offer mirrors go2rtc's own player: a receive-only audio line first (when listening), then
 * the send-only line as its own m-line. go2rtc pairs the camera's sound with the receive line.
 * In:  { wsUrl, iceServers, connectTimeoutMs, listen }, deps (tests only: { RTCPeerConnection, signal })
 * Out: { ready: Promise (resolves when connected, rejects on failure or timeout),
 *        setTrack(track | null), incoming: MediaStream | null (the camera's sound when listening),
 *        isOpen(), close(), onClosed(fn) }
 */
import { signalGo2rtc } from "./go2rtc-signal.js";

const DEFAULT_TIMEOUT_MS = 10000;

export function openTalkLine({ wsUrl, iceServers = [], connectTimeoutMs = DEFAULT_TIMEOUT_MS, listen = false }, deps = {}) {
  const { RTCPeerConnection: PC = globalThis.RTCPeerConnection, MediaStream: Stream = globalThis.MediaStream, signal = signalGo2rtc } = deps;
  const pc = new PC({ iceServers });
  const incoming = listen ? new Stream() : null;
  if (listen) {
    pc.addTransceiver("audio", { direction: "recvonly" });
    pc.addEventListener("track", (e) => incoming.addTrack(e.track));
  }
  const transceiver = pc.addTransceiver("audio", { direction: "sendonly" });
  const closedListeners = new Set();
  let open = true;

  let settle;
  const ready = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  ready.catch(() => { /* callers that never await ready must not see an unhandled rejection */ });

  const timer = setTimeout(() => shut("timed out connecting"), connectTimeoutMs);
  const signalling = signal(pc, wsUrl, (reason) => shut(reason));

  pc.addEventListener("connectionstatechange", () => {
    const state = pc.connectionState;
    if (state === "connected") {
      clearTimeout(timer);
      settle.resolve();
    } else if (state === "failed" || state === "closed") {
      shut("connection " + state);
    } else if (state === "disconnected") {
      // A short drop can recover by itself; give it a few seconds before giving up.
      setTimeout(() => { if (pc.connectionState === "disconnected") shut("connection lost"); }, 4000);
    }
  });

  function shut(reason) {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    signalling.close();
    try { pc.close(); } catch { /* already closed */ }
    settle.reject(new Error(reason || "closed"));
    closedListeners.forEach((fn) => fn(reason));
  }

  return {
    ready,
    setTrack: (track) => transceiver.sender.replaceTrack(track || null),
    incoming,
    isOpen: () => open,
    close: () => shut("closed"),
    onClosed(fn) { closedListeners.add(fn); return () => closedListeners.delete(fn); },
  };
}
