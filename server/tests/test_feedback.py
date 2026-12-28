import asyncio
import json
import logging
import time
from email import message_from_bytes

import httpx
import pytest
from pydantic import ValidationError

from accounts import feedback
from accounts.config import Config
from accounts.flight import MOST_ENTRIES
from accounts.main import app
from accounts.security import feedback_in_all
from accounts.web import LARGEST_FEEDBACK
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
        answer = self.answer(request) if callable(self.answer) else self.answer
        if isinstance(answer, Exception):
            raise answer
        return answer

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
    monkeypatch.setattr(feedback, "channel", feedback.Channel())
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


FLIGHT = {
    "format": 1,
    "id": "2026-12-26-14h03m22-live-k3f9",
    "version": "1a2b3c4",
    "date": "2026-12-26T13:03:22.000Z",
    "mode": "live",
    "exam": False,
    "exercise": "tour-kobuleti",
    "flight": {
        "start": "parking",
        "others": [],
        "wind": {"fromDeg": 70, "kt": 8.5},
        "qnhHpa": 1025,
        "slips": {"visitor": {"when": "landing", "aircraft": "m2000c"}},
    },
    "draw": {
        "number": 4321,
        "scenario": {
            "format": "veaf-academy-scenario",
            "version": 1,
            "flight": "circuit",
            "others": {"among": ["none", "some"]},
        },
    },
    "settings": {"voices": True},
    "entries": [
        {"do": "fly", "t": 0, "at": 0.1, "n": 96},
        {"do": "speed", "t": 9.6, "at": 10, "rate": 20},
        {"do": "speed", "t": 9.6, "at": 11, "rate": 10, "kept": True},
        {"do": "say", "t": 9.6, "at": 12, "line": 0, "message": {"text": "Test. @everyone", "intent": None}},
    ],
    "last": {"t": 9.6, "phase": "flying"},
}


def attached(request):
    """The two parts of the message: what is on screen, and the file."""
    kind = request.headers["content-type"]
    whole = message_from_bytes(b"Content-Type: " + kind.encode() + b"\r\n\r\n" + request.content)
    parts = {x.get_param("name", header="content-disposition"): x for x in whole.get_payload()}
    assert set(parts) == {"payload_json", "files[0]"}
    file = parts["files[0]"]
    return (
        json.loads(parts["payload_json"].get_payload(decode=True)),
        file.get_filename(),
        json.loads(file.get_payload(decode=True)),
    )


def test_a_flight_goes_as_a_file(fake, browser):
    assert browser().post("/api/feedback", json=REMARK | {"flight": FLIGHT}).status_code == 204
    said, name, flight = attached(fake.asked[0])
    assert said["allowed_mentions"] == {"parse": []}
    assert name == "vol-2026-12-26-14h03m22-live-k3f9.json"
    # « null » means something there: the pilot announced nothing.
    assert flight == FLIGHT


def test_a_flight_of_before_the_qnh_goes_too(fake, browser):
    before = FLIGHT | {
        "flight": {"start": "arrival", "others": [], "slips": {"visitor": {"when": "landing"}}}
    }
    assert browser().post("/api/feedback", json=REMARK | {"flight": before}).status_code == 204


def test_a_flight_of_before_the_scenarios_goes_too(fake, browser):
    before = {name: value for name, value in FLIGHT.items() if name != "draw"}
    assert browser().post("/api/feedback", json=REMARK | {"flight": before}).status_code == 204


def test_a_long_flight_goes_too(fake, browser):
    entries = [{"do": "pause", "t": i, "at": i, "on": True} for i in range(4000)]
    assert (
        browser().post("/api/feedback", json=REMARK | {"flight": FLIGHT | {"entries": entries}}).status_code
        == 204
    )
    assert len(attached(fake.asked[0])[2]["entries"]) == 4000


def test_the_longest_flight_fits_in_a_file_of_discord(fake, browser):
    """20 MiB for one file: https://docs.discord.com/developers/reference#uploading-files"""
    # Short values: the spaces that are added make the file grow the most.
    entries = [{"do": "fly", "a": [1] * 20} for _ in range(MOST_ENTRIES)]
    body = REMARK | {"flight": FLIGHT | {"entries": entries}}
    content = json.dumps(body, separators=(",", ":")).encode()
    room = LARGEST_FEEDBACK - len(content)
    assert room > 0
    entries[0]["b"] = ["x" * 900] * (room // 903 - 1)
    content = json.dumps(body, separators=(",", ":")).encode()
    assert LARGEST_FEEDBACK - 2000 < len(content) <= LARGEST_FEEDBACK
    answer = browser().post("/api/feedback", content=content, headers={"Content-Type": "application/json"})
    assert answer.status_code == 204
    # The file and the message, together.
    assert len(fake.asked[0].content) < 20 * 1024 * 1024 / 10


@pytest.mark.parametrize(
    "wrong",
    [
        {"browser": "Firefox"},
        {"id": "../x"},
        {"version": "<b>"},
        {"mode": "other"},
        {"entries": [{"do": "dance"}]},
        {"entries": [{"do": "fly", "n": 1}] * 5001},
        {"entries": [{"do": "error", "error": "x" * 1001}]},
        {"settings": {"a key with spaces": 1}},
        {"flight": {"qnhHpa": 1004}},
        {"flight": {"qnhHpa": 1026}},
        {"flight": {"qnhHpa": 1013.5}},
        {"flight": {"qnhHpa": True}},
        {"flight": {"qnhHpa": None}},
        {"flight": {"slips": {"visitor": {"aircraft": "../x"}}}},
        {"flight": {"slips": {"visitor": {"aircraft": 1}}}},
        {"last": {"a": [[[[[[[[[1]]]]]]]]]}},
    ],
)
def test_what_is_not_the_journal_of_a_flight_is_refused(fake, browser, wrong):
    answer = browser().post("/api/feedback", json=REMARK | {"flight": FLIGHT | wrong})
    assert (answer.status_code, answer.json()) == (422, {"code": "invalid"})
    assert not fake.asked


def test_a_flight_has_no_invisible_signs(fake, browser):
    flight = FLIGHT | {"entries": [{"do": "error", "error": "a\x1b[31m\u202eb\ud800"}]}
    body = json.dumps(REMARK | {"flight": flight})
    answer = browser().post("/api/feedback", content=body, headers={"Content-Type": "application/json"})
    assert answer.status_code == 204
    assert attached(fake.asked[0])[2]["entries"][0]["error"] == "a[31mb"


def test_only_a_remark_may_be_that_long(fake, browser):
    long = "x" * 20_000
    someone = browser()
    assert someone.post("/api/login", json={"name": long, "password": long}).status_code == 413
    assert someone.post("/api/feedback", json=REMARK | {"flight": long}).status_code == 422
    assert someone.post("/api/feedback", json=REMARK | {"flight": long * 20}).status_code == 413


def refused(code, status=400, **more):
    return httpx.Response(status, json={"message": f"No, {SECRET}", "code": code, **more})


def said_in(request):
    """The message, with a file or without."""
    if request.headers["content-type"].startswith("multipart"):
        return attached(request)[0]
    return json.loads(request.content)


def as_a_forum(request):
    return httpx.Response(200, json={}) if "thread_name" in said_in(request) else refused(220001)


def as_a_channel(request):
    return refused(220003) if "thread_name" in said_in(request) else httpx.Response(200, json={})


def test_a_usual_channel_never_gets_a_thread(fake, browser):
    fake.answer = as_a_channel
    assert browser().post("/api/feedback", json=REMARK).status_code == 204
    assert ["thread_name" in said_in(x) for x in fake.asked] == [False]


@pytest.mark.parametrize("more", [{}, {"flight": FLIGHT}])
def test_a_forum_gets_a_thread_for_each_remark(fake, browser, caplog, more):
    fake.answer = as_a_forum
    someone = browser()
    assert someone.post("/api/feedback", json=REMARK | more).status_code == 204
    first, second = fake.asked
    assert said_in(second) == said_in(first) | {"thread_name": "Idée : Un vent plus fort ?"}
    if more:
        assert attached(second)[1:] == attached(first)[1:]
    assert "Feedback" not in caplog.text
    # It is known from then on. And a remark counts once, whatever it took.
    answers = [someone.post("/api/feedback", json=REMARK | more).status_code for _ in range(5)]
    assert answers == [204] * 4 + [429]
    assert len(fake.asked) == 6


def test_a_forum_that_becomes_a_usual_channel(fake, browser):
    feedback.channel.is_forum = True
    fake.answer = as_a_channel
    someone = browser()
    for _ in range(2):
        assert someone.post("/api/feedback", json=REMARK).status_code == 204
    assert ["thread_name" in said_in(x) for x in fake.asked] == [True, False, False]


def test_it_is_tried_twice_at_most(fake, browser, caplog):
    fake.answer = refused(220001)
    assert browser().post("/api/feedback", json=REMARK).status_code == 502
    assert len(fake.asked) == 2
    assert "Feedback not sent: answer 400, code 220001" in caplog.text


def test_it_is_not_tried_again_once_the_app_has_stopped_waiting(fake, browser, monkeypatch):
    now = iter([0, feedback.IN_ALL_S])
    monkeypatch.setattr(feedback, "time", type("Clock", (), {"monotonic": staticmethod(lambda: next(now))}))
    fake.answer = as_a_forum
    assert browser().post("/api/feedback", json=REMARK).status_code == 502
    assert len(fake.asked) == 1


def test_a_forum_that_requires_a_tag_is_explained(fake, browser, caplog):
    fake.answer = lambda x: refused(40067) if "thread_name" in said_in(x) else refused(220001)
    assert browser().post("/api/feedback", json=REMARK).status_code == 502
    assert "answer 400, code 40067 (the forum requires a tag" in caplog.text
    assert SECRET not in caplog.text


@pytest.mark.parametrize(
    ("answer", "said"),
    [
        (httpx.Response(400, text=f"<html>{SECRET}</html>"), "answer 400"),
        (httpx.Response(400, content=b"\xff\xfe"), "answer 400"),
        (httpx.Response(400, json=[SECRET]), "answer 400"),
        (refused(SECRET), "answer 400"),
        (refused(True), "answer 400"),
        (refused(-1), "answer 400"),
        (refused(10**30), "answer 400"),
        (
            refused(10015, 404),
            "answer 404, code 10015 (this webhook does not exist any more: create another one)",
        ),
        (refused(50027, 401), "answer 401, code 50027 (the address of the webhook is wrong: copy it again)"),
        (refused(50035), "answer 400, code 50035"),
        (refused(50035, errors=[SECRET]), "answer 400, code 50035"),
        (
            refused(
                50035, errors={SECRET: {}, "embeds": {"0": {"title": {"_errors": [{"message": SECRET}]}}}}
            ),
            "answer 400, code 50035, fields: embeds, title",
        ),
    ],
)
def test_the_log_says_why_with_nothing_of_the_answer(fake, browser, caplog, answer, said):
    fake.answer = answer
    assert browser().post("/api/feedback", json=REMARK).status_code == 502
    assert [x.getMessage() for x in caplog.records if "Feedback" in x.getMessage()] == [
        f"Feedback not sent: {said}"
    ]
    assert SECRET not in caplog.text
    assert REMARK["text"] not in caplog.text


@pytest.mark.parametrize(
    ("text", "name"),
    [
        ("La tour\n\nse tait.", "Problème : La tour se tait."),
        ("# **Gras** et <@1> `code`", "Problème : Gras et @1 code"),
        ("***", "Problème"),
        ("x" * 89, "Problème : " + "x" * 89),
        ("x" * 90, "Problème : " + "x" * 88 + "…"),
        ("👩" * 60, "Problème : " + "👩" * 44 + "…"),
    ],
)
def test_the_name_of_a_thread(text, name):
    assert feedback.thread_name("problem", text) == name
    assert len(name.encode("utf-16-le")) // 2 <= feedback.LONGEST_THREAD
