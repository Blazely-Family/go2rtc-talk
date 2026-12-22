/**
 * read-speaker-config: the speaker part of a card's settings, shared by all the cards.
 * Either `entity` (the speaker's Talking entity from the go2rtc Talk integration) or `url` + `stream`
 * (go2rtc directly, no integration). Throws a readable error when neither is given, which Home
 * Assistant shows in place of the card.
 * In:  raw card config
 * Out: { entity, url, stream, from, ice_servers }
 */
export function readSpeakerConfig(raw) {
  const entity = raw.entity || null;
  const url = raw.url || null;
  const stream = raw.stream || null;
  if (!entity && !(url && stream)) {
    throw new Error("Set `entity` (a go2rtc Talk speaker), or `url` and `stream` for go2rtc directly.");
  }
  return {
    entity,
    url,
    stream,
    from: raw.from || null,
    ice_servers: Array.isArray(raw.ice_servers) ? raw.ice_servers : [],
  };
}
