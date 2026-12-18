"""The integration serves its own cards, and ships the card build that matches its version."""

import json
import re
from pathlib import Path
from unittest.mock import patch

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

from custom_components.go2rtc_talk.const import DOMAIN
from custom_components.go2rtc_talk.frontend import CARD_FILE, CARD_URL

ROOT = Path(__file__).parent.parent


def test_card_build_matches_integration_version():
    manifest = json.loads((ROOT / "custom_components" / DOMAIN / "manifest.json").read_text())
    [built] = re.findall(r'VERSION = "([^"]+)"', CARD_FILE.read_text())
    [source] = re.findall(r'VERSION = "([^"]+)"', (ROOT / "cards" / "src" / "go2rtc-talk-card.js").read_text())
    assert built == source == manifest["version"]


async def test_card_is_served(hass: HomeAssistant, hass_client):
    assert await async_setup_component(hass, DOMAIN, {})
    client = await hass_client()
    response = await client.get(CARD_URL)
    assert response.status == 200
    assert "go2rtc-talk-card" in await response.text()


async def test_card_loads_on_every_dashboard(hass: HomeAssistant):
    hass.config.components.add("frontend")
    with patch("homeassistant.components.frontend.add_extra_js_url") as add:
        assert await async_setup_component(hass, DOMAIN, {})
    add.assert_called_once()
    assert add.call_args.args[1].startswith(CARD_URL + "?v=")
