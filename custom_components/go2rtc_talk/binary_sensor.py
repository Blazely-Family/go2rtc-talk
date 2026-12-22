"""binary_sensor: each speaker's "Talking" entity: on while someone holds the speaker.

It is also the entity the cards are set up with and the target of the claim/release/say actions
(see services.py), so its methods are the actions' entry points.
"""

from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorEntity
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import DOMAIN, KIND_VOICE
from .entity import SpeakerEntity
from .models import TalkConfigEntry
from .say import NoMediaPlayer, SayRequest, say
from .speaker_turn import SpeakerBusy


async def async_setup_entry(
    hass: HomeAssistant, entry: TalkConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    for speaker in entry.runtime_data.speakers.values():
        async_add_entities([TalkingSensor(hass, speaker)], config_subentry_id=speaker.subentry_id)


class TalkingSensor(SpeakerEntity, BinarySensorEntity):
    """On while someone is talking or a phrase is playing."""

    def __init__(self, hass: HomeAssistant, speaker) -> None:
        super().__init__(hass, speaker, "talking")

    @property
    def is_on(self) -> bool:
        return self.speaker.turn.turn is not None

    async def async_claim(self, client_id: str, holder: str, kind: str = KIND_VOICE) -> None:
        try:
            self.speaker.claim(client_id, holder, kind)
        except SpeakerBusy as busy:
            raise self._busy(busy) from busy

    async def async_release(self, client_id: str) -> None:
        self.speaker.release(client_id)

    async def async_say(self, request: SayRequest, context: Context | None) -> None:
        try:
            await say(self.hass, self.speaker, request, context)
        except SpeakerBusy as busy:
            raise self._busy(busy) from busy
        except NoMediaPlayer as missing:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="no_media_player",
                translation_placeholders={"speaker": self.speaker.name},
            ) from missing

    def _busy(self, busy: SpeakerBusy) -> ServiceValidationError:
        return ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="busy",
            translation_placeholders={"holder": busy.turn.holder, "speaker": self.speaker.name},
        )
