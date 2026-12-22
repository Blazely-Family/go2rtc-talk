"""Set-up, entities, claim/release/say actions and the speaker websocket, against a made-up go2rtc."""

from types import MappingProxyType

import pytest
from homeassistant.config_entries import ConfigSubentryData
from homeassistant.core import HomeAssistant, ServiceCall, State
from homeassistant.exceptions import ServiceValidationError
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    mock_restore_cache_with_extra_data,
)

from custom_components.go2rtc_talk.const import (
    CONF_BROWSER_URL,
    CONF_MEDIA_PLAYER,
    CONF_SERVER_URL,
    CONF_STREAM,
    DOMAIN,
)

SERVER = "http://192.0.2.10:1984"
BROWSER = "https://go2rtc.example.test:8443"
TALKING = "binary_sensor.front_speaker_talking"
FROM = "sensor.front_speaker_talking_from"
KIND = "sensor.front_speaker_talk_type"


SPEAKER_PLAYER = "media_player.front_speaker"


async def _set_up(hass: HomeAssistant, speaker_data: dict):
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="go2rtc",
        data={CONF_SERVER_URL: SERVER, CONF_BROWSER_URL: BROWSER},
        subentries_data=[
            ConfigSubentryData(
                data=MappingProxyType(speaker_data),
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


@pytest.fixture
async def speaker_entry(hass: HomeAssistant):
    return await _set_up(hass, {CONF_STREAM: "front_speaker_talk"})


@pytest.fixture
async def say_entry(hass: HomeAssistant):
    return await _set_up(hass, {CONF_STREAM: "front_speaker_talk", CONF_MEDIA_PLAYER: SPEAKER_PLAYER})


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
    assert msg["result"] == {"name": "Front speaker", "url": BROWSER, "stream": "front_speaker_talk", "say": False}
    await client.send_json({"id": 2, "type": "go2rtc_talk/speaker", "entity_id": "binary_sensor.nope"})
    assert (await client.receive_json())["error"]["code"] == "not_found"


async def test_unload(hass: HomeAssistant, speaker_entry):
    await _claim(hass, "c1", "Kitchen")
    assert await hass.config_entries.async_unload(speaker_entry.entry_id)


async def _say(hass, message, holder="Kitchen", client_id="c1"):
    await hass.services.async_call(
        DOMAIN,
        "say",
        {"message": message, "tts_engine": "tts.made_up", "from": holder, "client_id": client_id},
        target={"entity_id": TALKING},
        blocking=True,
    )


async def test_say_holds_the_speaker_while_home_assistant_speaks(hass: HomeAssistant, say_entry):
    seen: list[tuple[dict, str | None, str | None]] = []

    async def fake_speak(call: ServiceCall) -> None:
        # While the message plays, every screen sees who is speaking.
        seen.append((dict(call.data), hass.states.get(TALKING).state, hass.states.get(FROM).state))

    hass.services.async_register("tts", "speak", fake_speak)
    await _say(hass, "  Be right there  ")
    await hass.async_block_till_done()

    data, talking, holder = seen[0]
    assert data["media_player_entity_id"] == SPEAKER_PLAYER
    assert data["message"] == "Be right there"
    assert data["entity_id"] == "tts.made_up"
    assert (talking, holder) == ("on", "Kitchen")
    assert hass.states.get(TALKING).state == "off"


async def test_say_is_refused_while_someone_talks_and_frees_the_speaker_on_failure(hass: HomeAssistant, say_entry):
    async def broken_speak(call: ServiceCall) -> None:
        raise RuntimeError("speaker offline")

    hass.services.async_register("tts", "speak", broken_speak)
    await _claim(hass, "c2", "Hall")
    with pytest.raises(ServiceValidationError) as busy:
        await _say(hass, "Hello")
    assert busy.value.translation_key == "busy"
    await hass.services.async_call(DOMAIN, "release", {"client_id": "c2"}, target={"entity_id": TALKING}, blocking=True)

    with pytest.raises(RuntimeError):
        await _say(hass, "Hello")
    assert hass.states.get(TALKING).state == "off"


async def test_say_needs_a_media_player(hass: HomeAssistant, speaker_entry, hass_ws_client):
    with pytest.raises(ServiceValidationError) as missing:
        await _say(hass, "Hello")
    assert missing.value.translation_key == "no_media_player"


async def test_websocket_says_when_text_can_go_through_home_assistant(hass: HomeAssistant, say_entry, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "go2rtc_talk/speaker", "entity_id": TALKING})
    assert (await client.receive_json())["result"]["say"] is True


DUCK = "switch.front_speaker_duck_camera_sound"
DUCK_HOLD = "number.front_speaker_duck_hold"
DUCK_LEVEL = "number.front_speaker_duck_level"
DUCK_TRIGGER = "number.front_speaker_duck_trigger"


async def test_ducking_settings_start_off_with_defaults_and_can_change(hass: HomeAssistant, speaker_entry):
    assert hass.states.get(DUCK).state == "off"
    assert float(hass.states.get(DUCK_HOLD).state) == 600
    assert float(hass.states.get(DUCK_LEVEL).state) == 10
    assert float(hass.states.get(DUCK_TRIGGER).state) == -40

    await hass.services.async_call("switch", "turn_on", target={"entity_id": DUCK}, blocking=True)
    await hass.services.async_call(
        "number", "set_value", {"value": 900}, target={"entity_id": DUCK_HOLD}, blocking=True
    )
    assert hass.states.get(DUCK).state == "on"
    assert float(hass.states.get(DUCK_HOLD).state) == 900


async def test_ducking_settings_survive_a_restart(hass: HomeAssistant):
    mock_restore_cache_with_extra_data(
        hass,
        [
            (State(DUCK, "on"), {}),
            (
                State(DUCK_HOLD, "1200"),
                {"native_value": 1200, "native_unit_of_measurement": "ms", "native_min_value": 0, "native_max_value": 3000, "native_step": 50},
            )
        ],
    )
    await _set_up(hass, {CONF_STREAM: "front_speaker_talk"})
    assert hass.states.get(DUCK).state == "on"
    assert float(hass.states.get(DUCK_HOLD).state) == 1200
    assert float(hass.states.get(DUCK_LEVEL).state) == 10
