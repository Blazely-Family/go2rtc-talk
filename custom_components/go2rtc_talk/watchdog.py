"""watchdog: frees a speaker when its holder has gone (closed the page, lost power, lost
the network) or has held it far too long, so a stuck "busy" can't block every screen.

Runs only while someone holds the speaker: every WATCH_INTERVAL_S it asks go2rtc for talkers.
In:  hass, speaker (holds the SpeakerTurn), fetch_talkers() -> int | None
Out: start()/stop(); calls speaker.turn.clear() when decide() says "free".
"""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from datetime import timedelta

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_time_interval

from .const import CONNECT_GRACE_S, MAX_TURN_S, WATCH_INTERVAL_S
from .speaker_turn import SpeakerTurn, Turn

_LOGGER = logging.getLogger(__name__)


def decide(turn: Turn, talkers: int | None, now: float) -> str:
    """'keep' or 'free'. go2rtc not answering (None) never frees a turn early, and neither does
    a turn Home Assistant is playing itself (it never shows in go2rtc; say.py always gives it back)."""
    age = now - turn.since
    if age > MAX_TURN_S:
        return "free"
    if turn.in_home_assistant:
        return "keep"
    if talkers == 0 and age > CONNECT_GRACE_S:
        return "free"
    return "keep"


class Watchdog:
    """Polls go2rtc while a turn is held; one per speaker."""

    def __init__(
        self, hass: HomeAssistant, name: str, turn: SpeakerTurn, fetch_talkers: Callable[[], Awaitable[int | None]]
    ) -> None:
        self._hass = hass
        self._name = name
        self._turn = turn
        self._fetch_talkers = fetch_talkers
        self._cancel: Callable[[], None] | None = None

    @callback
    def follow(self) -> None:
        """Start or stop watching to match whether the speaker is held."""
        if self._turn.turn and not self._cancel:
            self._cancel = async_track_time_interval(self._hass, self._check, timedelta(seconds=WATCH_INTERVAL_S))
        elif not self._turn.turn:
            self.stop()

    @callback
    def stop(self) -> None:
        if self._cancel:
            self._cancel()
            self._cancel = None

    async def _check(self, _now=None) -> None:
        turn = self._turn.turn
        if not turn:
            self.stop()
            return
        talkers = await self._fetch_talkers()
        if self._turn.turn is turn and decide(turn, talkers, time.time()) == "free":
            _LOGGER.info("%s: freeing the speaker; %s is no longer connected", self._name, turn.holder)
            self._turn.clear()
