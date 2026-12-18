"""Set-up screens: server, then a speaker, each checked against a made-up go2rtc."""

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.go2rtc_talk.const import DOMAIN

SERVER = "http://192.0.2.10:1984"


async def test_server_then_speaker(hass: HomeAssistant, aioclient_mock):
    aioclient_mock.get(f"{SERVER}/api/streams", json={"front_speaker_talk": {}, "garden": {}})
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"name": "go2rtc", "server_url": SERVER, "browser_url": "https://go2rtc.example.test:8443"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    entry = result["result"]

    flow = await hass.config_entries.subentries.async_init((entry.entry_id, "speaker"), context={"source": "user"})
    bad = await hass.config_entries.subentries.async_configure(
        flow["flow_id"], {"name": "Front speaker", "stream": "nope"}
    )
    assert bad["errors"] == {"stream": "stream_not_found"}
    done = await hass.config_entries.subentries.async_configure(
        flow["flow_id"], {"name": "Front speaker", "stream": "front_speaker_talk"}
    )
    assert done["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert hass.states.get("binary_sensor.front_speaker_talking") is not None


async def test_server_not_answering(hass: HomeAssistant, aioclient_mock):
    aioclient_mock.get(f"{SERVER}/api/streams", status=500)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"name": "go2rtc", "server_url": SERVER, "browser_url": "https://x.example.test"}
    )
    assert result["errors"] == {"base": "cannot_connect"}


async def test_same_server_twice(hass: HomeAssistant):
    MockConfigEntry(domain=DOMAIN, data={"server_url": SERVER, "browser_url": "https://x"}).add_to_hass(hass)
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"name": "go2rtc", "server_url": SERVER, "browser_url": "https://x"}
    )
    assert result["reason"] == "already_configured"
