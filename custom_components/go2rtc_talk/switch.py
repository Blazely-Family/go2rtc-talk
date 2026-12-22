"""switch: each speaker's "Duck camera sound" setting. On: while someone talks on this speaker,
the Talk card turns the camera's sound down on their screen whenever they speak (see number.py for
how far and for how long). For cameras that send the talker's own voice back. Off by default; the
last setting survives restarts.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from .const import KEY_DUCK
from .entity import SpeakerDeviceEntity
from .models import TalkConfigEntry


async def async_setup_entry(
    hass: HomeAssistant, entry: TalkConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    for speaker in entry.runtime_data.speakers.values():
        async_add_entities([DuckSwitch(hass, speaker)], config_subentry_id=speaker.subentry_id)


class DuckSwitch(SpeakerDeviceEntity, SwitchEntity, RestoreEntity):
    _attr_entity_category = EntityCategory.CONFIG
    _attr_is_on = False

    def __init__(self, hass: HomeAssistant, speaker) -> None:
        super().__init__(hass, speaker, KEY_DUCK)

    async def async_added_to_hass(self) -> None:
        last = await self.async_get_last_state()
        if last is not None:
            self._attr_is_on = last.state == "on"

    async def async_turn_on(self, **kwargs: Any) -> None:
        self._attr_is_on = True
        self.async_write_ha_state()

    async def async_turn_off(self, **kwargs: Any) -> None:
        self._attr_is_on = False
        self.async_write_ha_state()
