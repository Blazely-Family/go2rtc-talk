"""speaker_turn: who holds one speaker. Pure state, no Home Assistant calls.

In:  claim(client_id, holder, kind, now, in_home_assistant=False) / release(client_id) / clear() / listeners
Out: the current Turn (or None); claim raises SpeakerBusy when someone else holds it.
Every change tells the listeners (the speaker's entities and its watchdog) once.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Turn:
    """One person's go on the speaker."""

    client_id: str
    holder: str
    kind: str
    since: float
    # True while Home Assistant itself is playing to the speaker (the say action), so go2rtc
    # shows no talker and the watchdog must not take that as the holder having gone.
    in_home_assistant: bool = False


class SpeakerBusy(Exception):
    """Raised when a claim is refused because someone else holds the speaker."""

    def __init__(self, turn: Turn) -> None:
        super().__init__(f"{turn.holder} has the speaker")
        self.turn = turn


class SpeakerTurn:
    """Holds at most one Turn. A claim by the current holder just updates it."""

    def __init__(self) -> None:
        self.turn: Turn | None = None
        self._listeners: list[Callable[[], None]] = []

    def listen(self, callback: Callable[[], None]) -> Callable[[], None]:
        self._listeners.append(callback)
        return lambda: self._listeners.remove(callback)

    def claim(self, client_id: str, holder: str, kind: str, now: float, in_home_assistant: bool = False) -> Turn:
        current = self.turn
        if current and current.client_id != client_id:
            raise SpeakerBusy(current)
        since = current.since if current else now
        self.turn = Turn(
            client_id=client_id, holder=holder, kind=kind, since=since, in_home_assistant=in_home_assistant
        )
        if self.turn != current:
            self._changed()
        return self.turn

    def release(self, client_id: str) -> bool:
        """Frees the speaker if this client holds it. Returns True if it did."""
        if not self.turn or self.turn.client_id != client_id:
            return False
        self.clear()
        return True

    def clear(self) -> None:
        if self.turn is None:
            return
        self.turn = None
        self._changed()

    def _changed(self) -> None:
        for callback in list(self._listeners):
            callback()
