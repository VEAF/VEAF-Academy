"""What all the routes share: the cookie, the pilot of a request, and the guard against forged requests."""

import asyncio
from typing import Annotated

from fastapi import Depends, Request, Response
from sqlalchemy.orm import Session
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .config import config
from .db import User, session
from .security import Limiter, network
from .service import LOGIN_DAYS, Refused, read_login

# `__Host-`: the browser only takes this cookie over HTTPS (or on localhost), for this very host.
COOKIE = "__Host-academy"
LARGEST_BODY = 16 * 1024
# With the journal of a flight. `nginx.conf` has the same limit.
LARGEST_FEEDBACK = 300 * 1024
# The progress in the lessons, see `LARGEST_PROGRESS` of `api.py`. `nginx.conf` has the same limit.
LARGEST_PROGRESS_BODY = 50 * 1024
PROGRESS_PATH = "/api/account/progress"
# The account that the page shows. Another tab may have logged in to another one since: the cookie is shared.
SHOWN = "X-Academy-Account"
# The requests that run at the same time. Each one takes the lock of the database, and needs threads to give
# it back: enough threads must stay free (there are 40), and enough connections (15, see `make_engine`).
AT_ONCE = 10
# These ones wait for Discord, so they are counted apart: they must not hold the others.
FEEDBACK_PATH = "/api/feedback"
SLOW_PATHS = ("/api/discord/callback", FEEDBACK_PATH)
SLOW_AT_ONCE = 4

Db = Annotated[Session, Depends(session)]


def give_cookie(response: Response, token: str) -> None:
    response.set_cookie(COOKIE, token, max_age=LOGIN_DAYS * 86400, secure=True, httponly=True, samesite="lax")


def drop_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="lax")


def maybe_pilot(request: Request, response: Response, db: Db) -> User | None:
    token = request.cookies.get(COOKIE)
    found = read_login(db, token) if token else None
    if not token or not found:
        return None
    user, renewed = found
    if renewed:
        give_cookie(response, token)
    return user


MaybePilot = Annotated[User | None, Depends(maybe_pilot)]


def pilot(user: MaybePilot, request: Request) -> User:
    if not user:
        raise Refused("logged-out", 401)
    if request.headers.get(SHOWN) != str(user.id):
        raise Refused("other-account")
    return user


CurrentPilot = Annotated[User, Depends(pilot)]


def admin(user: CurrentPilot) -> User:
    if not user.admin:
        raise Refused("forbidden", 403)
    return user


def count_attempt(limiter: Limiter, key: str) -> None:
    if wait := limiter.wait(key):
        raise Refused("too-many", 429, wait)


def network_of(request: Request) -> str:
    """The address given by the reverse proxy: uvicorn reads it (`--proxy-headers`)."""
    return network(request.client.host if request.client else "")


class Guard:
    """Refuses what another site may send with the cookie of the pilot, and the bodies that are too large.
    Lets the others in a few at a time.

    A browser always writes the real origin of a request that changes something. Together with
    `SameSite=Lax`, it is enough: no token to carry in the forms.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.turns = asyncio.Semaphore(AT_ONCE)
        self.slow_turns = asyncio.Semaphore(SLOW_AT_ONCE)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_private(message: Message) -> None:
            if message["type"] == "http.response.start":
                message["headers"] = [*message["headers"], (b"cache-control", b"no-store")]
            await send(message)

        if refused := self._refused(Request(scope)):
            code, status = refused
            return await JSONResponse({"code": code}, status)(scope, receive, send_private)
        async with self.slow_turns if scope["path"] in SLOW_PATHS else self.turns:
            await self.app(scope, receive, send_private)

    @staticmethod
    def _refused(request: Request) -> tuple[str, int] | None:
        if request.method in ("GET", "HEAD"):
            return None
        if request.headers.get("origin", "").lower() != config().public_url:
            return "forbidden", 403
        length = request.headers.get("content-length", "0")
        larger = {FEEDBACK_PATH: LARGEST_FEEDBACK, PROGRESS_PATH: LARGEST_PROGRESS_BODY}
        largest = larger.get(request.url.path, LARGEST_BODY)
        if "transfer-encoding" in request.headers or not length.isdecimal() or int(length) > largest:
            return "too-large", 413
        return None
