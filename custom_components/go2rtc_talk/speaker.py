"""speaker: one speaker at run time: its settings, who holds it, and its watchdog.

In:  hass, the go2rtc server (session + server_url), a speaker subentry
Out: Speaker with .turn (SpeakerTurn), .media_player (or None), .info() for dashboards,
     claim()/release() used by the services, and close() on unload.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import aiohttp
from homeassistant.config_entries import ConfigSubentry
from homeassistant.core import HomeAssistant

from .const import CONF_CAMERA, CONF_MEDIA_PLAYER, CONF_STREAM
from .go2rtc_talkers import fetch_talkers
from .speaker_turn import SpeakerTurn, Turn
from .watchdog import Watchdog


@dataclass(frozen=True)
class Server:
    """The go2rtc server a config entry points at."""

    session: aiohttp.ClientSession
    server_url: str
    browser_url: str


class Speaker:
    """A go2rtc stream with a speaker, as one device in Home Assistant."""

    def __init__(self, hass: HomeAssistant, server: Server, subentry: ConfigSubentry) -> None:
        self.subentry_id = subentry.subentry_id
        self.name = subentry.title
        self.stream: str = subentry.data[CONF_STREAM]
        self.camera: str | None = subentry.data.get(CONF_CAMERA)
        self.media_player: str | None = subentry.data.get(CONF_MEDIA_PLAYER)
        self._server = server
        self.turn = SpeakerTurn()
        self._watchdog = Watchdog(
            hass, self.name, self.turn, lambda: fetch_talkers(server.session, server.server_url, self.stream)
        )
        self._unlisten = self.turn.listen(self._watchdog.follow)

    def info(self) -> dict[str, str | bool]:
        """What a dashboard card needs to connect. say: spoken text can go through Home Assistant
        (the say action) instead of the browser's own line to go2rtc."""
        return {
            "name": self.name,
            "url": self._server.browser_url,
            "stream": self.stream,
            "say": self.media_player is not None,
        }

    def claim(self, client_id: str, holder: str, kind: str, in_home_assistant: bool = False) -> Turn:
        return self.turn.claim(client_id, holder, kind, time.time(), in_home_assistant)

    def release(self, client_id: str) -> None:
        self.turn.release(client_id)

    def close(self) -> None:
        self._unlisten()
        self._watchdog.stop()
