"""frontend: serves the go2rtc Talk cards from this integration, so card and integration always match.

In:  hass, once at start-up (from async_setup)
Out: GET /go2rtc_talk/go2rtc-talk-card.js serves frontend/go2rtc-talk-card.js (built from cards/),
     and every dashboard loads it, tagged ?v=<integration version> so a browser picks up a new release
     after its next reload. Nobody has to add or bump a dashboard resource by hand.
Needs Home Assistant's frontend to be loaded first (after_dependencies). Without it (tests, or a
headless install) there are no dashboards to serve, so this does nothing.
"""

from __future__ import annotations

from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

from .const import DOMAIN

CARD_FILE = Path(__file__).parent / "frontend" / "go2rtc-talk-card.js"
CARD_URL = f"/{DOMAIN}/go2rtc-talk-card.js"


async def register_cards(hass: HomeAssistant) -> None:
    await hass.http.async_register_static_paths([StaticPathConfig(CARD_URL, str(CARD_FILE), cache_headers=False)])
    if "frontend" not in hass.config.components:
        return
    from homeassistant.components.frontend import add_extra_js_url

    version = (await async_get_integration(hass, DOMAIN)).version
    add_extra_js_url(hass, f"{CARD_URL}?v={version}")
