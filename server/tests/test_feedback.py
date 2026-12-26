import asyncio
import json
import logging
import time

import httpx
import pytest
from pydantic import ValidationError

from accounts import feedback
from accounts.config import Config
from accounts.main import app
from accounts.security import feedback_in_all
from tests.conftest import SITE

SECRET = "a-token_Of-the-tests"
WEBHOOK = f"https://discord.com/api/webhooks/123456/{SECRET}"
REMARK = {"kind": "idea", "text": "Un vent plus fort ?"}


class FakeDiscord:
    def __init__(self):
        self.answer = httpx.Response(200, json={"id": "1"})
        self.asked = []

    def __call__(self, request):
        self.asked.append(request)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer

    @property
    def last(self):
        return json.loads(self.asked[-1].content)

    @property
    def embed(self):
        return self.last["embeds"][0]


@pytest.fixture
def fake(environment, monkeypatch):
    environment.setenv("ACADEMY_FEEDBACK_WEBHOOK", WEBHOOK)
    server = FakeDiscord()
    monkeypatch.setattr(feedback, "client", lambda: httpx.Client(transport=httpx.MockTransport(server)))
    return server


def test_a_remark_goes_to_the_channel_without_an_account(fake, browser):
    someone = browser()
    assert someone.get("/api/session").json()["feedback"] is True
    context = {"mode": "Temps réel", "step": "Vent arrière", "runway": "07", "time": "4:07"}
    body = {
        "kind": "problem",
        "text": "La tour ne répond pas.\nDeux fois.",
        "name": "Ninja",
        "context": context,
    }
    answer = someone.post("/api/feedback", json=body)
    assert (answer.status_code, answer.content) == (204, b"")
    assert str(fake.asked[0].url) == f"{WEBHOOK}?wait=true"
    assert fake.embed["title"] == "Problème"
    assert fake.embed["description"] == "La tour ne répond pas\\.\nDeux fois\\."
    assert [(x["name"], x["value"]) for x in fake.embed["fields"]] == [
        ("Pseudo", "Ninja"),
        ("Mode", "Temps réel"),
        ("Étape ou écran", "Vent arrière"),
        ("Piste", "07"),
        ("Heure du vol", "4\\:07"),
    ]


def test_nothing_else_is_sent(fake, pilot):
    """Not even for a pilot who has an account."""
    assert (
        pilot.post("/api/feedback", json={**REMARK, "context": {"browser": "x"}, "id": 3}).status_code == 204
    )
    assert set(fake.last) == {"embeds", "allowed_mentions"}
    assert fake.embed["fields"] == []
    assert "Archer" not in fake.asked[0].content.decode()


def test_nobody_is_called_and_nothing_is_formatted(fake, browser):
    text = "@everyone <@1> <#2> **gras** # titre [ici](https://example.org) www.example.org `x` ||y|| \\*z*"
    browser().post(
        "/api/feedback", json={**REMARK, "text": text, "name": "@here", "context": {"mode": "<@&3>"}}
    )
    assert fake.last["allowed_mentions"] == {"parse": []}
    assert "content" not in fake.last
    shown = [fake.embed["description"], *(x["value"] for x in fake.embed["fields"])]
    # Each sign that Discord reads is behind its own « \ ».
    for value in shown:
        rest = feedback._signs.sub("", value.replace("\\\\", ""))
        assert not set(rest) & set("*_~`|<>[]()@#:/.")
        assert value == feedback.plain(value.replace("\\\\", "\0").replace("\\", "").replace("\0", "\\"))
    assert "https\\:\\/\\/example\\.org" in shown[0]


def test_what_nobody_sees_goes_away(fake, browser):
    text = "  a\u202eb\u200bc\x00d\r\n\n\n \n\ne 👩\u200d✈️ "
    browser().post("/api/feedback", json={**REMARK, "text": text, "name": "Nin\nja"})
    assert fake.embed["description"] == "abcd\n\ne 👩\u200d✈️"
    assert fake.embed["fields"][0]["value"] == "Nin ja"


def test_the_longest_remark_fits_in_a_message_of_discord(fake, browser):
    longest = {
        "kind": "problem",
        "text": "*" * feedback.LONGEST_TEXT,
        "name": "_" * feedback.LONGEST_NAME,
        "context": dict.fromkeys(feedback.DETAILS, "#" * feedback.LONGEST_DETAIL),
    }
    assert browser().post("/api/feedback", json=longest).status_code == 204
    embed = fake.embed
    assert len(embed["description"]) <= 4096
    assert len(embed["fields"]) == 9
    total = len(embed["title"]) + len(embed["description"])
    assert total + sum(len(x["name"]) + len(x["value"]) for x in embed["fields"]) <= 6000


@pytest.mark.parametrize(
    "wrong",
    [
        {"text": ""},
        {"text": " \n\u200b\u200d "},
        {"text": "x" * (feedback.LONGEST_TEXT + 1)},
        {"name": "x" * (feedback.LONGEST_NAME + 1)},
        {"kind": "other"},
        {"context": {"mode": "x" * (feedback.LONGEST_DETAIL + 1)}},
    ],
)
def test_a_wrong_remark_is_refused(fake, browser, wrong):
    answer = browser().post("/api/feedback", json=REMARK | wrong)
    assert (answer.status_code, answer.json()) == (422, {"code": "invalid"})
    assert not fake.asked


def test_another_site_cannot_send(fake, browser):
    answer = browser().post("/api/feedback", json=REMARK, headers={"Origin": "https://elsewhere.example"})
    assert (answer.status_code, fake.asked) == (403, [])


def test_one_address_cannot_fill_the_channel(fake, browser):
    someone = browser()
    answers = [someone.post("/api/feedback", json=REMARK) for _ in range(6)]
    assert [x.status_code for x in answers] == [204] * 5 + [429]
    assert answers[-1].json() == {"code": "too-many"}
    assert int(answers[-1].headers["retry-after"]) > 3000
    assert len(fake.asked) == 5


def test_nor_can_many_addresses(fake, browser, monkeypatch):
    addresses = iter(range(1000))
    monkeypatch.setattr(feedback, "network_of", lambda _: str(next(addresses)))
    someone = browser()
    answers = [
        someone.post("/api/feedback", json=REMARK).status_code for _ in range(feedback_in_all.limit + 1)
    ]
    assert answers == [204] * feedback_in_all.limit + [429]


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(404, json={"message": "Unknown Webhook"}),
        httpx.Response(429, json={"retry_after": 1}),
        httpx.Response(302, headers={"location": "https://elsewhere.example"}),
        httpx.ConnectTimeout(f"no answer from {WEBHOOK}"),
        httpx.ReadError(WEBHOOK),
    ],
)
def test_a_failure_says_so_without_the_address_of_the_webhook(fake, browser, caplog, answer):
    caplog.set_level(logging.DEBUG)
    fake.answer = answer
    someone = browser()
    reply = someone.post("/api/feedback", json=REMARK)
    assert (reply.status_code, reply.json()) == (502, {"code": "not-sent"})
    assert len(fake.asked) == 1
    assert "Feedback not sent" in caplog.text
    assert SECRET not in caplog.text + reply.text + str(reply.headers) + someone.get("/api/session").text


def test_a_success_does_not_write_it_either(fake, browser, caplog):
    caplog.set_level(logging.DEBUG)
    assert browser().post("/api/feedback", json=REMARK).status_code == 204
    assert SECRET not in caplog.text
    assert REMARK["text"] not in caplog.text


@pytest.mark.parametrize("value", [None, ""])
def test_without_a_webhook_it_is_off(environment, browser, value):
    if value is not None:
        environment.setenv("ACADEMY_FEEDBACK_WEBHOOK", value)
    someone = browser()
    assert someone.get("/api/session").json()["feedback"] is False
    assert someone.post("/api/feedback", json=REMARK).status_code == 404


@pytest.mark.parametrize(
    "address",
    [
        f"http://discord.com/api/webhooks/1/{SECRET}",
        f"https://discord.com.example.org/api/webhooks/1/{SECRET}",
        f"https://discord.com@example.org/api/webhooks/1/{SECRET}",
        f"https://example.org/https://discord.com/api/webhooks/1/{SECRET}",
        f"https://discord.com/api/webhooks/1/{SECRET}/../../../users",
        f"https://discord.com/api/webhooks/1/{SECRET}?thread_id=2",
        f"https://discord.com/api/webhooks/1/{SECRET}\n",
        "https://discord.com/api/webhooks/",
        SECRET,
    ],
)
def test_only_a_webhook_of_discord_is_accepted(environment, address):
    environment.setenv("ACADEMY_FEEDBACK_WEBHOOK", address)
    with pytest.raises(ValidationError) as error:
        Config()
    assert SECRET not in str(error.value)
    environment.setenv("ACADEMY_FEEDBACK_WEBHOOK", WEBHOOK)
    assert SECRET not in repr(Config())


def test_a_slow_channel_does_not_hold_the_service(fake, browser, monkeypatch):
    def slow():
        time.sleep(0.5)
        raise httpx.ConnectTimeout("slow")

    monkeypatch.setattr(feedback, "client", slow)
    transport = httpx.ASGITransport(app)

    async def both():
        async with httpx.AsyncClient(transport=transport, base_url=SITE, headers={"Origin": SITE}) as someone:
            sent = [asyncio.create_task(someone.post("/api/feedback", json=REMARK)) for _ in range(5)]
            await asyncio.sleep(0.1)
            assert (await someone.get("/api/session")).status_code == 200
            assert not any(x.done() for x in sent)
            return [x.status_code for x in await asyncio.gather(*sent)]

    assert asyncio.run(both()) == [502] * 5
