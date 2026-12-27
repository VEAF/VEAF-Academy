"""Many requests at once: the service must answer all of them, and soon."""

import asyncio
import time

import httpx

from accounts import discord
from accounts.api import TRIP
from accounts.main import app
from tests.conftest import SITE


def visitor() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url=SITE)


def test_a_crowd_gets_its_answers(browser):
    async def crowd() -> list[int]:
        async with visitor() as someone:
            answers = await asyncio.gather(*(someone.get("/api/session") for _ in range(150)))
        return [x.status_code for x in answers]

    start = time.monotonic()
    assert asyncio.run(crowd()) == [200] * 150
    assert time.monotonic() - start < 8


def test_a_slow_discord_does_not_hold_the_others(browser, monkeypatch):
    def slow() -> httpx.Client:
        time.sleep(0.5)
        raise httpx.ConnectTimeout("slow")

    monkeypatch.setattr(discord, "client", slow)

    async def both() -> tuple[bool, list[str]]:
        async with visitor() as pilots, visitor() as someone:
            pilots.cookies.set(TRIP, "state.verifier")
            path = "/api/discord/callback?state=state&code=x"
            trips = [asyncio.create_task(pilots.get(path)) for _ in range(12)]
            await asyncio.sleep(0.1)
            assert (await someone.get("/api/session")).status_code == 200
            before = not any(x.done() for x in trips)
            return before, [x.headers["location"] for x in await asyncio.gather(*trips)]

    before, places = asyncio.run(both())
    assert before
    assert places == [f"{SITE}/#compte=echec"] * 12
