"""say: speaks text on a speaker through Home Assistant instead of through a browser.

The text goes to the speaker's media player (the camera's own speaker as Home Assistant sees it)
with Home Assistant's text-to-speech, so it works from any screen or phone that can reach Home
Assistant, with no direct path to go2rtc. The speaker is held for the whole message, so every
screen shows who is speaking and nobody can talk over it.

In:  hass, speaker (speaker.py), SayRequest, the caller's context
Out: returns once the camera has finished speaking. Raises SpeakerBusy when someone else holds
     the speaker, NoMediaPlayer when the speaker has none set. Always gives the speaker back.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from homeassistant.core import Context, HomeAssistant

from .const import KIND_PHRASE


class NoMediaPlayer(Exception):
    """The speaker has no media player set, so Home Assistant can't play to it."""


@dataclass(frozen=True)
class SayRequest:
    """One message to speak."""

    message: str
    tts_engine: str
    holder: str
    client_id: str
    language: str | None = None
    options: dict[str, Any] = field(default_factory=dict)


async def say(hass: HomeAssistant, speaker, request: SayRequest, context: Context | None) -> None:
    if not speaker.media_player:
        raise NoMediaPlayer
    speaker.claim(request.client_id, request.holder, KIND_PHRASE, in_home_assistant=True)
    try:
        data: dict[str, Any] = {"media_player_entity_id": speaker.media_player, "message": request.message}
        if request.language:
            data["language"] = request.language
        if request.options:
            data["options"] = request.options
        # tts.speak waits for the media player, and a camera speaker's play_media returns once
        # the message has finished, so this returns when the camera stops speaking.
        await hass.services.async_call(
            "tts", "speak", data, target={"entity_id": request.tts_engine}, blocking=True, context=context
        )
    finally:
        speaker.release(request.client_id)
