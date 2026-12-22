/**
 * play-incoming: plays a call's incoming sound (the camera's microphone) on this device, and
 * stops it when the call ends. Only the screen in the call plays it, so a camera card on the same
 * page can stay muted.
 * In:  host element to hold the hidden <audio> (the card's shadow root), MediaStream
 * Out: { setVolume(0..1) (used for ducking), stop() — silences and removes the player }
 * The play() call follows the tap that started the call, so browsers allow sound.
 * Some browsers (Safari on iPhone and iPad) don't let a page set a player's volume; there any
 * volume below full mutes the camera instead.
 */
export function playIncoming(host, stream) {
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.hidden = true;
  audio.srcObject = stream;
  host.appendChild(audio);
  audio.play().catch((err) => console.warn("[go2rtc-talk] incoming sound blocked:", err?.name || err));
  return {
    setVolume(volume) {
      const wanted = Math.min(1, Math.max(0, volume));
      audio.volume = wanted;
      audio.muted = wanted < 1 && Math.abs(audio.volume - wanted) > 0.01;
    },
    stop() {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
    },
  };
}
