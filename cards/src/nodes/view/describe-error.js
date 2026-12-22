/**
 * describe-error: short, plain words for each way a talk or phrase can fail.
 * In:  reason (the Error message from a session)
 * Out: string for the tile's second line
 */
const WORDS = {
  busy: "Speaker busy",
  "mic blocked": "Microphone blocked",
  "no mic": "No microphone",
  "connect failed": "Couldn't reach the camera",
  "claim failed": "Couldn't reach Home Assistant",
  lost: "Connection lost",
  "tts failed": "Couldn't make the speech",
  "playback failed": "Couldn't play the speech",
  "say failed": "Couldn't play the speech",
};

export function describeError(reason) {
  return WORDS[reason] || "Something went wrong";
}
