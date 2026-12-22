"""number: each speaker's ducking settings, used by the Talk card while "Duck camera sound" is on.
  Duck hold (ms):     how long the camera stays down after you stop speaking. The camera's echo
                      of your voice arrives late, so this covers its tail.
  Duck level (%):     the camera's volume on your screen while ducked (0 = silent).
  Duck trigger (dB):  how loud your microphone must be to count as you speaking. Lower = more
                      sensitive; raise it if room noise keeps the camera ducked.
Each keeps its last value through restarts. The card reads them live, so changes apply mid-talk.
"""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.components.number import NumberMode, RestoreNumber
from homeassistant.const import PERCENTAGE, EntityCategory, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import (
    DUCK_HOLD_MS,
    DUCK_LEVEL_PCT,
    DUCK_TRIGGER_DB,
    KEY_DUCK_HOLD,
    KEY_DUCK_LEVEL,
    KEY_DUCK_TRIGGER,
)
from .entity import SpeakerDeviceEntity
from .models import TalkConfigEntry


@dataclass(frozen=True)
class Setting:
    key: str
    default: float
    low: float
    high: float
    step: float
    unit: str


SETTINGS = [
    Setting(KEY_DUCK_HOLD, DUCK_HOLD_MS, 0, 3000, 50, UnitOfTime.MILLISECONDS),
    Setting(KEY_DUCK_LEVEL, DUCK_LEVEL_PCT, 0, 100, 5, PERCENTAGE),
    Setting(KEY_DUCK_TRIGGER, DUCK_TRIGGER_DB, -70, -10, 1, "dB"),
]


async def async_setup_entry(
    hass: HomeAssistant, entry: TalkConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    for speaker in entry.runtime_data.speakers.values():
        async_add_entities(
            [SpeakerSetting(hass, speaker, setting) for setting in SETTINGS], config_subentry_id=speaker.subentry_id
        )


class SpeakerSetting(SpeakerDeviceEntity, RestoreNumber):
    _attr_entity_category = EntityCategory.CONFIG
    _attr_mode = NumberMode.BOX

    def __init__(self, hass: HomeAssistant, speaker, setting: Setting) -> None:
        super().__init__(hass, speaker, setting.key)
        self._attr_native_value = setting.default
        self._attr_native_min_value = setting.low
        self._attr_native_max_value = setting.high
        self._attr_native_step = setting.step
        self._attr_native_unit_of_measurement = setting.unit

    async def async_added_to_hass(self) -> None:
        last = await self.async_get_last_number_data()
        if last is not None and last.native_value is not None:
            self._attr_native_value = last.native_value

    async def async_set_native_value(self, value: float) -> None:
        self._attr_native_value = value
        self.async_write_ha_state()
