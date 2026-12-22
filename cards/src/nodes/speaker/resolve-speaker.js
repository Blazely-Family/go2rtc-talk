/**
 * resolve-speaker: works out which camera speaker a card talks to.
 * Two ways to say it in the card config:
 *   entity: the speaker's "Talking" entity from the go2rtc Talk integration. The integration holds
 *           the go2rtc address and stream, and shares who is talking with every panel.
 *   url + stream: talk straight to go2rtc with no integration. Busy is then found by asking
 *           go2rtc who is connected (see poll-go2rtc-busy.js); nobody's name is known.
 * In:  hass, config (already read by read-talk-config / read-phrase-config)
 * Out: Promise<speaker> where speaker = { key, name, entityId | null, wsUrl, streamsUrl, iceServers, canSay }
 *      canSay: Home Assistant can speak text on this speaker itself (the integration's say action),
 *      so phrases and replies need no direct path from this screen to go2rtc.
 */
import { go2rtcUrls } from "./go2rtc-urls.js";

export async function resolveSpeaker(hass, config) {
  if (config.entity) {
    const info = await hass.callWS({ type: "go2rtc_talk/speaker", entity_id: config.entity });
    return makeSpeaker({ name: info.name, entityId: config.entity, url: info.url, stream: info.stream, canSay: !!info.say, config });
  }
  return makeSpeaker({ name: config.stream, entityId: null, url: config.url, stream: config.stream, canSay: false, config });
}

function makeSpeaker({ name, entityId, url, stream, canSay, config }) {
  return {
    canSay,
    key: entityId || `${url}#${stream}`,
    name,
    entityId,
    ...go2rtcUrls(url, stream),
    iceServers: config.ice_servers || [],
  };
}
