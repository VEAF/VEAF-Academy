import io
import json
import sqlite3
from contextlib import closing

import pytest
from alembic import command
from alembic.config import Config as AlembicConfig
from conftest import GOOD, ROOT, forget

from accounts import backup, library, restore
from accounts.web import LARGEST_BODY

PATH = "/api/exercises"
SCENARIO = {
    "format": "veaf-academy-scenario",
    "version": 1,
    "title": "Arrivée à deux",
    "airfield": "kutaisi",
}


def user_id(admin, name: str) -> int:
    return next(x["id"] for x in admin.get("/api/admin").json()["users"] if x["name"] == name)


def set_right(admin, name: str, right: bool) -> None:
    url = f"/api/admin/users/{user_id(admin, name)}/instructor"
    assert admin.put(url, json={"instructor": right}).status_code == 204


def publish(it, **changes):
    return it.post(PATH, json={"scenario": SCENARIO | changes})


@pytest.fixture
def teacher(pilot, admin):
    set_right(admin, "Archer", True)
    return pilot


@pytest.fixture
def other(browser, admin):
    it = browser()
    assert it.post("/api/sign-up", json={"name": "Ninja", "password": GOOD}).status_code == 201
    return it


def test_everybody_reads_what_an_instructor_publishes(browser, teacher) -> None:
    first = publish(teacher).json()["id"]
    second = publish(teacher, title="Deux").json()["id"]
    found = browser().get(PATH).json()
    assert [x["id"] for x in found] == [second, first]
    assert found[1] == {
        "id": first,
        "author": "Archer",
        "mine": False,
        "scenario": SCENARIO,
        "version": 1,
        "exam": None,
    }
    assert all(x["mine"] for x in teacher.get(PATH).json())


def test_an_ordinary_account_publishes_nothing(browser, pilot, admin) -> None:
    assert publish(browser()).status_code == 401
    assert pilot.get("/api/session").json()["account"]["instructor"] is False
    assert publish(pilot).json() == {"code": "forbidden"}
    user = user_id(admin, "Archer")
    assert pilot.put(f"/api/admin/users/{user}/instructor", json={"instructor": True}).status_code == 403
    assert browser().get(PATH).json() == []


def test_the_right_is_taken_back_at_once(teacher, admin) -> None:
    exercise = publish(teacher).json()["id"]
    assert teacher.get("/api/session").json()["account"]["instructor"] is True
    set_right(admin, "Archer", False)
    assert publish(teacher).status_code == 403
    assert teacher.put(f"{PATH}/{exercise}", json={"scenario": SCENARIO}).status_code == 403
    assert teacher.delete(f"{PATH}/{exercise}").status_code == 403


def test_only_its_author_changes_an_exercise(teacher, other, admin) -> None:
    set_right(admin, "Ninja", True)
    url = f"{PATH}/{publish(teacher).json()['id']}"
    changed = {"scenario": SCENARIO | {"title": "Autre"}}
    for it in (other, admin):
        assert it.put(url, json=changed).status_code == 403
    assert other.delete(url).status_code == 403
    assert teacher.put(url, json=changed).status_code == 204
    assert teacher.get(PATH).json()[0]["scenario"]["title"] == "Autre"
    # The administrator may withdraw it.
    assert admin.delete(url).status_code == 204
    assert teacher.put(url, json=changed).json() == {"code": "gone"}
    assert teacher.delete(url).status_code == 404


def test_a_number_is_never_given_twice(teacher) -> None:
    first = publish(teacher).json()["id"]
    teacher.delete(f"{PATH}/{first}")
    assert publish(teacher).json()["id"] > first


def test_an_exercise_stays_without_its_author(teacher, admin) -> None:
    publish(teacher)
    assert teacher.delete("/api/account").status_code == 204
    found = admin.get(PATH).json()
    assert (found[0]["author"], found[0]["mine"]) == (None, False)
    assert admin.delete(f"{PATH}/{found[0]['id']}").status_code == 204


@pytest.mark.parametrize(
    "change",
    [
        {"format": "other"},
        {"version": "1"},
        {"title": "  "},
        {"title": None},
        {"title": "a" * 81},
        {"about": "a" * 601},
        {"about": 3},
        {"more": "é" * (library.LARGEST_SCENARIO // 2)},
    ],
    ids=lambda x: next(iter(x)),
)
def test_refuses_what_is_not_a_scenario(teacher, change) -> None:
    assert publish(teacher, **change).json() == {"code": "invalid"}


@pytest.mark.parametrize("strange", ["NaN", "Infinity", '"\\ud800"'])
def test_refuses_what_would_break_the_list(teacher, strange) -> None:
    body = json.dumps({"scenario": SCENARIO | {"windKt": 0}}).replace('"windKt": 0', f'"windKt": {strange}')
    answer = teacher.post(PATH, content=body, headers={"Content-Type": "application/json"})
    assert answer.status_code == 422
    assert teacher.get(PATH).json() == []


def test_has_limits(teacher, monkeypatch) -> None:
    assert library.LARGEST_SCENARIO < LARGEST_BODY
    monkeypatch.setattr(library, "MOST_EXERCISES", 1)
    assert publish(teacher).status_code == 201
    assert publish(teacher).json() == {"code": "library-full"}


def test_a_copy_of_the_database_keeps_the_exercises(teacher, environment) -> None:
    publish(teacher)
    restore.check(io.BytesIO(backup.copy()))
    publish(teacher, title="Deux")
    forget()
    restore.swap()
    assert [x["scenario"]["title"] for x in teacher.get(PATH).json()] == ["Arrivée à deux"]


def test_the_accounts_of_before_stay(environment, tmp_path) -> None:
    forget()
    alembic = AlembicConfig(ROOT / "alembic.ini")
    command.upgrade(alembic, "0002")
    with closing(sqlite3.connect(tmp_path / "accounts.db")) as db:
        db.execute(
            "INSERT INTO users (name, name_key, password_hash, origin, admin, created_at, last_login_at)"
            " VALUES ('Archer', 'archer', 'x', 'link', 0, '2026-12-25', '2026-12-25')"
        )
        db.commit()
    command.upgrade(alembic, "head")
    with closing(sqlite3.connect(tmp_path / "accounts.db")) as db:
        assert db.execute("SELECT name, instructor FROM users").fetchall() == [("Archer", 0)]
