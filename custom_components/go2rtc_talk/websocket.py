"""websocket: go2rtc_talk/speaker, which tells a dashboard card how to reach a speaker
(the go2rtc address as browsers see it, and the stream). Open to every signed-in user.
In:  { entity_id: a speaker's Talking entity }
Out: { name, url, stream } or an error "not_found"
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN, WS_SPEAKER_INFO


def register_websocket(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_speaker_info)


@websocket_api.websocket_command({vol.Required("type"): WS_SPEAKER_INFO, vol.Required("entity_id"): str})
@callback
def ws_speaker_info(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    speaker = find_speaker(hass, msg["entity_id"])
    if speaker is None:
        connection.send_error(msg["id"], "not_found", "No go2rtc Talk speaker has that entity")
        return
    connection.send_result(msg["id"], speaker.info())


def find_speaker(hass: HomeAssistant, entity_id: str):
    entry = er.async_get(hass).async_get(entity_id)
    if not entry or entry.platform != DOMAIN or not entry.config_subentry_id:
        return None
    config_entry = hass.config_entries.async_get_entry(entry.config_entry_id)
    data = getattr(config_entry, "runtime_data", None) if config_entry else None
    return data.speakers.get(entry.config_subentry_id) if data else None
