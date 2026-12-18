"""Set-up, entities, claim/release actions and the speaker websocket, against a made-up go2rtc."""

from types import MappingProxyType

import pytest
from homeassistant.config_entries import ConfigSubentryData
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.go2rtc_talk.const import CONF_BROWSER_URL, CONF_SERVER_URL, CONF_STREAM, DOMAIN

SERVER = "http://192.0.2.10:1984"
BROWSER = "https://go2rtc.example.test:8443"
TALKING = "binary_sensor.front_speaker_talking"
FROM = "sensor.front_speaker_talking_from"
KIND = "sensor.front_speaker_talk_type"


@pytest.fixture
async def speaker_entry(hass: HomeAssistant):
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="go2rtc",
        data={CONF_SERVER_URL: SERVER, CONF_BROWSER_URL: BROWSER},
        subentries_data=[
            ConfigSubentryData(
                data=MappingProxyType({CONF_STREAM: "front_speaker_talk"}),
                subentry_type="speaker",
                title="Front speaker",
                unique_id=None,
            )
        ],
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def _claim(hass, client_id, holder, kind="voice"):
    await hass.services.async_call(
        DOMAIN,
        "claim",
        {"client_id": client_id, "from": holder, "kind": kind},
        target={"entity_id": TALKING},
        blocking=True,
    )


async def test_entities_follow_the_claim(hass: HomeAssistant, speaker_entry):
    assert hass.states.get(TALKING).state == "off"
    await _claim(hass, "c1", "Kitchen", "phrase")
    assert hass.states.get(TALKING).state == "on"
    assert hass.states.get(FROM).state == "Kitchen"
    assert hass.states.get(KIND).state == "phrase"

    with pytest.raises(ServiceValidationError) as busy:
        await _claim(hass, "c2", "Hall")
    assert busy.value.translation_key == "busy"

    await hass.services.async_call(DOMAIN, "release", {"client_id": "c2"}, target={"entity_id": TALKING}, blocking=True)
    assert hass.states.get(TALKING).state == "on"
    await hass.services.async_call(DOMAIN, "release", {"client_id": "c1"}, target={"entity_id": TALKING}, blocking=True)
    assert hass.states.get(TALKING).state == "off"
    assert hass.states.get(FROM).state == "unknown"


async def test_websocket_tells_the_card_where_to_connect(hass: HomeAssistant, speaker_entry, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "go2rtc_talk/speaker", "entity_id": TALKING})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"] == {"name": "Front speaker", "url": BROWSER, "stream": "front_speaker_talk"}
    await client.send_json({"id": 2, "type": "go2rtc_talk/speaker", "entity_id": "binary_sensor.nope"})
    assert (await client.receive_json())["error"]["code"] == "not_found"


async def test_unload(hass: HomeAssistant, speaker_entry):
    await _claim(hass, "c1", "Kitchen")
    assert await hass.config_entries.async_unload(speaker_entry.entry_id)
