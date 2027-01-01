"""The exams: an exercise of the library, with a way to talk and a mark to reach.

The service draws the number of the flight, and writes the attempt down before it begins: who gives up
leaves a trace. The flight and its mark are made in the browser, so a pilot who can write code can send a
false one. Accepted: an instructor always confirms in flight. Only whether the mark is enough is said here.
"""

import json
import secrets
from typing import Annotated, Any, Literal, Self

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select

from .db import Attempt, User, now
from .library import Exam, Instructor, exam_of, find
from .security import exams_by_pilot
from .service import Refused
from .web import CurrentPilot, Db, count_attempt

router = APIRouter(prefix="/api/exams")

# As in `src/scenario/format.ts`.
LAST_NUMBER = 999_999
# Of a list on screen. The answer gives the whole count too: the app says when some are left out.
MOST_SHOWN = 500

State = Literal["passed", "failed", "unfinished"]


class Start(Exam):
    """What the pilot has read before they begin: if it has changed since, they must read it again."""

    exercise: int
    version: int


class Result(BaseModel):
    right: Annotated[int, Field(ge=0, strict=True)]
    total: Annotated[int, Field(ge=0, le=1000, strict=True)]
    stopped: Annotated[bool, Field(strict=True)]

    @model_validator(mode="after")
    def _adds_up(self) -> Self:
        if self.right > self.total:
            raise ValueError("more right messages than messages")
        return self


def state_of(x: Attempt) -> State:
    if x.finished_at is None or x.right is None or x.total is None:
        return "unfinished"
    # A flight without a single message proves nothing.
    enough = x.total > 0 and x.right * 100 >= x.percent * x.total
    return "passed" if enough and not x.stopped else "failed"


def _number(scenario: str) -> int:
    """The one that the instructor chose for everybody, or a new one for each attempt."""
    chosen = json.loads(scenario).get("number")
    if type(chosen) is int and 1 <= chosen <= LAST_NUMBER:
        return chosen
    return 1 + secrets.randbelow(LAST_NUMBER)


def _shown(db: Db, user: User | None) -> dict[str, Any]:
    """The newest first. `user`: only theirs."""
    mine = [Attempt.user_id == user.id] if user else []
    rows = db.execute(
        select(Attempt, User.name).join(User).where(*mine).order_by(Attempt.id.desc()).limit(MOST_SHOWN)
    )
    return {
        "count": db.scalar(select(func.count()).select_from(Attempt).where(*mine)) or 0,
        "results": [
            {
                "id": x.id,
                "pilot": name,
                "title": x.title,
                "version": x.version,
                "level": x.level,
                "percent": x.percent,
                "number": x.number,
                "started": x.started_at.isoformat(),
                "state": state_of(x),
                "right": x.right,
                "total": x.total,
                "stopped": bool(x.stopped),
            }
            for x, name in rows
        ],
    }


@router.get("/mine")
def read_mine(user: CurrentPilot, db: Db) -> dict[str, Any]:
    return _shown(db, user)


@router.get("/all")
def read_everybody(_user: Instructor, db: Db) -> dict[str, Any]:
    return _shown(db, None)


@router.post("/attempts", status_code=201)
def start(body: Start, user: CurrentPilot, db: Db) -> dict[str, int]:
    exercise = find(db, body.exercise)
    read = {"level": body.level, "percent": body.percent}
    if exam_of(exercise) != read or exercise.version != body.version:
        raise Refused("changed")
    count_attempt(exams_by_pilot, str(user.id))
    attempt = Attempt(
        user_id=user.id,
        exercise_id=exercise.id,
        title=json.loads(exercise.scenario)["title"],
        version=exercise.version,
        number=_number(exercise.scenario),
        **read,
    )
    db.add(attempt)
    db.commit()
    return {"id": attempt.id, "number": attempt.number}


@router.put("/attempts/{attempt_id}")
def finish(attempt_id: int, body: Result, user: CurrentPilot, db: Db) -> dict[str, State]:
    attempt = db.get(Attempt, attempt_id)
    # The same answer for the attempt of somebody else: it tells nothing.
    if not attempt or attempt.user_id != user.id:
        raise Refused("gone", 404)
    if attempt.finished_at is None:
        attempt.finished_at = now()
        attempt.right, attempt.total, attempt.stopped = body.right, body.total, body.stopped
        db.commit()
    # The app sends it again when the first answer was lost. Nobody improves a result that way.
    elif (attempt.right, attempt.total, attempt.stopped) != (body.right, body.total, body.stopped):
        raise Refused("already-finished")
    return {"state": state_of(attempt)}
