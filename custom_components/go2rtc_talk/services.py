"""services: the actions the cards call. Each targets a speaker's Talking entity and runs that
entity's method (binary_sensor.py). Any signed-in user may call them, so wall panels with
non-admin logins can talk.
  claim / release -> hold or give back the speaker while a browser sends sound over go2rtc
  say             -> speak text through Home Assistant (say.py); returns when it has been spoken
"""

from __future__ import annotations

import uuid

import voluptuous as vol
from homeassistant.components.binary_sensor import DOMAIN as BINARY_SENSOR_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import service

from .const import (
    ATTR_CLIENT_ID,
    ATTR_FROM,
    ATTR_KIND,
    ATTR_LANGUAGE,
    ATTR_MESSAGE,
    ATTR_OPTIONS,
    ATTR_TTS_ENGINE,
    DOMAIN,
    KIND_VOICE,
    KINDS,
    SERVICE_CLAIM,
    SERVICE_RELEASE,
    SERVICE_SAY,
)
from .say import SayRequest

CLAIM_SCHEMA = {
    vol.Required(ATTR_CLIENT_ID): cv.string,
    vol.Required(ATTR_FROM): cv.string,
    vol.Optional(ATTR_KIND, default=KIND_VOICE): vol.In(KINDS),
}
RELEASE_SCHEMA = {vol.Required(ATTR_CLIENT_ID): cv.string}
SAY_SCHEMA = {
    vol.Required(ATTR_MESSAGE): vol.All(cv.string, vol.Strip, vol.Length(min=1)),
    vol.Required(ATTR_TTS_ENGINE): cv.entity_domain("tts"),
    vol.Optional(ATTR_LANGUAGE): cv.string,
    vol.Optional(ATTR_OPTIONS, default={}): dict,
    vol.Optional(ATTR_FROM, default="Home Assistant"): cv.string,
    vol.Optional(ATTR_CLIENT_ID): cv.string,
}


def register_services(hass: HomeAssistant) -> None:
    service.async_register_platform_entity_service(
        hass,
        DOMAIN,
        SERVICE_CLAIM,
        entity_domain=BINARY_SENSOR_DOMAIN,
        schema=CLAIM_SCHEMA,
        func=_claim,
    )
    service.async_register_platform_entity_service(
        hass,
        DOMAIN,
        SERVICE_RELEASE,
        entity_domain=BINARY_SENSOR_DOMAIN,
        schema=RELEASE_SCHEMA,
        func=_release,
    )
    service.async_register_platform_entity_service(
        hass,
        DOMAIN,
        SERVICE_SAY,
        entity_domain=BINARY_SENSOR_DOMAIN,
        schema=SAY_SCHEMA,
        func=_say,
    )


async def _claim(entity, call) -> None:
    await entity.async_claim(call.data[ATTR_CLIENT_ID], call.data[ATTR_FROM], call.data[ATTR_KIND])


async def _release(entity, call) -> None:
    await entity.async_release(call.data[ATTR_CLIENT_ID])


async def _say(entity, call) -> None:
    request = SayRequest(
        message=call.data[ATTR_MESSAGE],
        tts_engine=call.data[ATTR_TTS_ENGINE],
        holder=call.data[ATTR_FROM],
        client_id=call.data.get(ATTR_CLIENT_ID) or f"say-{uuid.uuid4().hex}",
        language=call.data.get(ATTR_LANGUAGE),
        options=call.data[ATTR_OPTIONS],
    )
    await entity.async_say(request, call.context)
