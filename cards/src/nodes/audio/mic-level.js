/**
 * mic-level: measures how loud a microphone track is right now, with the browser's Web Audio.
 * The track is the one already on the line (after the browser's echo cancelling), so the
 * camera's sound playing on this screen does not count as you speaking.
 * In:  MediaStreamTrack (audio), deps (tests only: { AudioContext, MediaStream })
 * Out: { db() -> loudness of the last few milliseconds in dBFS (-100 when silent), close() }
 */
const FFT_SIZE = 1024;
const SILENT_DB = -100;

export function micLevel(track, deps = {}) {
  const { AudioContext: Ctx = globalThis.AudioContext || globalThis.webkitAudioContext, MediaStream: Stream = globalThis.MediaStream } = deps;
  const ctx = new Ctx();
  ctx.resume?.().catch(() => { /* a suspended context just reads silent */ });
  const source = ctx.createMediaStreamSource(new Stream([track]));
  const analyser = ctx.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  source.connect(analyser);
  const samples = new Float32Array(FFT_SIZE);

  return {
    db() {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      const rms = Math.sqrt(sum / samples.length);
      return rms > 0 ? Math.max(SILENT_DB, 20 * Math.log10(rms)) : SILENT_DB;
    },
    close() {
      source.disconnect();
      ctx.close?.().catch(() => {});
    },
  };
}
