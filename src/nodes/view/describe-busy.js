/**
 * describe-busy: the words for "someone else has the speaker", shared by both cards.
 * In:  door state (read-door-state) and whether go2rtc reports a talker (standalone doors)
 * Out: string | null (null when the speaker is free)
 */
export function describeBusy(doorState, go2rtcBusy) {
  if (doorState.busy) {
    const who = doorState.from || "Someone";
    return doorState.kind === "phrase" ? `${who} is sending a phrase` : `${who} is talking`;
  }
  return go2rtcBusy ? "Someone is talking" : null;
}
