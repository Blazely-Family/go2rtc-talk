// Door nodes: URLs, reading who is talking, counting go2rtc talkers, claiming.
import { test } from "node:test";
import assert from "node:assert/strict";
import { go2rtcUrls } from "../src/nodes/door/go2rtc-urls.js";
import { countTalkers, fetchTalkers } from "../src/nodes/door/poll-go2rtc-busy.js";
import { readDoorState } from "../src/nodes/door/read-door-state.js";
import { claimTurn } from "../src/nodes/door/claim-turn.js";

test("go2rtc urls from a base url, with or without /api/ws", () => {
  for (const base of ["https://go2rtc.example.lan:1984", "https://go2rtc.example.lan:1984/", "https://go2rtc.example.lan:1984/api/ws"]) {
    assert.deepEqual(go2rtcUrls(base, "front door"), {
      wsUrl: "wss://go2rtc.example.lan:1984/api/ws?src=front%20door",
      streamsUrl: "https://go2rtc.example.lan:1984/api/streams?src=front%20door",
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
    "binary_sensor.door_talking": { state: talking ? "on" : "off" },
    "sensor.door_talking_from": { state: talking ? from : "unknown" },
    "sensor.door_talk_type": { state: talking ? kind : "unknown" },
  },
  entities: {
    "binary_sensor.door_talking": { entity_id: "binary_sensor.door_talking", device_id: "d1", translation_key: "talking" },
    "sensor.door_talking_from": { entity_id: "sensor.door_talking_from", device_id: "d1", translation_key: "talking_from" },
    "sensor.door_talk_type": { entity_id: "sensor.door_talk_type", device_id: "d1", translation_key: "talk_type" },
  },
});
const door = { entityId: "binary_sensor.door_talking" };

test("door state: who is talking comes from the sibling entities", () => {
  assert.deepEqual(readDoorState(hass(true, "Kitchen", "phrase"), door), { known: true, busy: true, from: "Kitchen", kind: "phrase" });
  assert.deepEqual(readDoorState(hass(false), door), { known: true, busy: false, from: null, kind: null });
  assert.equal(readDoorState(hass(true), { entityId: null }).known, false);
});

test("claim: the integration refusing means busy", async () => {
  const refusing = { callService: async () => { const e = new Error("Someone else has the speaker"); e.translation_key = "busy"; throw e; } };
  await assert.rejects(claimTurn(refusing, { entityId: "binary_sensor.door_talking" }, { clientId: "c", from: "x", kind: "voice" }), /busy/);
  const calls = [];
  const ok = { callService: async (...args) => calls.push(args) };
  await claimTurn(ok, { entityId: "binary_sensor.door_talking" }, { clientId: "c", from: "Kitchen", kind: "voice" });
  assert.deepEqual(calls[0], ["go2rtc_talk", "claim", { client_id: "c", from: "Kitchen", kind: "voice" }, { entity_id: "binary_sensor.door_talking" }]);
});
