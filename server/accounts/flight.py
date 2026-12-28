"""The journal of a flight, as `src/journal/format.ts` writes it. It comes from anybody, so its
shape is checked: a known list of fields, short texts, and nothing deep.
What a pilot really did cannot be checked here.
"""

import math
import re
import unicodedata
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

MOST_ENTRIES = 5000
LONGEST_VALUE = 1000
DEEPEST = 8
# As `src/data/exercises` draws it.
QNH_HPA = (1005, 1025)
_name = re.compile(r"[A-Za-z0-9-]{1,60}")
_key = re.compile(r"[A-Za-z][A-Za-z0-9]{0,39}")
DONE = {
    "answer", "card", "choose", "comeBack", "compose", "cut", "error", "fault", "fly", "go", "goOn", "heard",
    "left", "look", "missed", "next", "noSound", "over", "passed", "pause", "quiet", "retry", "say", "skip",
    "speed", "toReport", "voices",
}  # fmt: skip


def _plain(value: Any, depth: int = 0) -> Any:
    """The same value, without the signs that nobody sees."""
    match value:
        case None | bool() | int():
            return value
        case float() if math.isfinite(value):
            return value
        case str() if len(value) <= LONGEST_VALUE:
            return "".join(x for x in value if unicodedata.category(x)[0] != "C")
        case list() if depth < DEEPEST:
            return [_plain(x, depth + 1) for x in value]
        case dict() if depth < DEEPEST and all(_key.fullmatch(k) for k in value):
            return {k: _plain(x, depth + 1) for k, x in value.items()}
    raise ValueError("not a journal")


def _entry(value: dict[str, Any]) -> dict[str, Any]:
    if value.get("do") not in DONE:
        raise ValueError("unknown entry")
    return value


def _drawn(value: dict[str, Any]) -> dict[str, Any]:
    """What was drawn: the QNH, and the type of an aircraft that only comes to make a mistake."""
    qnh = value.get("qnhHpa", QNH_HPA[0])
    if type(qnh) is not int or not QNH_HPA[0] <= qnh <= QNH_HPA[1]:
        raise ValueError("not a QNH of the app")
    match value.get("slips"):
        case {"visitor": {"aircraft": aircraft}} if not (
            isinstance(aircraft, str) and _name.fullmatch(aircraft)
        ):
            raise ValueError("not an aircraft")
    return value


Values = Annotated[dict[str, Any], AfterValidator(_plain)]
Drawn = Annotated[Values, AfterValidator(_drawn)]
Entry = Annotated[Values, AfterValidator(_entry)]
Name = Annotated[str, StringConstraints(pattern=rf"^{_name.pattern}$")]


class Flight(BaseModel):
    model_config = ConfigDict(extra="forbid")

    format: Annotated[int, Field(ge=1, le=99)]
    id: Name
    version: Annotated[str, StringConstraints(pattern=r"^[0-9a-f?]{1,40}$")]
    date: Annotated[str, StringConstraints(pattern=r"^[0-9T:.Z-]{10,30}$")]
    mode: Literal["steps", "live", "lesson"]
    exam: bool
    lesson: Name | None = None
    exercise: Name
    conditions: Values | None = None
    flight: Drawn
    # The scenario of the flight and the number of its draw: see `src/scenario`.
    draw: Values | None = None
    settings: Values
    entries: Annotated[list[Entry], Field(max_length=MOST_ENTRIES)]
    full: Literal[True] | None = None
    last: Values
