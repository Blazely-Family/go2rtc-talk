/**
 * go2rtc-signal: runs the WebRTC offer/answer exchange with a go2rtc server over its WebSocket
 * API (/api/ws?src=STREAM), the same messages go2rtc's own web player sends.
 * In:  pc (an RTCPeerConnection with its transceivers already added), wsUrl, onError(reason)
 * Out: { close() } — stops signalling. Candidates trickle both ways until then.
 * Messages: we send {type:"webrtc/offer"} then {type:"webrtc/candidate"} for each local
 * candidate; go2rtc answers {type:"webrtc/answer"}, {type:"webrtc/candidate"}, or {type:"error"}.
 */
export function signalGo2rtc(pc, wsUrl, onError) {
  let closed = false;
  const ws = new WebSocket(wsUrl);
  const send = (type, value) => {
    if (!closed && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, value }));
  };

  pc.addEventListener("icecandidate", (e) => send("webrtc/candidate", e.candidate ? e.candidate.candidate : ""));

  ws.addEventListener("open", async () => {
    try {
      await pc.setLocalDescription(await pc.createOffer());
      send("webrtc/offer", pc.localDescription.sdp);
    } catch (err) {
      fail("offer: " + (err?.message || err));
    }
  });

  ws.addEventListener("message", (event) => {
    if (closed) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === "webrtc/answer") {
      pc.setRemoteDescription({ type: "answer", sdp: msg.value }).catch((err) => fail("answer: " + err?.message));
    } else if (msg.type === "webrtc/candidate" && msg.value) {
      pc.addIceCandidate({ candidate: msg.value, sdpMid: "0" }).catch(() => { /* a bad candidate is not fatal */ });
    } else if (msg.type === "error") {
      fail(String(msg.value || "go2rtc error"));
    }
  });

  ws.addEventListener("error", () => fail("could not reach go2rtc"));

  function fail(reason) {
    if (closed) return;
    onError?.(reason);
  }

  return {
    close() {
      closed = true;
      try { ws.close(); } catch { /* already closed */ }
    },
  };
}
