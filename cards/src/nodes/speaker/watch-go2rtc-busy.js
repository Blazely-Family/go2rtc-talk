/**
 * watch-go2rtc-busy: for speakers without the integration, keeps asking go2rtc every few seconds
 * whether someone is talking, while the card is on screen and this card isn't talking itself
 * (our own connection would count as a talker).
 * In:  { streamsUrl, shouldCheck() -> bool, onChange(busy: bool), intervalMs }
 * Out: stop()
 */
import { fetchTalkers } from "./poll-go2rtc-busy.js";

export function watchGo2rtcBusy({ streamsUrl, shouldCheck, onChange, intervalMs = 3000 }) {
  let last = false;
  let stopped = false;
  const check = async () => {
    if (stopped || !shouldCheck()) return;
    const busy = (await fetchTalkers(streamsUrl)) > 0;
    if (!stopped && busy !== last) { last = busy; onChange(busy); }
  };
  check();
  const timer = setInterval(check, intervalMs);
  return () => { stopped = true; clearInterval(timer); };
}
