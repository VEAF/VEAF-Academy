import base64
import hashlib
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from accounts import discord
from accounts.db import User, engine
from tests.conftest import GOOD, SITE


class FakeDiscord:
    """Answers like Discord, and keeps what it was asked."""

    def __init__(self):
        self.user = {"id": "77", "username": "ninja_77", "global_name": "Ninja"}
        self.member = httpx.Response(200, json={"roles": ["9", "2002"]})
        self.token = httpx.Response(200, json={"access_token": "abc"})
        self.asked = []

    def __call__(self, request):
        self.asked.append(request)
        if request.url.path == "/api/oauth2/token":
            return self.token
        assert request.headers["authorization"] == "Bearer abc"
        if request.url.path == "/api/v10/users/@me/guilds/1000/member":
            return self.member
        assert request.url.path == "/api/v10/users/@me"
        return httpx.Response(200, json=self.user)


@pytest.fixture
def fake(monkeypatch):
    server = FakeDiscord()
    monkeypatch.setattr(discord, "client", lambda: httpx.Client(transport=httpx.MockTransport(server)))
    return server


def leave(someone):
    answer = someone.get("/api/discord/start")
    assert answer.status_code == 303
    return {k: v[0] for k, v in parse_qs(urlsplit(answer.headers["location"]).query).items()}


def come(someone, **query):
    """The whole trip. Gives how the app is told that it ended."""
    state = leave(someone)["state"]
    answer = someone.get("/api/discord/callback", params={"code": "xyz", "state": state, **query})
    assert answer.status_code == 303
    site, _, result = answer.headers["location"].partition("/#compte=")
    assert site == SITE
    return result


def account(someone):
    return someone.get("/api/session").json()["account"]


def origins():
    with Session(engine()) as db:
        return dict(db.execute(select(User.name, User.origin).where(~User.admin)).all())


NO_ROLE = httpx.Response(200, json={"roles": ["9"]})
NOT_MEMBER = httpx.Response(404, json={"code": 10004})


def test_a_member_has_a_place_even_when_the_public_ones_are_taken(browser, fake):
    someone = browser()
    assert come(someone) == "ok"
    assert account(someone) == {
        "id": 2,
        "name": "Ninja",
        "admin": False,
        "instructor": False,
        "discord": True,
        "settings": None,
    }
    assert origins() == {"Ninja": "veaf"}
    assert not someone.get("/api/session").json()["places"]


def test_the_trip_asks_for_the_least_and_proves_that_it_is_ours(browser, fake):
    someone = browser()
    asked = leave(someone)
    assert asked["scope"] == "identify guilds.members.read"
    assert asked["redirect_uri"] == f"{SITE}/api/discord/callback"
    assert (
        someone.get("/api/discord/callback", params={"code": "xyz", "state": asked["state"]}).status_code
        == 303
    )
    sent = parse_qs(fake.asked[0].content.decode())
    digest = hashlib.sha256(sent["code_verifier"][0].encode()).digest()
    assert asked["code_challenge"] == base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
    assert asked["code_challenge_method"] == "S256"
    assert sent["redirect_uri"] == [asked["redirect_uri"]]
    assert "client_secret" not in sent and fake.asked[0].headers["authorization"].startswith("Basic ")


@pytest.mark.parametrize("member", [NO_ROLE, NOT_MEMBER], ids=["no role", "not in the server"])
def test_without_the_role_the_public_places_count(browser, admin, fake, member):
    fake.member = member
    assert come(browser()) == "complet"
    assert origins() == {}
    admin.put("/api/admin/places", json={"places": 1})
    assert come(browser()) == "ok"
    assert origins() == {"Ninja": "public"}
    fake.user = {"id": "78", "username": "other", "global_name": None}
    assert come(browser()) == "complet"
    # The one who has an account still comes in.
    fake.user = {"id": "77", "username": "ninja_77", "global_name": "Ninja"}
    assert come(browser()) == "ok"
    assert len(origins()) == 1


def test_a_new_member_gives_the_public_place_back_and_keeps_the_account_after(browser, admin, fake):
    admin.put("/api/admin/places", json={"places": 1})
    good, fake.member = fake.member, NO_ROLE
    assert come(browser()) == "ok"
    fake.member = good
    assert come(browser()) == "ok"
    assert origins() == {"Ninja": "veaf"}
    assert admin.get("/api/admin").json()["taken"] == 0
    fake.member = NOT_MEMBER
    assert come(browser()) == "ok"
    assert origins() == {"Ninja": "veaf"}


def test_when_the_roles_cannot_be_read_nobody_is_taken_for_a_stranger(browser, admin, fake):
    admin.put("/api/admin/places", json={"places": 1})
    good, fake.member = fake.member, httpx.Response(500)
    assert come(browser()) == "echec"
    assert origins() == {}
    fake.member = good
    assert come(browser()) == "ok"
    fake.member = httpx.Response(429)
    assert come(browser()) == "ok"


def test_the_name_from_discord_is_tidied_and_never_takes_the_one_of_another(browser, pilot, fake):
    fake.user = {"id": "80", "username": "a", "global_name": "★ Archer ★"}
    assert come(browser()) == "ok"
    fake.user = {"id": "81", "username": "b", "global_name": "🙂"}
    assert come(browser()) == "ok"
    fake.user = {"id": "82", "username": "c", "global_name": "x" * 60}
    assert come(browser()) == "ok"
    assert set(origins()) == {"Archer", "Archer 2", "Pilote", "x" * 26}


def test_an_answer_for_another_browser_is_refused(browser, fake):
    victim, attacker = browser(), browser()
    stolen = leave(attacker)["state"]
    leave(victim)
    for someone in (victim, browser()):
        for state in (stolen, "", "é"):
            answer = someone.get("/api/discord/callback", params={"code": "xyz", "state": state})
            assert answer.headers["location"] == f"{SITE}/#compte=echec"
        assert account(someone) is None
    assert fake.asked == []


def test_a_state_serves_once(browser, fake):
    someone = browser()
    state = leave(someone)["state"]
    query = {"code": "xyz", "state": state}
    assert someone.get("/api/discord/callback", params=query).headers["location"].endswith("=ok")
    assert someone.get("/api/discord/callback", params=query).headers["location"].endswith("=echec")


def test_a_refusal_or_a_failure_comes_back_to_the_app(browser, fake):
    assert come(browser(), code="", error="access_denied") == "annule"
    assert come(browser(), code="", error="server_error") == "echec"
    for broken in (httpx.Response(400, json={}), httpx.Response(200, text="?"), httpx.Response(200, json=[])):
        fake.token = broken
        assert come(browser()) == "echec"


def test_a_discord_account_has_no_password_to_change(browser, admin, fake):
    come(browser())
    user = admin.get("/api/admin").json()["users"][0]
    assert not user["password"]
    assert admin.post(f"/api/admin/users/{user['id']}/password").json() == {"code": "no-password"}
    assert browser().post("/api/login", json={"name": "Ninja", "password": GOOD}).status_code == 401
