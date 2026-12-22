"""sensor: each speaker's "Talking from" (who holds the speaker) and "Talk type" (voice or phrase).
Both are empty (unknown) while the speaker is free."""

from __future__ import annotations

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import KINDS
from .entity import SpeakerEntity
from .models import TalkConfigEntry


async def async_setup_entry(
    hass: HomeAssistant, entry: TalkConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    for speaker in entry.runtime_data.speakers.values():
        async_add_entities(
            [TalkingFromSensor(hass, speaker), TalkTypeSensor(hass, speaker)], config_subentry_id=speaker.subentry_id
        )


class TalkingFromSensor(SpeakerEntity, SensorEntity):
    def __init__(self, hass: HomeAssistant, speaker) -> None:
        super().__init__(hass, speaker, "talking_from")

    @property
    def native_value(self) -> str | None:
        turn = self.speaker.turn.turn
        return turn.holder if turn else None


class TalkTypeSensor(SpeakerEntity, SensorEntity):
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = KINDS

    def __init__(self, hass: HomeAssistant, speaker) -> None:
        super().__init__(hass, speaker, "talk_type")

    @property
    def native_value(self) -> str | None:
        turn = self.speaker.turn.turn
        return turn.kind if turn else None
