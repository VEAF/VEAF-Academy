"""Writes a copy of the database to the standard output, whole even while the service runs.

python -m accounts.backup > copy.db
"""

import sqlite3
import sys
from contextlib import closing

from .config import config
from .restore import forget_replaced


def copy() -> bytes:
    with (
        closing(sqlite3.connect(config().database)) as source,
        closing(sqlite3.connect(":memory:")) as target,
    ):
        source.backup(target)
        return target.serialize()


if __name__ == "__main__":
    sys.stdout.buffer.write(copy())
    forget_replaced()
