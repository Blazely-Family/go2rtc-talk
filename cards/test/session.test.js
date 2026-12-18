// Sessions and the turn: claim -> line -> sound, and clean-up on every path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { takeTurn } from "../src/nodes/session/take-turn.js";
import { createVoiceSession } from "../src/nodes/session/voice-session.js";
import { createPhraseSession } from "../src/nodes/session/phrase-session.js";
import { openTalkLine } from "../src/nodes/line/talk-line.js";

function fakeLine({ fail = false } = {}) {
  const closed = new Set();
  const line = {
    track: null, open: true,
    ready: fail ? Promise.reject(new Error("nope")) : Promise.resolve(),
    setTrack: async (t) => { line.track = t; },
    close: () => { if (line.open) { line.open = false; closed.forEach((fn) => fn()); } },
    onClosed: (fn) => { closed.add(fn); return () => closed.delete(fn); },
  };
  line.ready.catch(() => {});
  return line;
}

test("take-turn gives the claim back when the line can't connect", async () => {
  const log = [];
  await assert.rejects(takeTurn({
    claim: async () => log.push("claim"),
    release: async () => log.push("release"),
    openLine: () => fakeLine({ fail: true }),
  }), /connect failed/);
  assert.deepEqual(log, ["claim", "release"]);
});

test("voice: mic goes on the line only when both are ready; end switches both off", async () => {
  const log = [];
  const line = fakeLine();
  const states = [];
  const session = createVoiceSession({
    startTurn: () => takeTurn({ claim: async () => log.push("claim"), release: async () => log.push("release"), openLine: () => line }),
    openMic: async () => ({ track: "MIC", stop: () => log.push("mic off") }),
    maxMs: 0,
    onChange: (s) => states.push(s.state),
  });
  await session.begin();
  assert.equal(line.track, "MIC");
  assert.equal(session.get().state, "live");
  await session.end();
  assert.deepEqual(states, ["starting", "live", "idle"]);
  assert.deepEqual(log, ["claim", "mic off", "release"]);
  assert.equal(line.open, false);
});

test("voice: busy shows as an error and leaves nothing open", async () => {
  const log = [];
  const session = createVoiceSession({
    startTurn: () => Promise.reject(new Error("busy")),
    openMic: async () => ({ track: "MIC", stop: () => log.push("mic off") }),
    maxMs: 0,
    onChange: () => {},
  });
  await session.begin();
  assert.deepEqual(session.get(), { state: "error", reason: "busy" });
  assert.deepEqual(log, ["mic off"]);
  await session.dispose();
});

test("voice: letting go while still connecting cancels cleanly (hold mode)", async () => {
  const log = [];
  let letConnect;
  const session = createVoiceSession({
    startTurn: () => new Promise((r) => { letConnect = () => r({ line: fakeLine(), end: async () => log.push("turn ended") }); }),
    openMic: async () => ({ track: "MIC", stop: () => log.push("mic off") }),
    maxMs: 0,
    onChange: () => {},
  });
  const starting = session.begin();
  await session.end();
  letConnect();
  await starting;
  assert.equal(session.get().state, "idle");
  assert.deepEqual(log, ["mic off", "turn ended"]);
});

test("voice: a dropped line ends the talk and says so", async () => {
  const line = fakeLine();
  const session = createVoiceSession({
    startTurn: () => takeTurn({ claim: async () => {}, release: async () => {}, openLine: () => line }),
    openMic: async () => ({ track: "MIC", stop: () => {} }),
    maxMs: 0,
    onChange: () => {},
  });
  await session.begin();
  line.close();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(session.get(), { state: "error", reason: "lost" });
  await session.dispose();
});

test("phrase: clip plays down the line, then the follow-up action runs", async () => {
  const log = [];
  const line = fakeLine();
  const session = createPhraseSession({
    startTurn: () => takeTurn({ claim: async () => log.push("claim"), release: async () => log.push("release"), openLine: () => line }),
    loadClip: async () => ({ track: "CLIP", play: async () => log.push("play"), stop: () => log.push("clip off") }),
    onChange: () => {},
    afterSpoken: () => log.push("after"),
  });
  await session.run();
  assert.equal(line.track, "CLIP");
  assert.deepEqual(log, ["claim", "play", "clip off", "release", "after"]);
});

test("phrase: TTS failure gives the speaker back and runs no action", async () => {
  const log = [];
  const session = createPhraseSession({
    startTurn: () => takeTurn({ claim: async () => log.push("claim"), release: async () => log.push("release"), openLine: () => fakeLine() }),
    loadClip: () => Promise.reject(new Error("tts failed")),
    onChange: () => {},
    afterSpoken: () => log.push("after"),
  });
  await session.run();
  assert.deepEqual(log, ["claim", "release"]);
  assert.equal(session.get().reason, "tts failed");
  await session.dispose();
});

test("talk-line: send-only audio, ready on connect, closed on failure", async () => {
  class FakePC extends EventTarget {
    constructor() { super(); this.connectionState = "new"; this.sender = { replaceTrack: async (t) => { this.sent = t; } }; }
    addTransceiver(kind, init) { this.kind = kind; this.direction = init.direction; return { sender: this.sender }; }
    close() { this.closed = true; }
    set(state) { this.connectionState = state; this.dispatchEvent(new Event("connectionstatechange")); }
  }
  let pc;
  const line = openTalkLine({ wsUrl: "wss://x" }, {
    RTCPeerConnection: class extends FakePC { constructor(...a) { super(...a); pc = this; } },
    signal: () => ({ close() {} }),
  });
  assert.equal(pc.kind, "audio");
  assert.equal(pc.direction, "sendonly");
  pc.set("connected");
  await line.ready;
  await line.setTrack("T");
  assert.equal(pc.sent, "T");
  let closedReason;
  line.onClosed((r) => { closedReason = r; });
  pc.set("failed");
  assert.equal(line.isOpen(), false);
  assert.equal(closedReason, "connection failed");
});

test("talk-line with listen: a receive line first, then the send line; incoming sound collected", async () => {
  const added = [];
  class FakePC extends EventTarget {
    constructor() { super(); this.connectionState = "new"; }
    addTransceiver(kind, init) { added.push(init.direction); return { sender: { replaceTrack: async () => {} } }; }
    close() {}
  }
  class FakeStream { constructor() { this.tracks = []; } addTrack(t) { this.tracks.push(t); } }
  let pc;
  const line = openTalkLine({ wsUrl: "wss://x", listen: true }, {
    RTCPeerConnection: class extends FakePC { constructor(...a) { super(...a); pc = this; } },
    MediaStream: FakeStream,
    signal: () => ({ close() {} }),
  });
  assert.deepEqual(added, ["recvonly", "sendonly"]);
  const event = new Event("track");
  event.track = "GATE";
  pc.dispatchEvent(event);
  assert.deepEqual(line.incoming.tracks, ["GATE"]);
  line.close();
});

test("voice with a call line: the camera's sound plays while live and stops at the end", async () => {
  const log = [];
  const line = { ...fakeLine(), incoming: "GATE SOUND" };
  line.ready = Promise.resolve();
  const session = createVoiceSession({
    startTurn: () => takeTurn({ claim: async () => {}, release: async () => {}, openLine: () => line }),
    openMic: async () => ({ track: "MIC", stop: () => log.push("mic off") }),
    listen: (stream) => { log.push(`playing ${stream}`); return () => log.push("sound off"); },
    maxMs: 0,
    onChange: () => {},
  });
  await session.begin();
  await session.end();
  assert.deepEqual(log, ["playing GATE SOUND", "sound off", "mic off"]);
});

test("open-mic: noise suppression is asked for unless the card turns it off; echo cancelling always", async () => {
  const { micConstraints, openMic } = await import("../src/nodes/audio/open-mic.js");
  assert.equal(micConstraints().audio.noiseSuppression.ideal, true);
  assert.equal(micConstraints({ noiseSuppression: false }).audio.noiseSuppression.ideal, false);
  assert.equal(micConstraints({ noiseSuppression: false }).audio.echoCancellation.ideal, true);
  let asked;
  const fakeDevices = { getUserMedia: async (c) => { asked = c; return { getAudioTracks: () => ["T"], getTracks: () => [] }; } };
  const mic = await openMic({ noiseSuppression: false }, fakeDevices);
  assert.equal(mic.track, "T");
  assert.equal(asked.audio.noiseSuppression.ideal, false);
});
