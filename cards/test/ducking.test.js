// Ducking: reading the speaker's settings, telling when you speak, and turning the camera down.
// Every entity here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readDucking, DUCK_DEFAULTS } from "../src/nodes/speaker/read-ducking.js";
import { detectSpeech } from "../src/nodes/audio/detect-speech.js";
import { duckWhileSpeaking } from "../src/nodes/audio/duck-while-speaking.js";

const TALKING = "binary_sensor.porch_speaker_talking";

function hassWith(states) {
  const entities = { [TALKING]: { entity_id: TALKING, device_id: "dev1", translation_key: "talking" } };
  const all = { [TALKING]: { state: "off" } };
  for (const [key, [entityId, state]] of Object.entries(states)) {
    entities[entityId] = { entity_id: entityId, device_id: "dev1", translation_key: key };
    all[entityId] = { state };
  }
  return { entities, states: all };
}

test("read-ducking reads the switch and numbers from the speaker's device", () => {
  const hass = hassWith({
    duck: ["switch.porch_duck", "on"],
    duck_hold: ["number.porch_hold", "900"],
    duck_level: ["number.porch_level", "25"],
    duck_trigger: ["number.porch_trigger", "-35"],
  });
  assert.deepEqual(readDucking(hass, { entityId: TALKING }), { on: true, holdMs: 900, level: 0.25, triggerDb: -35 });
});

test("read-ducking is off, with defaults, when the entities are missing or unavailable", () => {
  assert.deepEqual(readDucking(hassWith({}), { entityId: TALKING }), { on: false, ...DUCK_DEFAULTS });
  const hass = hassWith({ duck: ["switch.porch_duck", "unavailable"], duck_hold: ["number.porch_hold", "unknown"] });
  assert.deepEqual(readDucking(hass, { entityId: TALKING }), { on: false, ...DUCK_DEFAULTS });
  assert.equal(readDucking(hassWith({}), { entityId: null }).on, false);
});

function clockedDetector({ dbs, settings }) {
  let t = 0;
  let tick = null;
  const changes = [];
  const level = { i: 0, db: () => dbs[Math.min(level.i, dbs.length - 1)], close: () => changes.push("closed") };
  const stop = detectSpeech({ level, settings, onChange: (s) => changes.push(s), everyMs: 20 }, {
    now: () => t,
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval: () => { tick = null; },
  });
  const step = () => { t += 20; tick(); level.i += 1; };
  return { changes, step, stop };
}

test("detect-speech: speaking from the first loud moment until quiet for the hold time", () => {
  const settings = () => ({ holdMs: 100, triggerDb: -40 });
  // quiet, loud, loud, then quiet for good
  const d = clockedDetector({ dbs: [-60, -20, -30, -60], settings });
  d.step(); // -60: still quiet
  assert.deepEqual(d.changes, []);
  d.step(); // -20: speaking
  assert.deepEqual(d.changes, [true]);
  d.step(); // -30
  for (let i = 0; i < 5; i++) d.step(); // 100 ms of quiet: still inside the hold
  assert.deepEqual(d.changes, [true]);
  d.step(); // past the hold
  assert.deepEqual(d.changes, [true, false]);
  d.stop();
  assert.deepEqual(d.changes, [true, false, "closed"]);
});

test("detect-speech reads its settings on every check", () => {
  let triggerDb = -10;
  const d = clockedDetector({ dbs: [-30, -30], settings: () => ({ holdMs: 0, triggerDb }) });
  d.step();
  assert.deepEqual(d.changes, []);
  triggerDb = -40;
  d.step();
  assert.deepEqual(d.changes, [true]);
});

test("duck-while-speaking turns the camera down only while you speak and the switch is on", () => {
  const volumes = [];
  let say;
  let on = true;
  const stop = duckWhileSpeaking({
    player: { setVolume: (v) => volumes.push(v) },
    detect: (onChange) => { say = onChange; return () => volumes.push("stopped"); },
    settings: () => ({ on, level: 0.1 }),
  });
  say(true);
  say(false);
  on = false;
  say(true);
  stop();
  assert.deepEqual(volumes, [0.1, 1, 1, "stopped", 1]);
});
