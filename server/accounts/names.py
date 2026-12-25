"""The names of the pilots."""

import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import User

SHORTEST, LONGEST = 3, 32
# Letters of any alphabet, digits, and « _ . - » or a space between them.
_name = re.compile(r"\w(?:[\w .\-]*\w)?")


def tidy(name: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", name).split())


def is_name(name: str) -> bool:
    return SHORTEST <= len(name) <= LONGEST and _name.fullmatch(name) is not None


def key_of(name: str) -> str:
    return unicodedata.normalize("NFKC", tidy(name).casefold())


def taken(db: Session, name: str) -> bool:
    return db.scalar(select(User.id).where(User.name_key == key_of(name))) is not None


def from_discord(db: Session, name: str) -> str:
    """A free name, as near as possible to the one on Discord."""
    base = tidy(re.sub(r"[^\w .\-]", "", tidy(name))).strip(" .-")[: LONGEST - 6].strip(" .-")
    if not is_name(base):
        base = "Pilote"
    name, number = base, 2
    while taken(db, name):
        name, number = f"{base} {number}", number + 1
    return name
