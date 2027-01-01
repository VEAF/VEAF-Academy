import io
import json
import sqlite3
from collections.abc import Callable
from contextlib import closing

from alembic import command
from alembic.config import Config as AlembicConfig
from conftest import GOOD, ROOT, forget
from fastapi.testclient import TestClient

from accounts import backup, restore
from accounts.api import LARGEST_PROGRESS
from accounts.web import SHOWN

PROGRESS = {"version": 1, "resetAt": 0, "lessons": {"depart": {"lead": {"seen": 1}}}}
PATH = "/api/account/progress"


def pilot(browser: Callable[[], TestClient], admin: TestClient, name: str = "Archer") -> TestClient:
    assert admin.put("/api/admin/places", json={"places": 9}).status_code == 204
    it = browser()
    assert it.post("/api/sign-up", json={"name": name, "password": GOOD}).status_code == 201
    return it


def save(it: TestClient, revision: int, progress: object = PROGRESS):
    return it.put(PATH, json={"revision": revision, "progress": progress})


def test_keeps_the_progress_of_each_pilot(browser, admin) -> None:
    one = pilot(browser, admin)
    assert one.get(PATH).json() == {"revision": 0, "progress": None}
    assert save(one, 0).json() == {"revision": 1}
    assert one.get(PATH).json() == {"revision": 1, "progress": PROGRESS}
    two = pilot(browser, admin, "Ninja")
    assert two.get(PATH).json() == {"revision": 0, "progress": None}
    assert "progress" not in one.get("/api/session").json()["account"]


def test_refuses_to_write_over_a_save_it_has_not_seen(browser, admin) -> None:
    one = pilot(browser, admin)
    assert save(one, 0).status_code == 200
    answer = save(one, 0, {"other": True})
    assert (answer.status_code, answer.json()) == (409, {"code": "stale"})
    assert one.get(PATH).json()["progress"] == PROGRESS


def test_is_protected_like_the_settings(browser, admin) -> None:
    nobody = browser()
    assert nobody.get(PATH).status_code == 401
    assert save(nobody, 0).status_code == 401
    one = pilot(browser, admin)
    shown = one.headers[SHOWN]
    one.headers[SHOWN] = "999"
    assert one.get(PATH).json() == {"code": "other-account"}
    assert save(one, 0).json() == {"code": "other-account"}
    one.headers[SHOWN] = shown
    assert (
        one.put(
            PATH, json={"revision": 0, "progress": {}}, headers={"Origin": "https://evil.example"}
        ).status_code
        == 403
    )


def test_takes_no_more_than_the_limit(browser, admin) -> None:
    one = pilot(browser, admin)
    almost = {"x": "a" * (LARGEST_PROGRESS - 8)}
    assert save(one, 0, almost).status_code == 200
    assert save(one, 1, {"x": "a" * LARGEST_PROGRESS}).status_code == 413
    # Bytes, not characters.
    assert save(one, 1, {"x": "é" * (LARGEST_PROGRESS // 2)}).status_code == 413
    assert save(one, 1, "text").status_code == 422
    assert one.put("/api/account/settings", json={"x": "a" * 20_000}).status_code == 413


def test_goes_with_the_account(browser, admin) -> None:
    one = pilot(browser, admin)
    save(one, 0)
    assert one.delete("/api/account").status_code == 204
    assert b"depart" not in backup.copy()


def test_is_in_the_backup_and_comes_back(browser, admin) -> None:
    one = pilot(browser, admin)
    save(one, 0)
    copy = backup.copy()
    assert one.delete("/api/account").status_code == 204
    restore.check(io.BytesIO(copy))
    forget()
    restore.swap()
    again = browser()
    assert again.post("/api/login", json={"name": "Archer", "password": GOOD}).status_code == 200
    assert again.get(PATH).json() == {"revision": 1, "progress": PROGRESS}


def test_migrates_the_database_of_today(environment, tmp_path) -> None:
    """A base made by the first migration only, with accounts in it."""
    forget()
    alembic = AlembicConfig(ROOT / "alembic.ini")
    command.upgrade(alembic, "0001")
    database = tmp_path / "accounts.db"
    with closing(sqlite3.connect(database)) as db, db:
        db.execute(
            "INSERT INTO users"
            " (name, name_key, password_hash, origin, admin, settings, created_at, last_login_at)"
            " VALUES ('Archer', 'archer', 'hash', 'public', 0, ?, '2026-12-01', '2026-12-02')",
            (json.dumps({"voices": False}),),
        )
        db.execute("INSERT INTO logins VALUES ('token', 1, '2027-01-01')")
        before = db.execute("SELECT * FROM users").fetchall()
    forget()
    command.upgrade(alembic, "head")
    with closing(sqlite3.connect(database)) as db:
        after = db.execute("SELECT * FROM users").fetchall()
        assert [row[: len(before[0])] for row in after] == before
        assert [row[len(before[0]) :] for row in after] == [(None, 0, 0)]
        assert db.execute("SELECT count(*) FROM logins").fetchone()[0] == 1
        assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    forget()
    command.downgrade(alembic, "0001")
    with closing(sqlite3.connect(database)) as db:
        assert db.execute("SELECT * FROM users").fetchall() == before
        assert db.execute("SELECT count(*) FROM logins").fetchone()[0] == 1
    forget()
