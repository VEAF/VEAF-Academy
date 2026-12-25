"""What happens to the accounts. The routes are in `api.py` and `admin.py`."""

import logging
from datetime import timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from . import names
from .config import config
from .db import Invite, Login, PasswordLink, Quota, User, engine, now
from .discord import Pilot
from .security import hash_password, hash_token, new_token

log = logging.getLogger("uvicorn.error")

LOGIN_DAYS = 90
# The cookie is given again when it has less than this left: a pilot who comes back stays logged in.
RENEW_BELOW_DAYS = 60
PASSWORD_LINK_HOURS = 48
SHORTEST_PASSWORD, LONGEST_PASSWORD = 10, 200


class Refused(Exception):
    """The app has a sentence for each of these codes."""

    def __init__(self, code: str, status: int = 409, wait: int = 0) -> None:
        super().__init__(code)
        self.code, self.status, self.wait = code, status, wait


# --- Places ---


def places(db: Session) -> int:
    return db.scalars(select(Quota.places)).one()


def places_taken(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(User).where(User.origin == "public")) or 0


def places_left(db: Session) -> bool:
    return places_taken(db) < places(db)


def _use_invite(db: Session, token: str) -> None:
    used = db.execute(
        update(Invite)
        .where(
            Invite.token_hash == hash_token(token), Invite.uses < Invite.max_uses, Invite.expires_at > now()
        )
        .values(uses=Invite.uses + 1)
    )
    if used.rowcount != 1:  # type: ignore[attr-defined]
        raise Refused("bad-link")


# --- Accounts ---


def sign_up(db: Session, name: str, password_hash: str, invite: str | None) -> User:
    """Checks the link, the place and the name in one transaction (see `make_engine`). The caller commits."""
    if invite is not None:
        _use_invite(db, invite)
    elif not places_left(db):
        raise Refused("full")
    if names.taken(db, name):
        raise Refused("name-taken")
    origin = "public" if invite is None else "link"
    user = User(name=name, name_key=names.key_of(name), password_hash=password_hash, origin=origin)
    db.add(user)
    db.flush()
    return user


def discord_user(db: Session, pilot: Pilot) -> User:
    """The account of this Discord user, created if needed."""
    user = db.scalar(select(User).where(User.discord_id == pilot.id))
    if user:
        # Became a member after a public sign-up: gives the place back.
        if pilot.has_role and user.origin == "public":
            user.origin = "veaf"
        return user
    # Without an answer about the roles, a member would take a public place, or be told that it is full.
    if pilot.has_role is None:
        raise Refused("discord", 502)
    if not pilot.has_role and not places_left(db):
        raise Refused("full")
    name = names.from_discord(db, pilot.name)
    origin = "veaf" if pilot.has_role else "public"
    user = User(name=name, name_key=names.key_of(name), discord_id=pilot.id, origin=origin)
    db.add(user)
    db.flush()
    return user


def create_first_admin() -> None:
    name, password = config().admin_name, config().admin_password
    with Session(engine()) as db:
        if db.scalar(select(User.id).where(User.admin)):
            return
        if not name or not password:
            log.warning("No administrator yet: set ACADEMY_ADMIN_NAME and ACADEMY_ADMIN_PASSWORD")
            return
        name = names.tidy(name)
        if not names.is_name(name):
            raise RuntimeError("ACADEMY_ADMIN_NAME: 3 to 32 letters, digits, spaces or « _ . - »")
        if not SHORTEST_PASSWORD <= len(password.get_secret_value()) <= LONGEST_PASSWORD:
            raise RuntimeError(f"ACADEMY_ADMIN_PASSWORD: at least {SHORTEST_PASSWORD} characters")
        if names.taken(db, name):
            raise RuntimeError("ACADEMY_ADMIN_NAME is the name of a pilot: choose another one")
        password_hash = hash_password(password.get_secret_value())
        key = names.key_of(name)
        db.add(User(name=name, name_key=key, password_hash=password_hash, origin="admin", admin=True))
        db.commit()
        log.info("First administrator created")


# --- Devices logged in ---


def open_login(db: Session, user: User) -> str:
    """Gives the token of the cookie."""
    db.execute(delete(Login).where(Login.expires_at <= now()))
    db.execute(delete(PasswordLink).where(PasswordLink.expires_at <= now()))
    token = new_token()
    db.add(
        Login(token_hash=hash_token(token), user_id=user.id, expires_at=now() + timedelta(days=LOGIN_DAYS))
    )
    user.last_login_at = now()
    return token


def read_login(db: Session, token: str) -> tuple[User, bool] | None:
    """The pilot of this cookie, and whether the cookie has just been given more time."""
    login = db.get(Login, hash_token(token))
    if login is None or login.expires_at <= now():
        return None
    renewed = login.expires_at < now() + timedelta(days=RENEW_BELOW_DAYS)
    if renewed:
        login.expires_at = now() + timedelta(days=LOGIN_DAYS)
        db.commit()
    user = db.get(User, login.user_id)
    return (user, renewed) if user else None


def close_login(db: Session, token: str) -> None:
    db.execute(delete(Login).where(Login.token_hash == hash_token(token)))


# --- Links given by an administrator ---


def new_invite(db: Session, label: str, days: int, uses: int) -> str:
    token = new_token()
    expires_at = now() + timedelta(days=days)
    db.add(Invite(token_hash=hash_token(token), label=label, max_uses=uses, expires_at=expires_at))
    return token


def new_password_link(db: Session, user: User) -> str:
    token = new_token()
    expires_at = now() + timedelta(hours=PASSWORD_LINK_HOURS)
    db.merge(PasswordLink(user_id=user.id, token_hash=hash_token(token), expires_at=expires_at))
    return token


def change_password(db: Session, token: str, password_hash: str) -> User:
    """The link works once. All the devices of the pilot are logged out."""
    link = db.scalar(select(PasswordLink).where(PasswordLink.token_hash == hash_token(token)))
    user = db.get(User, link.user_id) if link and link.expires_at > now() else None
    if not user:
        raise Refused("bad-link")
    user.password_hash = password_hash
    db.delete(link)
    db.execute(delete(Login).where(Login.user_id == user.id))
    return user
