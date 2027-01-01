"""The closed list. The app sends the names of the pieces, never words: nothing else can be said."""

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .config import LONGEST, LONGEST_WINGMAN, MOST_PIECES

# The places of the wingmen in a flight, and the voice of each one. Number 4 has the voice of the other pilots.
WINGMEN = {"2": "pierre", "3": "jessica", "4": "other"}
# How a piece follows the one before it: a comma, nothing, or a full stop.
JOINTS = {"-": ", ", "_": " ", "~": ". "}
_ASKED = re.compile(r"[0-9a-f]{16}(?:[-_~][0-9a-f]{16})*")


@dataclass(frozen=True)
class Sentence:
    who: str
    text: str
    mhz: float


class Unknown(ValueError):
    """Not in the list, or not a sentence."""


class Sentences:
    def __init__(self, path: Path) -> None:
        self.lines = {x["name"]: x for x in json.loads(path.read_text(encoding="utf-8"))}

    def find(self, asked: str, wingman: str | None = None) -> Sentence:
        """`wingman`: the place of the pilot who talks, when it is a wingman."""
        if len(asked) > 17 * MOST_PIECES or not _ASKED.fullmatch(asked):
            raise Unknown
        names = re.split("[-_~]", asked)
        joints = [JOINTS[x] for x in re.findall("[-_~]", asked)]
        if not all(name in self.lines for name in names):
            raise Unknown
        lines = [self.lines[name] for name in names]
        # Only pieces go together, in one voice: a whole sentence is alone.
        if len(lines) > 1 and (len({x["who"] for x in lines}) > 1 or not all("margin" in x for x in lines)):
            raise Unknown
        text = lines[0]["spoken"]
        for joint, line in zip(joints, lines[1:], strict=True):
            text = text.rstrip(". ") + joint + line["spoken"]
        if len(lines) > 1 and len(text) > LONGEST:
            raise Unknown
        who = lines[0]["who"]
        if wingman is not None:
            if who != "other" or wingman not in WINGMEN:
                raise Unknown
            who = WINGMEN[wingman]
            if who != "other" and len(text) > LONGEST_WINGMAN:
                raise Unknown
        return Sentence(who, text, lines[0]["mhz"])
