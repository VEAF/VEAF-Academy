import io
import sqlite3
from contextlib import closing

import pytest
from alembic import command
from alembic.config import Config as AlembicConfig
from conftest import GOOD, ROOT, forget
from test_library import PATH, SCENARIO, publish, set_right, user_id

from accounts import backup, exams, restore
from accounts.security import exams_by_pilot

EXAM = {"level": "compose", "percent": 75}
ATTEMPTS = "/api/exams/attempts"


@pytest.fixture
def teacher(admin):
    """The administrator is an instructor too."""
    return admin


@pytest.fixture
def exam(teacher) -> int:
    exercise = publish(teacher).json()["id"]
    assert teacher.put(f"{PATH}/{exercise}/exam", json=EXAM).status_code == 204
    return exercise


@pytest.fixture
def other(browser, pilot):
    it = browser()
    assert it.post("/api/sign-up", json={"name": "Ninja", "password": GOOD}).status_code == 201
    return it


def begin(it, exercise: int, **changes):
    return it.post(ATTEMPTS, json={"exercise": exercise, "version": 1, **EXAM, **changes})


def finish(it, attempt: int, right: int, total: int, stopped: bool = False):
    return it.put(f"{ATTEMPTS}/{attempt}", json={"right": right, "total": total, "stopped": stopped})


def mine(it):
    return it.get("/api/exams/mine").json()["results"]


def test_everybody_reads_what_the_exam_asks_for(browser, teacher, exam) -> None:
    assert browser().get(PATH).json()[0]["exam"] == EXAM
    assert teacher.delete(f"{PATH}/{exam}/exam").status_code == 204
    assert browser().get(PATH).json()[0]["exam"] is None


def test_only_its_author_makes_an_exam_of_an_exercise(browser, pilot, admin, exam) -> None:
    url = f"{PATH}/{exam}/exam"
    assert browser().put(url, json=EXAM).status_code == 401
    assert pilot.put(url, json=EXAM).status_code == 403
    set_right(admin, "Archer", True)
    assert pilot.put(url, json=EXAM).status_code == 403
    assert pilot.delete(url).status_code == 403


@pytest.mark.parametrize("change", [{"percent": 0}, {"percent": 101}, {"percent": "75"}, {"level": "steps"}])
def test_refuses_an_exam_that_makes_no_sense(teacher, exam, change) -> None:
    assert teacher.put(f"{PATH}/{exam}/exam", json=EXAM | change).json() == {"code": "invalid"}


def test_an_exam_needs_an_account(browser, exam) -> None:
    for answer in (begin(browser(), exam), browser().get("/api/exams/mine"), browser().get("/api/exams/all")):
        assert answer.status_code == 401


@pytest.mark.parametrize(
    ("right", "total", "stopped", "state"),
    [
        (3, 4, False, "passed"),
        (74, 100, False, "failed"),
        (2, 3, False, "failed"),
        (4, 4, True, "failed"),
        (0, 0, False, "failed"),
    ],
)
def test_says_whether_the_mark_is_enough(pilot, exam, right, total, stopped, state) -> None:
    attempt = begin(pilot, exam).json()["id"]
    assert finish(pilot, attempt, right, total, stopped).json() == {"state": state}
    found = mine(pilot)[0]
    assert (found["state"], found["right"], found["total"]) == (state, right, total)


def test_an_attempt_is_written_down_before_the_flight(pilot, exam) -> None:
    begin(pilot, exam)
    found = mine(pilot)[0]
    assert (found["state"], found["right"], found["title"]) == ("unfinished", None, SCENARIO["title"])


def test_a_result_never_changes(pilot, exam) -> None:
    attempt = begin(pilot, exam).json()["id"]
    assert finish(pilot, attempt, 1, 4).json() == {"state": "failed"}
    # Sent again after a lost answer.
    assert finish(pilot, attempt, 1, 4).json() == {"state": "failed"}
    assert finish(pilot, attempt, 4, 4).json() == {"code": "already-finished"}
    assert mine(pilot)[0]["right"] == 1


@pytest.mark.parametrize(
    "body",
    [
        {"right": 5, "total": 4, "stopped": False},
        {"right": -1, "total": 4, "stopped": False},
        {"right": 1, "total": 4},
        {"right": 1.5, "total": 4, "stopped": False},
        {"right": True, "total": 4, "stopped": False},
        {"right": 1, "total": 1001, "stopped": False},
    ],
)
def test_refuses_a_mark_that_makes_no_sense(pilot, exam, body) -> None:
    attempt = begin(pilot, exam).json()["id"]
    assert pilot.put(f"{ATTEMPTS}/{attempt}", json=body).json() == {"code": "invalid"}


def test_the_instructors_see_everybody_and_a_pilot_only_themselves(pilot, other, teacher, exam) -> None:
    attempt = begin(pilot, exam).json()["id"]
    finish(pilot, attempt, 4, 4)
    begin(other, exam)
    everybody = teacher.get("/api/exams/all").json()
    assert everybody["count"] == 2
    assert [(x["pilot"], x["state"]) for x in everybody["results"]] == [
        ("Ninja", "unfinished"),
        ("Archer", "passed"),
    ]
    assert everybody["results"][1] == mine(pilot)[0]
    assert [x["pilot"] for x in mine(other)] == ["Ninja"]
    assert other.get("/api/exams/all").status_code == 403
    assert finish(other, attempt, 4, 4).json() == {"code": "gone"}


def test_the_right_to_read_goes_at_once(pilot, admin) -> None:
    set_right(admin, "Archer", True)
    assert pilot.get("/api/exams/all").status_code == 200
    set_right(admin, "Archer", False)
    assert pilot.get("/api/exams/all").status_code == 403


def test_the_service_draws_the_flight(pilot, teacher, exam) -> None:
    numbers = {begin(pilot, exam).json()["number"] for _ in range(8)}
    assert len(numbers) > 1
    assert all(1 <= x <= exams.LAST_NUMBER for x in numbers)
    teacher.put(f"{PATH}/{exam}", json={"scenario": SCENARIO | {"number": 12}})
    assert begin(pilot, exam, version=2).json()["number"] == 12


def test_the_pilot_reads_again_what_has_changed(pilot, teacher, exam) -> None:
    teacher.put(f"{PATH}/{exam}/exam", json=EXAM | {"percent": 90})
    assert begin(pilot, exam).json() == {"code": "changed"}
    teacher.put(f"{PATH}/{exam}", json={"scenario": SCENARIO | {"title": "Autre"}})
    assert begin(pilot, exam, percent=90).json() == {"code": "changed"}
    assert begin(pilot, exam, percent=90, version=2).status_code == 201
    teacher.delete(f"{PATH}/{exam}/exam")
    assert begin(pilot, exam, percent=90, version=2).json() == {"code": "changed"}
    assert begin(pilot, 999).json() == {"code": "gone"}


def test_the_same_scenario_again_is_not_a_new_version(pilot, teacher, exam) -> None:
    teacher.put(f"{PATH}/{exam}", json={"scenario": SCENARIO})
    assert begin(pilot, exam).status_code == 201


def test_a_result_keeps_the_exam_of_its_day(pilot, teacher, exam) -> None:
    finish(pilot, begin(pilot, exam).json()["id"], 3, 4)
    teacher.put(f"{PATH}/{exam}", json={"scenario": SCENARIO | {"title": "Autre"}})
    teacher.put(f"{PATH}/{exam}/exam", json=EXAM | {"percent": 100})
    before = mine(pilot)[0]
    assert (before["title"], before["version"], before["percent"]) == (SCENARIO["title"], 1, 75)
    assert before["state"] == "passed"
    # Also once the exercise is withdrawn.
    teacher.delete(f"{PATH}/{exam}")
    assert mine(pilot) == [before]


def test_the_results_go_with_the_account(pilot, other, admin, exam) -> None:
    begin(pilot, exam)
    begin(other, exam)
    assert pilot.delete("/api/account").status_code == 204
    assert admin.delete(f"/api/admin/users/{user_id(admin, 'Ninja')}").status_code == 204
    assert admin.get("/api/exams/all").json() == {"count": 0, "results": []}


def test_has_limits(pilot, exam, monkeypatch) -> None:
    monkeypatch.setattr(exams, "MOST_SHOWN", 2)
    for _ in range(exams_by_pilot.limit):
        assert begin(pilot, exam).status_code == 201
    assert begin(pilot, exam).json() == {"code": "too-many"}
    found = pilot.get("/api/exams/mine").json()
    assert (found["count"], len(found["results"])) == (exams_by_pilot.limit, 2)


def test_a_copy_of_the_database_keeps_the_results(pilot, exam, environment) -> None:
    finish(pilot, begin(pilot, exam).json()["id"], 4, 4)
    before = mine(pilot)
    restore.check(io.BytesIO(backup.copy()))
    begin(pilot, exam)
    forget()
    restore.swap()
    assert mine(pilot) == before


def test_the_exercises_of_before_stay(environment, tmp_path) -> None:
    forget()
    alembic = AlembicConfig(ROOT / "alembic.ini")
    command.upgrade(alembic, "0003")
    with closing(sqlite3.connect(tmp_path / "accounts.db")) as db:
        db.execute(
            "INSERT INTO exercises (scenario, created_at, updated_at)"
            " VALUES ('{}', '2027-01-01', '2027-01-01')"
        )
        db.commit()
    command.upgrade(alembic, "head")
    with closing(sqlite3.connect(tmp_path / "accounts.db")) as db:
        assert db.execute("SELECT scenario, version, exam_percent FROM exercises").fetchall() == [
            ("{}", 1, None)
        ]
