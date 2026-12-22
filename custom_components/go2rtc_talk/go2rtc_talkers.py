"""go2rtc_talkers: asks go2rtc how many connections are sending sound to a stream.

A talker is a connection carrying audio only (anyone watching has video too); the cards use the
same rule. Used by the watchdog to notice a screen that vanished mid-talk.
In:  aiohttp session, server_url, stream
Out: count_talkers(stream_info) -> int ; fetch_talkers(...) -> int | None (None = go2rtc not reachable)
"""

from __future__ import annotations

import asyncio
from typing import Any

import aiohttp

TIMEOUT_S = 3


def count_talkers(stream_info: dict[str, Any] | None) -> int:
    consumers = (stream_info or {}).get("consumers") or []
    talkers = 0
    for consumer in consumers:
        medias = [str(m).lower() for m in consumer.get("medias") or []]
        if medias and all(m.startswith("audio") for m in medias):
            talkers += 1
    return talkers


async def fetch_talkers(session: aiohttp.ClientSession, server_url: str, stream: str) -> int | None:
    url = f"{server_url.rstrip('/')}/api/streams"
    try:
        async with asyncio.timeout(TIMEOUT_S):
            async with session.get(url, params={"src": stream}) as response:
                if response.status != 200:
                    return None
                return count_talkers(await response.json(content_type=None))
    except (TimeoutError, aiohttp.ClientError, ValueError):
        return None
