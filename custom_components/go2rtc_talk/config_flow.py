"""config_flow: the set-up screens.

  Add integration  -> one go2rtc server: a name, how Home Assistant reaches go2rtc, how browsers
                      reach it (often a different address, e.g. through a reverse proxy).
  Reconfigure      -> change those addresses.
  Add speaker      -> a subentry: a name, the go2rtc stream with the speaker, and optionally the
                      camera it belongs to and the camera's speaker as a media player (lets
                      spoken text go through Home Assistant). Reconfigure a speaker to change them.
Each step checks go2rtc answers (and that the stream exists) before saving.
"""

from __future__ import annotations

from typing import Any

import aiohttp
import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    ConfigSubentryFlow,
    SubentryFlowResult,
)
from homeassistant.const import CONF_NAME
from homeassistant.core import callback
from homeassistant.helpers import selector
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import (
    CONF_BROWSER_URL,
    CONF_CAMERA,
    CONF_MEDIA_PLAYER,
    CONF_SERVER_URL,
    CONF_STREAM,
    DOMAIN,
    SUBENTRY_SPEAKER,
)

URL = selector.TextSelector(selector.TextSelectorConfig(type=selector.TextSelectorType.URL))


def _server_schema(defaults: dict[str, Any], with_name: bool) -> vol.Schema:
    fields: dict[Any, Any] = {}
    if with_name:
        fields[vol.Required(CONF_NAME, default=defaults.get(CONF_NAME, "go2rtc"))] = str
    fields[vol.Required(CONF_SERVER_URL, default=defaults.get(CONF_SERVER_URL, ""))] = URL
    fields[vol.Required(CONF_BROWSER_URL, default=defaults.get(CONF_BROWSER_URL, ""))] = URL
    return vol.Schema(fields)


async def _stream_names(hass, server_url: str) -> set[str] | None:
    """The streams go2rtc knows, or None if it can't be reached."""
    try:
        session = async_get_clientsession(hass)
        async with session.get(f"{server_url.rstrip('/')}/api/streams", timeout=aiohttp.ClientTimeout(total=5)) as resp:
            if resp.status != 200:
                return None
            return set((await resp.json(content_type=None) or {}).keys())
    except (TimeoutError, aiohttp.ClientError, ValueError):
        return None


class Go2rtcTalkConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    @classmethod
    @callback
    def async_get_supported_subentry_types(cls, config_entry: ConfigEntry) -> dict[str, type[ConfigSubentryFlow]]:
        return {SUBENTRY_SPEAKER: SpeakerSubentryFlow}

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            self._async_abort_entries_match({CONF_SERVER_URL: user_input[CONF_SERVER_URL]})
            if await _stream_names(self.hass, user_input[CONF_SERVER_URL]) is None:
                errors["base"] = "cannot_connect"
            else:
                data = {CONF_SERVER_URL: user_input[CONF_SERVER_URL], CONF_BROWSER_URL: user_input[CONF_BROWSER_URL]}
                return self.async_create_entry(title=user_input[CONF_NAME], data=data)
        return self.async_show_form(step_id="user", data_schema=_server_schema(user_input or {}, True), errors=errors)

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            if await _stream_names(self.hass, user_input[CONF_SERVER_URL]) is None:
                errors["base"] = "cannot_connect"
            else:
                return self.async_update_reload_and_abort(entry, data_updates=user_input)
        return self.async_show_form(
            step_id="reconfigure", data_schema=_server_schema(user_input or dict(entry.data), False), errors=errors
        )


class SpeakerSubentryFlow(ConfigSubentryFlow):
    """Add or change one speaker."""

    def _schema(self, defaults: dict[str, Any]) -> vol.Schema:
        camera = {"suggested_value": defaults.get(CONF_CAMERA)}
        media_player = {"suggested_value": defaults.get(CONF_MEDIA_PLAYER)}
        return vol.Schema(
            {
                vol.Required(CONF_NAME, default=defaults.get(CONF_NAME, "")): str,
                vol.Required(CONF_STREAM, default=defaults.get(CONF_STREAM, "")): str,
                vol.Optional(CONF_CAMERA, description=camera): selector.EntitySelector(
                    selector.EntitySelectorConfig(domain="camera")
                ),
                vol.Optional(CONF_MEDIA_PLAYER, description=media_player): selector.EntitySelector(
                    selector.EntitySelectorConfig(domain="media_player")
                ),
            }
        )

    async def _check(self, user_input: dict[str, Any]) -> dict[str, str]:
        names = await _stream_names(self.hass, self._get_entry().data[CONF_SERVER_URL])
        if names is None:
            return {"base": "cannot_connect"}
        if user_input[CONF_STREAM] not in names:
            return {CONF_STREAM: "stream_not_found"}
        return {}

    @staticmethod
    def _data(user_input: dict[str, Any]) -> dict[str, Any]:
        data = {CONF_STREAM: user_input[CONF_STREAM]}
        for optional in (CONF_CAMERA, CONF_MEDIA_PLAYER):
            if user_input.get(optional):
                data[optional] = user_input[optional]
        return data

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            errors = await self._check(user_input)
            if not errors:
                return self.async_create_entry(title=user_input[CONF_NAME], data=self._data(user_input))
        return self.async_show_form(step_id="user", data_schema=self._schema(user_input or {}), errors=errors)

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        subentry = self._get_reconfigure_subentry()
        errors: dict[str, str] = {}
        if user_input is not None:
            errors = await self._check(user_input)
            if not errors:
                return self.async_update_and_abort(
                    self._get_entry(), subentry, title=user_input[CONF_NAME], data=self._data(user_input)
                )
        defaults = user_input or {CONF_NAME: subentry.title, **subentry.data}
        return self.async_show_form(step_id="reconfigure", data_schema=self._schema(defaults), errors=errors)
