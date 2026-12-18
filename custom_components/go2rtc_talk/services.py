"""services: the claim and release actions the cards call. Each targets a speaker's Talking entity
and runs that entity's async_claim / async_release (binary_sensor.py). Any signed-in user may call
them, so wall panels with non-admin logins can talk."""

from __future__ import annotations

import voluptuous as vol
from homeassistant.components.binary_sensor import DOMAIN as BINARY_SENSOR_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import service

from .const import ATTR_CLIENT_ID, ATTR_FROM, ATTR_KIND, DOMAIN, KIND_VOICE, KINDS, SERVICE_CLAIM, SERVICE_RELEASE

CLAIM_SCHEMA = {
    vol.Required(ATTR_CLIENT_ID): cv.string,
    vol.Required(ATTR_FROM): cv.string,
    vol.Optional(ATTR_KIND, default=KIND_VOICE): vol.In(KINDS),
}
RELEASE_SCHEMA = {vol.Required(ATTR_CLIENT_ID): cv.string}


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


async def _claim(entity, call) -> None:
    await entity.async_claim(call.data[ATTR_CLIENT_ID], call.data[ATTR_FROM], call.data[ATTR_KIND])


async def _release(entity, call) -> None:
    await entity.async_release(call.data[ATTR_CLIENT_ID])
