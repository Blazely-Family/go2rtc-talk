/**
 * describe-busy: the words for "someone else has the speaker", shared by all the cards.
 * In:  speaker state (read-speaker-state) and whether go2rtc reports a talker (standalone speakers)
 * Out: string | null (null when the speaker is free)
 */
export function describeBusy(speakerState, go2rtcBusy) {
  if (speakerState.busy) {
    const who = speakerState.from || "Someone";
    return speakerState.kind === "phrase" ? `${who} is sending a phrase` : `${who} is talking`;
  }
  return go2rtcBusy ? "Someone is talking" : null;
}
