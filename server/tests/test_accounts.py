import io
import os
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import timedelta
from threading import Barrier

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from accounts import backup, password_link, restore, service
from accounts.db import Base, Invite, Login, PasswordLink, User, engine, make_engine, now
from accounts.security import Limiter
from accounts.web import COOKIE, SHOWN
from tests.conftest import ADMIN, GOOD, SITE


def sign_up(browser, name, **more):
    return browser.post("/api/sign-up", json={"name": name, "password": GOOD, **more})


def token_of(answer):
    assert answer.status_code == 201
    return answer.json()["url"].partition("=")[2]


def account(browser):
    return browser.get("/api/session").json()["account"]


def admin_view(admin):
    return admin.get("/api/admin").json()


# --- Places ---


def test_the_sign_up_is_closed_until_the_administrator_opens_it(browser):
    someone = browser()
    session = someone.get("/api/session").json()
    assert session == {"discord": True, "places": False, "feedback": False, "account": None}
    answer = sign_up(someone, "Archer")
    assert (answer.status_code, answer.json()) == (409, {"code": "full"})


def test_the_last_places_go_to_as_many_pilots_when_all_come_at_once(browser, admin):
    admin.put("/api/admin/places", json={"places": 3})
    crowd = 9
    together = Barrier(crowd)

    def come(n):
        someone = browser()
        together.wait()
        return sign_up(someone, f"Pilote {n}")

    with ThreadPoolExecutor(crowd) as pool:
        answers = list(pool.map(come, range(crowd)))
    assert sorted(x.status_code for x in answers) == [201] * 3 + [409] * 6
    assert {x.json()["code"] for x in answers if x.status_code == 409} == {"full"}
    assert admin_view(admin)["taken"] == 3


def test_a_deleted_account_gives_its_place_back(browser, admin, pilot):
    assert sign_up(browser(), "Second").status_code == 201
    assert sign_up(browser(), "Third").json() == {"code": "full"}
    assert pilot.delete("/api/account").status_code == 204
    assert sign_up(browser(), "Third").status_code == 201


def test_fewer_places_than_accounts_deletes_nobody(browser, admin, pilot):
    admin.put("/api/admin/places", json={"places": 0})
    assert account(pilot)["name"] == "Archer"
    assert admin_view(admin)["taken"] == 1
    assert not browser().get("/api/session").json()["places"]


# --- Links ---


def test_a_link_opens_accounts_outside_the_places(browser, admin):
    token = token_of(admin.post("/api/admin/invites", json={"label": "Salon", "days": 7, "uses": 2}))
    assert sign_up(browser(), "Un pilote", invite=token).status_code == 201
    assert sign_up(browser(), "Deux", invite=token).status_code == 201
    assert sign_up(browser(), "Trois", invite=token).json() == {"code": "bad-link"}
    view = admin_view(admin)
    assert view["taken"] == 0
    assert [(x["label"], x["uses"], x["maxUses"]) for x in view["invites"]] == [("Salon", 2, 2)]


def test_the_last_use_of_a_link_serves_once_when_all_come_at_once(browser, admin):
    token = token_of(admin.post("/api/admin/invites", json={"days": 7, "uses": 1}))
    together = Barrier(6)

    def come(n):
        someone = browser()
        together.wait()
        return sign_up(someone, f"Pilote {n}", invite=token).status_code

    with ThreadPoolExecutor(6) as pool:
        assert sorted(pool.map(come, range(6))) == [201] + [409] * 5


def test_a_name_already_taken_does_not_use_the_link(browser, admin, pilot):
    token = token_of(admin.post("/api/admin/invites", json={"days": 7, "uses": 1}))
    assert sign_up(browser(), "ARCHER", invite=token).json() == {"code": "name-taken"}
    assert sign_up(browser(), "Autre", invite=token).status_code == 201


def test_a_link_cancelled_expired_or_invented_opens_nothing(browser, admin):
    # Places are free: a bad link must not silently become a public sign-up.
    admin.put("/api/admin/places", json={"places": 5})
    cancelled = token_of(admin.post("/api/admin/invites", json={"days": 7, "uses": 5}))
    admin.delete(f"/api/admin/invites/{admin_view(admin)['invites'][0]['id']}")
    expired = token_of(admin.post("/api/admin/invites", json={"days": 7, "uses": 5}))
    with Session(engine()) as db:
        db.execute(update(Invite).values(expires_at=now() - timedelta(seconds=1)))
        db.commit()
    for token in (cancelled, expired, "invented"):
        assert sign_up(browser(), "Pilote", invite=token).json() == {"code": "bad-link"}


def test_the_database_holds_no_readable_token_nor_password(browser, admin, pilot):
    invite = token_of(admin.post("/api/admin/invites", json={"days": 7, "uses": 1}))
    reset = token_of(admin.post(f"/api/admin/users/{admin_view(admin)['users'][0]['id']}/password"))
    with Session(engine()) as db:
        everything = str(
            [
                list(db.execute(text(f"SELECT * FROM {table}")))  # noqa: S608
                for table in Base.metadata.tables
            ]
        )
    for secret in (invite, reset, pilot.cookies[COOKIE], GOOD, ADMIN["password"]):
        assert secret not in everything
    assert "$argon2id$" in everything


# --- Login ---


def test_a_pilot_logs_in_and_out(browser, pilot):
    other = browser()
    answer = other.post("/api/login", json={"name": " archer ", "password": GOOD})
    assert answer.json()["name"] == "Archer"
    cookie = answer.headers["set-cookie"]
    for part in ("HttpOnly", "Secure", "SameSite=lax", "Path=/", "__Host-"):
        assert part in cookie
    assert "Domain" not in cookie
    token = other.cookies[COOKIE]
    assert other.post("/api/logout").status_code == 204
    assert account(other) is None
    # The cookie is worth nothing any more, even copied.
    thief = browser()
    thief.cookies.set(COOKIE, token)
    assert account(thief) is None
    assert account(pilot)["name"] == "Archer"


def test_a_wrong_password_and_an_unknown_name_get_the_same_answer(browser, pilot):
    wrong = browser().post("/api/login", json={"name": "Archer", "password": "x"})
    unknown = browser().post("/api/login", json={"name": "Nobody", "password": "x"})
    assert (
        (wrong.status_code, wrong.json())
        == (unknown.status_code, unknown.json())
        == (401, {"code": "bad-login"})
    )


def test_the_attempts_to_log_in_are_limited(browser, pilot):
    codes = [
        browser().post("/api/login", json={"name": "Archer", "password": f"wrong {n}"}).status_code
        for n in range(6)
    ]
    assert codes == [401] * 5 + [429]
    right = browser().post("/api/login", json={"name": "Archer", "password": GOOD})
    assert right.status_code == 429
    assert 0 < int(right.headers["retry-after"]) <= 901


def test_the_attempts_to_sign_up_are_limited(browser):
    codes = [sign_up(browser(), "Archer").status_code for _ in range(11)]
    assert codes == [409] * 10 + [429]


def test_a_login_ends_after_its_time_and_lasts_longer_when_it_is_used(browser, pilot):
    def left(**time):
        with Session(engine()) as db:
            db.execute(update(Login).values(expires_at=now() + timedelta(**time)))
            db.commit()

    left(days=service.RENEW_BELOW_DAYS + 1)
    assert "set-cookie" not in pilot.get("/api/session").headers
    left(days=1)
    assert COOKIE in pilot.get("/api/session").headers["set-cookie"]
    with Session(engine()) as db:
        assert max(db.scalars(select(Login.expires_at))) > now() + timedelta(days=service.LOGIN_DAYS - 1)
    left(seconds=-1)
    assert account(pilot) is None


@pytest.mark.parametrize("name", ["ab", "x" * 33, "a/b", "<b>", "-abc", "abc\u202edef", "   "])
def test_a_strange_name_is_refused(browser, name):
    assert sign_up(browser(), name).json() == {"code": "invalid"}


def test_a_refused_password_is_not_repeated(browser):
    answer = browser().post("/api/sign-up", json={"name": "Archer", "password": "court"})
    assert (answer.status_code, answer.text) == (422, '{"code":"invalid"}')


# --- Requests from elsewhere ---


@pytest.mark.parametrize("origin", ["https://evil.example", "null", "http://academy.example.org", None])
def test_another_site_cannot_act_with_the_cookie_of_the_pilot(pilot, origin):
    del pilot.headers["origin"]
    headers = {"Origin": origin} if origin else {}
    for method, path in [
        ("DELETE", "/api/account"),
        ("POST", "/api/logout"),
        ("PUT", "/api/account/settings"),
        ("POST", "/api/login"),
        ("POST", "/api/sign-up"),
    ]:
        answer = pilot.request(method, path, headers=headers)
        assert (answer.status_code, answer.json()) == (403, {"code": "forbidden"})
    assert account(pilot)["name"] == "Archer"


def test_no_other_site_may_read_the_answers(pilot):
    answer = pilot.get("/api/session", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in answer.headers
    assert answer.headers["cache-control"] == "no-store"


def test_a_large_body_is_refused(pilot):
    assert pilot.put("/api/account/settings", json={"x": "y" * 20_000}).status_code == 413
    assert pilot.put("/api/account/settings", json={"x": "y" * 9_000}).status_code == 413
    assert pilot.put("/api/account/settings", content=iter([b"{}"])).status_code == 413


# --- Settings ---


def test_the_settings_follow_the_pilot(browser, pilot):
    assert account(pilot)["settings"] is None
    mine = {"version": 1, "callsign": {"name": "Ninja"}, "keys": {"talk": "é"}}
    assert pilot.put("/api/account/settings", json=mine).status_code == 204
    other = browser()
    assert other.post("/api/login", json={"name": "Archer", "password": GOOD}).json()["settings"] == mine
    assert browser().put("/api/account/settings", json=mine).status_code == 401


# --- Deletion ---


def test_a_pilot_deletes_the_account_and_nothing_stays(browser, admin, pilot):
    other = browser()
    other.post("/api/login", json={"name": "Archer", "password": GOOD})
    admin.post(f"/api/admin/users/{admin_view(admin)['users'][0]['id']}/password")
    assert pilot.delete("/api/account").status_code == 204
    assert account(pilot) is None
    assert account(other) is None
    with Session(engine()) as db:
        assert db.scalars(select(User.name)).all() == [ADMIN["name"]]
        assert len(db.scalars(select(Login)).all()) == 1
        assert not db.scalars(select(PasswordLink)).all()
    assert other.post("/api/login", json={"name": "Archer", "password": GOOD}).status_code == 401


def test_a_tab_that_shows_another_account_changes_nothing(browser, admin, pilot):
    """Archer is on screen in one tab. Another tab of the same browser has logged in as Ninja."""
    assert sign_up(browser(), "Ninja").status_code == 201
    archer = pilot.headers[SHOWN]
    pilot.post("/api/login", json={"name": "Ninja", "password": GOOD})
    for shown in ({SHOWN: archer}, {SHOWN: ""}):
        for method, path in [("DELETE", "/api/account"), ("PUT", "/api/account/settings")]:
            answer = pilot.request(method, path, json={"version": 1}, headers=shown)
            assert (answer.status_code, answer.json()) == (409, {"code": "other-account"})
    assert account(pilot)["name"] == "Ninja"
    assert account(pilot)["settings"] is None
    assert {x["name"] for x in admin_view(admin)["users"]} == {"Chef", "Archer", "Ninja"}
    assert pilot.delete("/api/account").status_code == 204
    assert {x["name"] for x in admin_view(admin)["users"]} == {"Chef", "Archer"}


def test_a_copy_made_after_a_deletion_no_longer_holds_the_account(admin, pilot):
    pilot.put("/api/account/settings", json={"mark": "to-forget " * 100})
    assert b"to-forget" in backup.copy()
    pilot.put("/api/account/settings", json={"mark": "short"})
    assert b"to-forget" not in backup.copy()
    assert b"Archer" in backup.copy()
    pilot.delete("/api/account")
    left = backup.copy()
    assert b"Archer" not in left and b"archer" not in left and b"short" not in left


# --- Restoration ---


def test_a_copy_is_put_back_and_the_old_database_is_kept(browser, admin, pilot):
    copy = backup.copy()
    pilot.delete("/api/account")
    restore.check(io.BytesIO(copy))
    assert account(pilot) is None
    engine().dispose()
    old = restore.swap()
    assert pilot.post("/api/login", json={"name": "Archer", "password": GOOD}).status_code == 200
    kept = make_engine(str(old))
    with kept.connect() as db:
        assert db.scalars(select(User.name)).all() == ["Chef"]
    kept.dispose()
    restore.forget_replaced()
    assert old.exists()
    os.utime(old, (0, 0))
    restore.forget_replaced()
    assert not old.exists()


@pytest.mark.parametrize("damage", ["cut", "text", "empty", "other", "changed"])
def test_a_copy_that_is_not_whole_changes_nothing(pilot, tmp_path, damage):
    copy = backup.copy()
    if damage == "other":
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("CREATE TABLE x (y)")
            copy = db.serialize()
    half = len(copy) // 2
    copy = {"cut": copy[:half], "text": b"hello " * 900, "empty": b"", "other": copy}.get(
        damage, copy[:4096] + b"\xff" * 8192 + copy[12288:]
    )
    before = set(tmp_path.iterdir())
    with pytest.raises(SystemExit, match="Nothing has changed"):
        restore.check(io.BytesIO(copy))
    assert set(tmp_path.iterdir()) == before
    with pytest.raises(SystemExit):
        restore.swap()
    assert account(pilot)["name"] == "Archer"


# --- Administrator ---


def test_only_the_administrator_reaches_the_administration(browser, pilot):
    for method, path in [
        ("GET", "/api/admin"),
        ("PUT", "/api/admin/places"),
        ("POST", "/api/admin/invites"),
        ("DELETE", "/api/admin/invites/1"),
        ("DELETE", "/api/admin/users/1"),
        ("POST", "/api/admin/users/1/password"),
    ]:
        assert pilot.request(method, path, json={}).status_code == 403, path
        assert browser().request(method, path, json={}).status_code == 401, path


def test_the_administrator_deletes_a_pilot_but_not_the_administrator(admin, pilot):
    ids = {x["name"]: x["id"] for x in admin_view(admin)["users"]}
    assert admin.delete(f"/api/admin/users/{ids['Archer']}").status_code == 204
    assert account(pilot) is None
    assert admin.delete(f"/api/admin/users/{ids['Chef']}").json() == {"code": "admin-stays"}
    assert admin.delete("/api/account").json() == {"code": "admin-stays"}


def test_a_link_changes_the_password_once_and_logs_out_the_devices(browser, admin, pilot):
    path = f"/api/admin/users/{admin_view(admin)['users'][0]['id']}/password"
    old, token = token_of(admin.post(path)), token_of(admin.post(path))
    new = "un autre mot de passe"
    # A new link replaces the one before.
    assert browser().post("/api/password", json={"token": old, "password": new}).json() == {
        "code": "bad-link"
    }
    other = browser()
    assert other.post("/api/password", json={"token": token, "password": new}).json()["name"] == "Archer"
    assert account(other)["name"] == "Archer"
    assert account(pilot) is None
    assert browser().post("/api/password", json={"token": token, "password": new}).json() == {
        "code": "bad-link"
    }
    assert browser().post("/api/login", json={"name": "Archer", "password": GOOD}).status_code == 401
    assert browser().post("/api/login", json={"name": "Archer", "password": new}).status_code == 200


def test_the_owner_of_the_server_makes_a_link_for_a_lost_password(browser, admin, capsys):
    password_link.main("chef")
    token = capsys.readouterr().out.strip().partition("/#mot-de-passe=")[2]
    new = "un autre mot de passe"
    assert browser().post("/api/password", json={"token": token, "password": new}).json()["admin"]
    with pytest.raises(SystemExit):
        password_link.main("nobody")


def test_the_copy_of_the_database_holds_the_last_change(pilot, tmp_path):
    (tmp_path / "copy.db").write_bytes(backup.copy())
    with make_engine(str(tmp_path / "copy.db")).connect() as db:
        assert db.scalars(select(User.name)).all() == ["Chef", "Archer"]


def test_the_addresses_are_forgotten_when_they_no_longer_count():
    limiter = Limiter(1, 0.05)
    assert limiter.wait("1.2.3.4") == 0
    limiter.purge()
    assert limiter.wait("1.2.3.4") == 1
    time.sleep(0.06)
    limiter.purge()
    assert not limiter._hits


def test_the_links_lead_to_the_app(admin):
    assert (
        admin.post("/api/admin/invites", json={"days": 1, "uses": 1})
        .json()["url"]
        .startswith(f"{SITE}/#invitation=")
    )
    for wrong in ({"days": 0, "uses": 1}, {"days": 1, "uses": 0}, {"days": 400, "uses": 1}):
        assert admin.post("/api/admin/invites", json=wrong).status_code == 422
