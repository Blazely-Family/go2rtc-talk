/**
 * take-turn: gets a camera's speaker ready to send sound: claim it, then open the talk line.
 * Undoes whatever it already did if a later step fails, so a failed start never leaves a claim
 * or a connection behind.
 * In:  { claim() -> Promise, release() -> Promise, openLine() -> talk line (see talk-line.js) }
 * Out: Promise<{ line, end() }>; end() closes the line and gives the speaker back.
 *      Rejects with Error("busy") or Error("connect failed").
 */
export async function takeTurn({ claim, release, openLine }) {
  await claim();
  let line;
  try {
    line = openLine();
    await line.ready;
  } catch (err) {
    line?.close();
    await release();
    console.warn("[go2rtc-talk] line failed:", err?.message || err);
    throw new Error("connect failed");
  }
  let ended = false;
  return {
    line,
    async end() {
      if (ended) return;
      ended = true;
      line.close();
      await release();
    },
  };
}
