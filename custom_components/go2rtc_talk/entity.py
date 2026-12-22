"""entity: the bases speaker entities share.
  SpeakerDeviceEntity: the device and unique id, nothing else (the setting entities use this).
  SpeakerEntity: also redraws whenever the turn changes (Talking, Talking from, Talk type).

The device is the speaker; when the speaker names a camera, the device sits under the camera's device
(via_device), so it shows up next to the camera it belongs to.
"""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity

from .const import DOMAIN
from .speaker import Speaker


def speaker_device_info(hass: HomeAssistant, speaker: Speaker) -> DeviceInfo:
    info = DeviceInfo(
        identifiers={(DOMAIN, speaker.subentry_id)},
        name=speaker.name,
        manufacturer="go2rtc",
        model="Talk speaker",
    )
    via = _camera_device_identifier(hass, speaker.camera)
    if via:
        info["via_device"] = via
    return info


def _camera_device_identifier(hass: HomeAssistant, camera: str | None) -> tuple[str, str] | None:
    if not camera:
        return None
    entry = er.async_get(hass).async_get(camera)
    device = entry and entry.device_id and dr.async_get(hass).async_get(entry.device_id)
    return next(iter(device.identifiers), None) if device else None


class SpeakerDeviceEntity(Entity):
    """One entity on a speaker's device. key = its translation key and the end of its unique id."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, hass: HomeAssistant, speaker: Speaker, key: str) -> None:
        self.speaker = speaker
        self._attr_translation_key = key
        self._attr_unique_id = f"{speaker.subentry_id}_{key}"
        self._attr_device_info = speaker_device_info(hass, speaker)


class SpeakerEntity(SpeakerDeviceEntity):
    """One fact about who holds a speaker. Subclasses say which fact."""

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self.speaker.turn.listen(self.async_write_ha_state))
