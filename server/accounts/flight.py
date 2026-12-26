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
_key = re.compile(r"[A-Za-z][A-Za-z0-9]{0,39}")
DONE = {
    "answer", "card", "choose", "comeBack", "compose", "cut", "error", "fault", "fly", "go", "goOn", "heard",
    "left", "look", "missed", "next", "noSound", "over", "passed", "pause", "retry", "say", "skip",
    "toReport", "voices",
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


Values = Annotated[dict[str, Any], AfterValidator(_plain)]
Entry = Annotated[Values, AfterValidator(_entry)]
Name = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9-]{1,60}$")]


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
    flight: Values
    settings: Values
    entries: Annotated[list[Entry], Field(max_length=MOST_ENTRIES)]
    full: Literal[True] | None = None
    last: Values
