// Config readers and the pickers that decide what each tile shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readTalkConfig } from "../src/nodes/config/read-talk-config.js";
import { readPhraseConfig } from "../src/nodes/config/read-phrase-config.js";
import { pickTalkView, formatElapsed } from "../src/nodes/view/pick-talk-view.js";
import { pickPhraseView } from "../src/nodes/view/pick-phrase-view.js";
import { pickColor } from "../src/nodes/view/pick-color.js";
import { ttsMediaId } from "../src/nodes/audio/fetch-tts-clip.js";

const free = { known: true, busy: false, from: null, kind: null };

test("talk config needs a speaker, and defaults to tap with a 5 minute limit", () => {
  assert.throws(() => readTalkConfig({}), /entity/);
  const c = readTalkConfig({ entity: "binary_sensor.speaker_talking" });
  assert.equal(c.press, "tap");
  assert.equal(c.maxMs, 300000);
  assert.equal(c.listen, true);
  assert.equal(c.noiseSuppression, true);
  assert.equal(readTalkConfig({ entity: "binary_sensor.d", noise_suppression: false }).noiseSuppression, false);
  assert.equal(readTalkConfig({ entity: "binary_sensor.d", listen: false }).listen, false);
  assert.equal(readTalkConfig({ url: "https://g", stream: "s", press: "hold", max_seconds: 0 }).maxMs, 0);
});

test("phrase config needs words and an engine", () => {
  assert.throws(() => readPhraseConfig({ entity: "binary_sensor.d" }), /message/);
  assert.throws(() => readPhraseConfig({ entity: "binary_sensor.d", message: "Hi" }), /tts_engine/);
  const c = readPhraseConfig({ entity: "binary_sensor.d", message: "Hi", tts_engine: "tts.x", after_action: { action: "none" } });
  assert.equal(c.name, "Hi");
  assert.equal(c.afterAction, null);
});

test("talk tile: idle, live clock, someone else talking, error", () => {
  const config = readTalkConfig({ entity: "binary_sensor.d" });
  assert.equal(pickTalkView({ session: { state: "idle" }, speakerState: free, config, now: 0 }).secondary, "Tap to talk");
  const live = pickTalkView({ session: { state: "live", startedAt: 0 }, speakerState: { ...free, busy: true, from: "Me" }, config, now: 75000 });
  assert.equal(live.secondary, "Live · tap to end · 1:15");
  assert.equal(live.active, true);
  const busy = pickTalkView({ session: { state: "idle" }, speakerState: { known: true, busy: true, from: "Kitchen", kind: "voice" }, config, now: 0 });
  assert.equal(busy.secondary, "Kitchen is talking");
  assert.equal(busy.disabled, true);
  assert.equal(pickTalkView({ session: { state: "error", reason: "mic blocked" }, speakerState: free, config, now: 0 }).secondary, "Microphone blocked");
  assert.equal(pickTalkView({ session: { state: "idle" }, speakerState: free, go2rtcBusy: true, config, now: 0 }).secondary, "Someone is talking");
});

test("phrase tile: greys out while another panel sends a phrase", () => {
  const config = readPhraseConfig({ entity: "binary_sensor.d", message: "Hi", tts_engine: "tts.x" });
  const v = pickPhraseView({ session: { state: "idle" }, speakerState: { known: true, busy: true, from: "Office", kind: "phrase" }, config });
  assert.equal(v.secondary, "Office is sending a phrase");
  assert.equal(v.disabled, true);
  assert.equal(pickPhraseView({ session: { state: "speaking" }, speakerState: free, config }).active, true);
});

test("small helpers", () => {
  assert.equal(formatElapsed(9000), "0:09");
  assert.equal(pickColor("deep-orange", "x"), "var(--deep-orange-color)");
  assert.equal(pickColor("#ffb300", "x"), "#ffb300");
  assert.equal(pickColor(null, "x"), "x");
  assert.equal(ttsMediaId({ engine: "tts.x", message: "Hi there", language: "en" }), "media-source://tts/tts.x?message=Hi+there&language=en");
});
