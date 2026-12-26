"""Makes a link to choose a new password, for an administrator who has lost theirs.

python -m accounts.password_link NAME
"""

import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import names, service
from .config import config
from .db import User, engine


def main(name: str) -> None:
    with Session(engine()) as db:
        user = db.scalar(select(User).where(User.name_key == names.key_of(name)))
        if not user or user.password_hash is None:
            sys.exit("No account with a password has this name.")
        token = service.new_password_link(db, user)
        db.commit()
    print(f"{config().public_url}/#mot-de-passe={token}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python -m accounts.password_link NAME")
    main(sys.argv[1])
