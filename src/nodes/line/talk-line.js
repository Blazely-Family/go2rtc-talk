/**
 * talk-line: one send-only audio connection to a camera's speaker through go2rtc.
 * The connection carries no sound until a track is put on it, so it can be opened ahead of
 * time and fed the mic or a phrase clip without renegotiating (RTCRtpSender.replaceTrack).
 * In:  { wsUrl, iceServers, connectTimeoutMs }, deps (tests only: { RTCPeerConnection, signal })
 * Out: { ready: Promise (resolves when connected, rejects on failure or timeout),
 *        setTrack(track | null), isOpen(), close(), onClosed(fn) }
 */
import { signalGo2rtc } from "./go2rtc-signal.js";

const DEFAULT_TIMEOUT_MS = 10000;

export function openTalkLine({ wsUrl, iceServers = [], connectTimeoutMs = DEFAULT_TIMEOUT_MS }, deps = {}) {
  const { RTCPeerConnection: PC = globalThis.RTCPeerConnection, signal = signalGo2rtc } = deps;
  const pc = new PC({ iceServers });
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
    isOpen: () => open,
    close: () => shut("closed"),
    onClosed(fn) { closedListeners.add(fn); return () => closedListeners.delete(fn); },
  };
}
