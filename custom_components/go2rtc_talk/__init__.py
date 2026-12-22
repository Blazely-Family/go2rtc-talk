"""go2rtc Talk: shares who is using a camera speaker (through go2rtc) between dashboards.

Wiring only:
  config entry  = one go2rtc server (how HA reaches it, and how browsers reach it)
  subentry      = one speaker (a go2rtc stream that can play sound on a camera speaker) -> a device: Talking, Talking from, Talk type, and the ducking settings
  services.py   = claim / release, called by the go2rtc Talk cards
  websocket.py  = go2rtc_talk/speaker, tells a card the go2rtc address and stream
  watchdog.py   = frees a speaker whose holder has gone
  frontend.py   = serves the Talk and Phrase cards to every dashboard
"""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.typing import ConfigType

from .const import CONF_BROWSER_URL, CONF_SERVER_URL, DOMAIN, SUBENTRY_SPEAKER
from .frontend import register_cards
from .models import TalkConfigEntry, TalkData
from .services import register_services
from .speaker import Server, Speaker
from .websocket import register_websocket

PLATFORMS = [Platform.BINARY_SENSOR, Platform.NUMBER, Platform.SENSOR, Platform.SWITCH]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    register_services(hass)
    register_websocket(hass)
    await register_cards(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: TalkConfigEntry) -> bool:
    server = Server(
        session=async_get_clientsession(hass),
        server_url=entry.data[CONF_SERVER_URL],
        browser_url=entry.data[CONF_BROWSER_URL],
    )
    data = TalkData(server=server)
    for subentry in entry.subentries.values():
        if subentry.subentry_type == SUBENTRY_SPEAKER:
            data.speakers[subentry.subentry_id] = Speaker(hass, server, subentry)
    entry.runtime_data = data
    entry.async_on_unload(entry.add_update_listener(_reload))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: TalkConfigEntry) -> bool:
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        for speaker in entry.runtime_data.speakers.values():
            speaker.close()
    return unloaded


async def _reload(hass: HomeAssistant, entry: TalkConfigEntry) -> None:
    """Speakers added, changed or removed, or addresses changed: start again with the new set."""
    await hass.config_entries.async_reload(entry.entry_id)
