"""The routes for the pilots."""

import json
import secrets
from typing import Annotated, Any

from fastapi import APIRouter, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy import select

from . import discord, names, service
from .config import config
from .db import User
from .security import (
    discord_by_network,
    hash_password,
    link_by_network,
    login_by_name,
    login_by_network,
    password_matches,
    sign_up_by_network,
)
from .service import LONGEST_PASSWORD, SHORTEST_PASSWORD, Refused
from .web import (
    COOKIE,
    CurrentPilot,
    Db,
    MaybePilot,
    count_attempt,
    drop_cookie,
    give_cookie,
    network_of,
)

router = APIRouter(prefix="/api")

LARGEST_SETTINGS = 8 * 1024
# `web.py` and `nginx.conf` let a little more through, for what is around it.
LARGEST_PROGRESS = 48 * 1024


def _good_name(value: str) -> str:
    value = names.tidy(value)
    if not names.is_name(value):
        raise ValueError("bad name")
    return value


Name = Annotated[str, AfterValidator(_good_name)]
NewPassword = Annotated[str, StringConstraints(min_length=SHORTEST_PASSWORD, max_length=LONGEST_PASSWORD)]
Token = Annotated[str, StringConstraints(min_length=1, max_length=100)]


class SignUp(BaseModel):
    name: Name
    password: NewPassword
    invite: Token | None = None


class Credentials(BaseModel):
    name: Annotated[str, StringConstraints(max_length=100)]
    password: Annotated[str, StringConstraints(max_length=LONGEST_PASSWORD)]


class ProgressSave(BaseModel):
    # The revision that the app read: see `User.progress_revision`.
    revision: int
    progress: dict[str, Any]


class PasswordChange(BaseModel):
    token: Token
    password: NewPassword


def describe(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "name": user.name,
        "admin": user.admin,
        "instructor": user.instructor or user.admin,
        "discord": user.discord_id is not None,
        "settings": json.loads(user.settings) if user.settings else None,
    }


@router.get("/health")
def health(db: Db) -> dict[str, bool]:
    service.places(db)
    return {"ok": True}


@router.get("/session")
def read_session(user: MaybePilot, db: Db) -> dict[str, Any]:
    """The first call of the app: what it may offer, and who is logged in."""
    return {
        "discord": config().discord,
        "places": service.places_left(db),
        "feedback": bool(config().feedback_webhook),
        "account": describe(user) if user else None,
    }


@router.post("/sign-up", status_code=201)
def sign_up(body: SignUp, request: Request, response: Response, db: Db) -> dict[str, Any]:
    count_attempt(sign_up_by_network, network_of(request))
    # Slow on purpose, so before the transaction: it would make the others wait.
    password_hash = hash_password(body.password)
    user = service.sign_up(db, body.name, password_hash, body.invite)
    token = service.open_login(db, user)
    db.commit()
    give_cookie(response, token)
    return describe(user)


@router.post("/login")
def login(body: Credentials, request: Request, response: Response, db: Db) -> dict[str, Any]:
    key = names.key_of(body.name)
    count_attempt(login_by_network, network_of(request))
    pair = f"{network_of(request)} {key}"
    count_attempt(login_by_name, pair)
    saved = db.scalar(select(User.password_hash).where(User.name_key == key))
    # Lets the others go on while the password is checked.
    db.rollback()
    if not password_matches(body.password, saved):
        raise Refused("bad-login", 401)
    # The account may have changed meanwhile.
    user = db.scalar(select(User).where(User.name_key == key, User.password_hash == saved))
    if not user:
        raise Refused("bad-login", 401)
    login_by_name.forget(pair)
    token = service.open_login(db, user)
    db.commit()
    give_cookie(response, token)
    return describe(user)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Db) -> None:
    if token := request.cookies.get(COOKIE):
        service.close_login(db, token)
        db.commit()
    drop_cookie(response)


@router.post("/password")
def change_password(body: PasswordChange, request: Request, response: Response, db: Db) -> dict[str, Any]:
    count_attempt(link_by_network, network_of(request))
    password_hash = hash_password(body.password)
    user = service.change_password(db, body.token, password_hash)
    token = service.open_login(db, user)
    db.commit()
    give_cookie(response, token)
    return describe(user)


@router.put("/account/settings", status_code=204)
def save_settings(body: dict[str, Any], user: CurrentPilot, db: Db) -> None:
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    if len(text) > LARGEST_SETTINGS:
        raise Refused("too-large", 413)
    user.settings = text
    db.commit()


@router.get("/account/progress")
def read_progress(user: CurrentPilot) -> dict[str, Any]:
    progress = json.loads(user.progress) if user.progress else None
    return {"revision": user.progress_revision, "progress": progress}


@router.put("/account/progress")
def save_progress(body: ProgressSave, user: CurrentPilot, db: Db) -> dict[str, int]:
    """The app puts the two copies together itself, then saves here. Refused when another device saved in
    between: it reads again. So no save writes over one it has not seen."""
    text = json.dumps(body.progress, ensure_ascii=False, separators=(",", ":"))
    if len(text.encode()) > LARGEST_PROGRESS:
        raise Refused("too-large", 413)
    if body.revision != user.progress_revision:
        raise Refused("stale")
    user.progress = text
    user.progress_revision += 1
    db.commit()
    return {"revision": user.progress_revision}


@router.delete("/account", status_code=204)
def delete_account(user: CurrentPilot, response: Response, db: Db) -> None:
    # Nobody could give links nor change the quota any more.
    if user.admin:
        raise Refused("admin-stays")
    db.delete(user)
    db.commit()
    drop_cookie(response)


# --- Discord ---

# What the browser keeps while the pilot is at Discord: the proof that the answer is for this browser.
TRIP = "__Host-academy-discord"
TRIP_SECONDS = 10 * 60


def _back(result: str) -> RedirectResponse:
    """To the app, which says what happened. The cookie of the trip has served."""
    response = RedirectResponse(f"{config().public_url}/#compte={result}", 303)
    response.delete_cookie(TRIP, secure=True, httponly=True, samesite="lax")
    return response


@router.get("/discord/start")
def discord_start() -> RedirectResponse:
    if not config().discord:
        raise Refused("not-found", 404)
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    response = RedirectResponse(discord.authorize_url(state, verifier), 303)
    response.set_cookie(
        TRIP, f"{state}.{verifier}", max_age=TRIP_SECONDS, secure=True, httponly=True, samesite="lax"
    )
    return response


@router.get("/discord/callback")
def discord_callback(
    request: Request, db: Db, state: str = "", code: str = "", error: str = ""
) -> RedirectResponse:
    if not config().discord:
        raise Refused("not-found", 404)
    expected, _, verifier = request.cookies.get(TRIP, "").partition(".")
    if not expected or not secrets.compare_digest(expected.encode(), state.encode()):
        return _back("echec")
    if error or not code:
        return _back("annule" if error == "access_denied" else "echec")
    try:
        count_attempt(discord_by_network, network_of(request))
        pilot = discord.read_pilot(code, verifier)
        user = service.discord_user(db, pilot)
    except discord.DiscordError as problem:
        service.log.warning("Discord login failed: %s", problem)
        return _back("echec")
    except Refused as refused:
        return _back("complet" if refused.code == "full" else "echec")
    token = service.open_login(db, user)
    db.commit()
    response = _back("ok")
    give_cookie(response, token)
    return response
