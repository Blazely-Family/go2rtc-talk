"""models: what a loaded config entry keeps at run time (entry.runtime_data)."""

from __future__ import annotations

from dataclasses import dataclass, field

from homeassistant.config_entries import ConfigEntry

from .speaker import Server, Speaker


@dataclass
class TalkData:
    server: Server
    speakers: dict[str, Speaker] = field(default_factory=dict)  # by subentry id


type TalkConfigEntry = ConfigEntry[TalkData]
