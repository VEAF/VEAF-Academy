"""Puts a copy of the database back, in two steps. See `deploy/restore.sh`.

python -m accounts.restore check < copy.db   # the service may run
python -m accounts.restore swap              # the service must be stopped
"""

import os
import shutil
import sqlite3
import sys
import time
from contextlib import closing
from pathlib import Path
from typing import BinaryIO

from .config import config

# The database, and what SQLite may leave beside it.
PARTS = ("", "-wal", "-shm")
REPLACED = "accounts-replaced-"


def _new() -> Path:
    return Path(config().database).with_name("accounts-new.db")


def _delete(path: Path) -> None:
    for part in PARTS:
        Path(f"{path}{part}").unlink(missing_ok=True)


def _problem(path: Path) -> str | None:
    try:
        with closing(sqlite3.connect(path)) as db:
            found = db.execute("PRAGMA integrity_check").fetchone()[0]
            if found != "ok":
                return str(found)
            if not db.execute("SELECT count(*) FROM users WHERE admin").fetchone()[0]:
                return "it has no administrator"
            db.execute("SELECT version_num FROM alembic_version").fetchone()
    except sqlite3.Error as error:
        return str(error)
    return None


def check(copy: BinaryIO) -> None:
    """Writes the copy beside the database, and stops if it is not whole."""
    new = _new()
    _delete(new)
    with new.open("wb") as file:
        shutil.copyfileobj(copy, file)
    if problem := _problem(new):
        _delete(new)
        sys.exit(f"This copy cannot be used: {problem}. Nothing has changed.")


def swap() -> Path:
    """Gives the name under which the old database is kept."""
    database, new = Path(config().database), _new()
    if not new.exists():
        sys.exit("Check a copy first.")
    old = database.with_name(f"{REPLACED}{time.strftime('%Y%m%d-%H%M%S')}.db")
    for part in PARTS:
        source = Path(f"{database}{part}")
        if source.exists():
            source.rename(f"{old}{part}")
            os.utime(f"{old}{part}")
    new.rename(database)
    return old


def forget_replaced(days: int = 30) -> None:
    """The replaced databases hold accounts that pilots may have deleted since."""
    for path in Path(config().database).parent.glob(f"{REPLACED}*"):
        if path.stat().st_mtime < time.time() - days * 86400:
            path.unlink()


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        check(sys.stdin.buffer)
    elif sys.argv[1:] == ["swap"]:
        print(f"The old database is kept as {swap()}")
    else:
        sys.exit(__doc__)
