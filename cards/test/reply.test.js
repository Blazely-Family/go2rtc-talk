// The Reply card's settings and the tidying of what was typed (the pop-up itself is browser-only).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readReplyConfig } from "../src/nodes/config/read-reply-config.js";
import { cleanReplyText } from "../src/nodes/dialog/clean-reply-text.js";
import { pickPhraseView } from "../src/nodes/view/pick-phrase-view.js";
import { REPLY_FORM } from "../src/nodes/config/editor-schemas.js";

const free = { known: true, busy: false, from: null, kind: null };

test("reply config needs a speaker and an engine, and has sensible defaults", () => {
  assert.throws(() => readReplyConfig({ entity: "binary_sensor.d" }), /tts_engine/);
  assert.throws(() => readReplyConfig({ tts_engine: "tts.x" }), /entity/);
  const c = readReplyConfig({ entity: "binary_sensor.d", tts_engine: "tts.x" });
  assert.equal(c.name, "Write Reply");
  assert.equal(c.label, "Type a message");
  assert.equal(c.dialog.title, "Write Reply");
  assert.equal(c.dialog.sendLabel, "Send");
  assert.equal(c.dialog.maxLength, 200);
  assert.deepEqual(c.voice, { engine: "tts.x", language: null, options: {} });
});

test("reply config: the pop-up follows the tile's name unless it has its own title", () => {
  const c = readReplyConfig({ entity: "binary_sensor.d", tts_engine: "tts.x", name: "Say something", max_length: "120" });
  assert.equal(c.dialog.title, "Say something");
  assert.equal(c.dialog.maxLength, 120);
  assert.equal(readReplyConfig({ entity: "binary_sensor.d", tts_engine: "tts.x", title: "Reply to the door" }).dialog.title, "Reply to the door");
  assert.equal(readReplyConfig({ entity: "binary_sensor.d", tts_engine: "tts.x", max_length: -5 }).dialog.maxLength, 200);
});

test("typed text is tidied, cut to length, and blank means nothing to send", () => {
  assert.equal(cleanReplyText("  Be right   there\n now ", 200), "Be right there now");
  assert.equal(cleanReplyText("   \n ", 200), null);
  assert.equal(cleanReplyText(undefined, 200), null);
  assert.equal(cleanReplyText("Leave it by the door please", 12), "Leave it by");
});

test("reply tile shows like a phrase: greys out while the speaker is busy", () => {
  const config = readReplyConfig({ entity: "binary_sensor.d", tts_engine: "tts.x" });
  assert.equal(pickPhraseView({ session: { state: "idle" }, speakerState: free, config }).secondary, "Type a message");
  const busy = pickPhraseView({ session: { state: "idle" }, speakerState: { known: true, busy: true, from: "Kitchen", kind: "voice" }, config });
  assert.equal(busy.disabled, true);
  assert.equal(pickPhraseView({ session: { state: "speaking" }, speakerState: free, config }).secondary, "Speaking…");
});

test("reply editor form asks for the engine", () => {
  const names = REPLY_FORM.schema.map((f) => f.name);
  assert.ok(names.includes("tts_engine"));
  assert.equal(REPLY_FORM.computeLabel({ name: "send_label" }), "Send button");
});
