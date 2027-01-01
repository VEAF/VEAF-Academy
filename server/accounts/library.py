"""The exercises that the instructors publish. Everybody reads them, with or without an account.

The scenario is the file of the app (`src/scenario/format.ts`). Its shape and its size are checked here.
Whether it can be flown is for the app to say: it reads it again each time, like a file from anywhere.
"""

import json
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import func, select

from .db import Exercise, User, now
from .service import Refused
from .web import CurrentPilot, Db, MaybePilot

router = APIRouter(prefix="/api/exercises")

FORMAT = "veaf-academy-scenario"
# In bytes. A real one has less than a thousand. It must stay under `LARGEST_BODY` of `web.py`.
LARGEST_SCENARIO = 12 * 1024
# As in `src/scenario/format.ts`.
LONGEST_TITLE, LONGEST_ABOUT = 80, 600
MOST_EXERCISES = 200


def may_publish(user: User | None) -> bool:
    return user is not None and (user.instructor or user.admin)


def _scenario(value: dict[str, Any]) -> str:
    """As it is kept: one line of JSON."""
    title, about = value.get("title"), value.get("about", "")
    if value.get("format") != FORMAT or type(value.get("version")) is not int:
        raise ValueError("not a scenario")
    if not isinstance(title, str) or not title.strip() or len(title) > LONGEST_TITLE:
        raise ValueError("a title is needed")
    if not isinstance(about, str) or len(about) > LONGEST_ABOUT:
        raise ValueError("the text is too long")
    # Refuses `NaN`, which is not JSON, and half a character, which is not text: one of them would break
    # the list for everybody.
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if len(text.encode()) > LARGEST_SCENARIO:
        raise ValueError("too large")
    return text


class Published(BaseModel):
    scenario: Annotated[dict[str, Any], AfterValidator(_scenario)]


class Exam(BaseModel):
    """`level`: the way to talk, as the app names it. `percent`: of right messages, to pass."""

    level: Literal["choose", "compose"]
    percent: Annotated[int, Field(ge=1, le=100, strict=True)]


def exam_of(exercise: Exercise) -> dict[str, Any] | None:
    if exercise.exam_percent is None:
        return None
    return {"level": exercise.exam_level, "percent": exercise.exam_percent}


def instructor(user: CurrentPilot) -> User:
    if not may_publish(user):
        raise Refused("forbidden", 403)
    return user


Instructor = Annotated[User, Depends(instructor)]


def find(db: Db, exercise_id: int) -> Exercise:
    found = db.get(Exercise, exercise_id)
    if not found:
        raise Refused("gone", 404)
    return found


def _own(db: Db, exercise_id: int, user: User) -> Exercise:
    exercise = find(db, exercise_id)
    if exercise.author_id != user.id:
        raise Refused("forbidden", 403)
    return exercise


@router.get("")
def read_all(user: MaybePilot, db: Db) -> list[dict[str, Any]]:
    """The newest first."""
    rows = db.execute(
        select(Exercise, User.name)
        .join(User, Exercise.author_id == User.id, isouter=True)
        .order_by(Exercise.id.desc())
    )
    return [
        {
            "id": x.id,
            "author": author,
            "mine": user is not None and x.author_id == user.id,
            "scenario": json.loads(x.scenario),
            "version": x.version,
            "exam": exam_of(x),
        }
        for x, author in rows
    ]


@router.post("", status_code=201)
def publish(body: Published, user: Instructor, db: Db) -> dict[str, int]:
    if (db.scalar(select(func.count()).select_from(Exercise)) or 0) >= MOST_EXERCISES:
        raise Refused("library-full")
    exercise = Exercise(author_id=user.id, scenario=str(body.scenario))
    db.add(exercise)
    db.commit()
    return {"id": exercise.id}


@router.put("/{exercise_id}", status_code=204)
def change(exercise_id: int, body: Published, user: Instructor, db: Db) -> None:
    exercise = _own(db, exercise_id, user)
    scenario = str(body.scenario)
    if scenario == exercise.scenario:
        return
    exercise.scenario = scenario
    exercise.version += 1
    exercise.updated_at = now()
    db.commit()


@router.put("/{exercise_id}/exam", status_code=204)
def make_exam(exercise_id: int, body: Exam, user: Instructor, db: Db) -> None:
    exercise = _own(db, exercise_id, user)
    exercise.exam_level, exercise.exam_percent = body.level, body.percent
    db.commit()


@router.delete("/{exercise_id}/exam", status_code=204)
def drop_exam(exercise_id: int, user: Instructor, db: Db) -> None:
    """The exercise stays, and so do the results."""
    exercise = _own(db, exercise_id, user)
    exercise.exam_level = exercise.exam_percent = None
    db.commit()


@router.delete("/{exercise_id}", status_code=204)
def withdraw(exercise_id: int, user: Instructor, db: Db) -> None:
    exercise = find(db, exercise_id)
    if exercise.author_id != user.id and not user.admin:
        raise Refused("forbidden", 403)
    db.delete(exercise)
    db.commit()
