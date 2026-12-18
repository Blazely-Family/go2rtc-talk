/**
 * open-mic: turns the microphone on, with the browser's echo cancelling, noise suppression and
 * level control asked for. Echo cancelling matters most: in a two-way call the camera's sound
 * plays from the same device whose mic is open.
 * In:  nothing (mediaDevices injectable for tests)
 * Out: Promise<{ track, stop() }>; rejects with Error("mic blocked") or Error("no mic")
 */
const CONSTRAINTS = {
  audio: {
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
    autoGainControl: { ideal: true },
    channelCount: { ideal: 1 },
  },
  video: false,
};

export async function openMic(mediaDevices = globalThis.navigator?.mediaDevices) {
  if (!mediaDevices?.getUserMedia) throw new Error("no mic");
  let stream;
  try {
    stream = await mediaDevices.getUserMedia(CONSTRAINTS);
  } catch (err) {
    throw new Error(err?.name === "NotAllowedError" ? "mic blocked" : "no mic");
  }
  const [track] = stream.getAudioTracks();
  return { track, stop: () => stream.getTracks().forEach((t) => t.stop()) };
}
