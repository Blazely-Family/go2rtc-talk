/**
 * clip-to-track: turns audio bytes (mp3, wav, ogg…) into a live audio track that plays the clip
 * once, so it can be sent down a talk line just like a microphone.
 * In:  ArrayBuffer of an audio file, AudioContext class (injectable for tests)
 * Out: Promise<{ track, play() -> Promise (resolves when the clip has finished), stop() }>
 * The track exists (silent) before play(), so the line can be fed before the clip starts.
 */
const TAIL_MS = 300; // a moment of silence after the clip so its last syllable isn't cut off

export async function clipToTrack(bytes, AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext) {
  const ctx = new AudioCtx();
  const buffer = await ctx.decodeAudioData(bytes);
  const destination = ctx.createMediaStreamDestination();
  const [track] = destination.stream.getAudioTracks();
  let source = null;

  return {
    track,
    async play() {
      await ctx.resume();
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(destination);
      await new Promise((resolve) => {
        source.onended = resolve;
        source.start();
      });
      await new Promise((resolve) => setTimeout(resolve, TAIL_MS));
    },
    stop() {
      try { source?.stop(); } catch { /* not started */ }
      track.stop();
      ctx.close().catch(() => {});
    },
  };
}
