/**
 * duck-while-speaking: during a call, turns the camera's sound down on this screen while you
 * speak, and back up once you stop (after the hold time). For cameras that send your own voice
 * back because they don't cancel their speaker in their own microphone.
 * Speech is always watched, and the switch is read live, so turning ducking on or off mid-talk
 * works.
 * In:  { player: { setVolume(0..1) } (play-incoming), detect(onChange) -> stop() (detect-speech
 *        bound to the mic), settings() -> { on, level } (read-ducking) }
 * Out: stop() (the camera goes back to full volume)
 */
export function duckWhileSpeaking({ player, detect, settings }) {
  const stopDetecting = detect((speaking) => {
    const { on, level } = settings();
    player.setVolume(speaking && on ? level : 1);
  });
  return () => {
    stopDetecting();
    player.setVolume(1);
  };
}
