/**
 * play-incoming: plays a call's incoming sound (the camera's microphone) on this device, and
 * stops it when the call ends. Only the screen in the call plays it, so a camera card on the same
 * page can stay muted.
 * In:  host element to hold the hidden <audio> (the card's shadow root), MediaStream
 * Out: stop() — silences and removes the player
 * The play() call follows the tap that started the call, so browsers allow sound.
 */
export function playIncoming(host, stream) {
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.hidden = true;
  audio.srcObject = stream;
  host.appendChild(audio);
  audio.play().catch((err) => console.warn("[go2rtc-talk] incoming sound blocked:", err?.name || err));
  return () => {
    audio.pause();
    audio.srcObject = null;
    audio.remove();
  };
}
