// Speaking text through Home Assistant: the say action call, and the session around it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sayThroughHa } from "../src/nodes/speaker/say-through-ha.js";
import { createSaySession } from "../src/nodes/session/say-session.js";

const speaker = { entityId: "binary_sensor.example_talking", canSay: true };
const who = { clientId: "c1", from: "Kitchen" };

test("say-through-ha calls the integration's say action on the speaker", async () => {
  const calls = [];
  const hass = { callService: async (...args) => { calls.push(args); } };
  await sayThroughHa(hass, speaker, who, { engine: "tts.example", message: "Be right there", language: null, options: {} });
  assert.deepEqual(calls, [[
    "go2rtc_talk", "say",
    { message: "Be right there", tts_engine: "tts.example", from: "Kitchen", client_id: "c1" },
    { entity_id: "binary_sensor.example_talking" },
  ]]);
});

test("say-through-ha passes language and options only when set", async () => {
  let data;
  const hass = { callService: async (_d, _s, d) => { data = d; } };
  await sayThroughHa(hass, speaker, who, { engine: "tts.example", message: "Hi", language: "en-AU", options: { voice: "a" } });
  assert.equal(data.language, "en-AU");
  assert.deepEqual(data.options, { voice: "a" });
});

test("say-through-ha turns a refusal into busy, anything else into say failed", async () => {
  const busy = { callService: async () => { throw { translation_key: "busy", message: "Speaker busy" }; } };
  await assert.rejects(sayThroughHa(busy, speaker, who, { engine: "tts.example", message: "Hi" }), /^Error: busy$/);
  const broken = { callService: async () => { throw new Error("timeout"); } };
  await assert.rejects(sayThroughHa(broken, speaker, who, { engine: "tts.example", message: "Hi" }), /say failed/);
});

test("say session: speaking until Home Assistant is done, then the follow-up action", async () => {
  const log = [];
  let finish;
  const session = createSaySession({
    say: () => new Promise((resolve) => { log.push("say"); finish = resolve; }),
    onChange: (s) => log.push(s.state),
    afterSpoken: () => log.push("after"),
  });
  const running = session.run();
  assert.equal(session.get().state, "speaking");
  session.run(); // a second press while speaking does nothing
  finish();
  await running;
  assert.deepEqual(log, ["speaking", "say", "idle", "after"]);
  session.dispose();
});

test("say session: a refusal shows briefly and skips the follow-up action", async () => {
  let after = false;
  const session = createSaySession({ say: async () => { throw new Error("busy"); }, afterSpoken: () => { after = true; } });
  await session.run();
  assert.deepEqual(session.get(), { state: "error", reason: "busy" });
  assert.equal(after, false);
  session.dispose();
});
