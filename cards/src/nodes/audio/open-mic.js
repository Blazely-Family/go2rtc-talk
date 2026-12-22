/**
 * open-mic: turns the microphone on, with the browser's echo cancelling and level control asked
 * for, and noise suppression unless the card turns it off. Echo cancelling matters most: in a
 * two-way call the camera's sound plays from the same device whose mic is open. Noise suppression
 * can make a voice sound robotic on some devices, so it is the one that can be switched off.
 * In:  { noiseSuppression = true } (mediaDevices injectable for tests)
 * Out: Promise<{ track, stop() }>; rejects with Error("mic blocked") or Error("no mic")
 */
export function micConstraints({ noiseSuppression = true } = {}) {
  return {
    audio: {
      echoCancellation: { ideal: true },
      noiseSuppression: { ideal: noiseSuppression },
      autoGainControl: { ideal: true },
      channelCount: { ideal: 1 },
    },
    video: false,
  };
}

export async function openMic(options = {}, mediaDevices = globalThis.navigator?.mediaDevices) {
  if (!mediaDevices?.getUserMedia) throw new Error("no mic");
  let stream;
  try {
    stream = await mediaDevices.getUserMedia(micConstraints(options));
  } catch (err) {
    throw new Error(err?.name === "NotAllowedError" ? "mic blocked" : "no mic");
  }
  const [track] = stream.getAudioTracks();
  return { track, stop: () => stream.getTracks().forEach((t) => t.stop()) };
}
