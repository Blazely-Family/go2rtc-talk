/**
 * resolve-door: works out which door (camera speaker) a card talks to.
 * Two ways to say it in the card config:
 *   entity: the door's "Talking" entity from the go2rtc Talk integration. The integration holds
 *           the go2rtc address and stream, and shares who is talking with every panel.
 *   url + stream: talk straight to go2rtc with no integration. Busy is then found by asking
 *           go2rtc who is connected (see poll-go2rtc-busy.js); nobody's name is known.
 * In:  hass, config (already read by read-talk-config / read-phrase-config)
 * Out: Promise<door> where door = { key, name, entityId | null, wsUrl, streamsUrl, iceServers }
 */
import { go2rtcUrls } from "./go2rtc-urls.js";

export async function resolveDoor(hass, config) {
  if (config.entity) {
    const info = await hass.callWS({ type: "go2rtc_talk/door", entity_id: config.entity });
    return makeDoor({ name: info.name, entityId: config.entity, url: info.url, stream: info.stream, config });
  }
  return makeDoor({ name: config.stream, entityId: null, url: config.url, stream: config.stream, config });
}

function makeDoor({ name, entityId, url, stream, config }) {
  return {
    key: entityId || `${url}#${stream}`,
    name,
    entityId,
    ...go2rtcUrls(url, stream),
    iceServers: config.ice_servers || [],
  };
}
