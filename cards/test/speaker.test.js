// Speaker nodes: URLs, reading who is talking, counting go2rtc talkers, claiming.
import { test } from "node:test";
import assert from "node:assert/strict";
import { go2rtcUrls } from "../src/nodes/speaker/go2rtc-urls.js";
import { countTalkers, fetchTalkers } from "../src/nodes/speaker/poll-go2rtc-busy.js";
import { readSpeakerState } from "../src/nodes/speaker/read-speaker-state.js";
import { claimTurn } from "../src/nodes/speaker/claim-turn.js";

test("go2rtc urls from a base url, with or without /api/ws", () => {
  for (const base of ["https://go2rtc.example.lan:1984", "https://go2rtc.example.lan:1984/", "https://go2rtc.example.lan:1984/api/ws"]) {
    assert.deepEqual(go2rtcUrls(base, "front speaker"), {
      wsUrl: "wss://go2rtc.example.lan:1984/api/ws?src=front%20speaker",
      streamsUrl: "https://go2rtc.example.lan:1984/api/streams?src=front%20speaker",
    });
  }
  assert.equal(go2rtcUrls("http://10.0.0.2:1984", "a").wsUrl, "ws://10.0.0.2:1984/api/ws?src=a");
});

test("a talker is an audio-only connection; viewers have video", () => {
  const info = {
    consumers: [
      { medias: ["video, sendonly, H264", "audio, sendonly, OPUS/48000/2"] },
      { medias: ["audio, recvonly, OPUS/48000/2"] },
      { medias: [] },
    ],
  };
  assert.equal(countTalkers(info), 1);
  assert.equal(countTalkers({}), 0);
});

test("go2rtc that can't be reached never locks the button", async () => {
  assert.equal(await fetchTalkers("https://x/api/streams?src=a", async () => { throw new Error("down"); }), 0);
});

const hass = (talking, from = "Kitchen", kind = "voice") => ({
  states: {
    "binary_sensor.speaker_talking": { state: talking ? "on" : "off" },
    "sensor.speaker_talking_from": { state: talking ? from : "unknown" },
    "sensor.speaker_talk_type": { state: talking ? kind : "unknown" },
  },
  entities: {
    "binary_sensor.speaker_talking": { entity_id: "binary_sensor.speaker_talking", device_id: "d1", translation_key: "talking" },
    "sensor.speaker_talking_from": { entity_id: "sensor.speaker_talking_from", device_id: "d1", translation_key: "talking_from" },
    "sensor.speaker_talk_type": { entity_id: "sensor.speaker_talk_type", device_id: "d1", translation_key: "talk_type" },
  },
});
const speaker = { entityId: "binary_sensor.speaker_talking" };

test("speaker state: who is talking comes from the sibling entities", () => {
  assert.deepEqual(readSpeakerState(hass(true, "Kitchen", "phrase"), speaker), { known: true, busy: true, from: "Kitchen", kind: "phrase" });
  assert.deepEqual(readSpeakerState(hass(false), speaker), { known: true, busy: false, from: null, kind: null });
  assert.equal(readSpeakerState(hass(true), { entityId: null }).known, false);
});

test("claim: the integration refusing means busy", async () => {
  const refusing = { callService: async () => { const e = new Error("Someone else has the speaker"); e.translation_key = "busy"; throw e; } };
  await assert.rejects(claimTurn(refusing, { entityId: "binary_sensor.speaker_talking" }, { clientId: "c", from: "x", kind: "voice" }), /busy/);
  const calls = [];
  const ok = { callService: async (...args) => calls.push(args) };
  await claimTurn(ok, { entityId: "binary_sensor.speaker_talking" }, { clientId: "c", from: "Kitchen", kind: "voice" });
  assert.deepEqual(calls[0], ["go2rtc_talk", "claim", { client_id: "c", from: "Kitchen", kind: "voice" }, { entity_id: "binary_sensor.speaker_talking" }]);
});
