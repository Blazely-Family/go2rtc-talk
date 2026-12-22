"""Shared test fixtures. Every entity here is made up."""

import pytest


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Let Home Assistant load custom_components/go2rtc_talk."""
    yield
