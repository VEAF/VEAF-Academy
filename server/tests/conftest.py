from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config as AlembicConfig
from fastapi.testclient import TestClient

from accounts import config as config_module
from accounts import db as db_module
from accounts.security import limiters
from accounts.web import SHOWN

SITE = "https://academy.example.org"
ADMIN = {"name": "Chef", "password": "un mot de passe de test"}
GOOD = "mot de passe de pilote"
ROOT = Path(__file__).parent.parent


class Browser(TestClient):
    """Like the app, says which account it shows."""

    def request(self, method, url, **more):
        answer = super().request(method, url, **more)
        if answer.is_success and answer.content and answer.headers.get("content-type") == "application/json":
            body = answer.json()
            shown = body.get("account") or body if isinstance(body, dict) else body
            if "settings" in shown:
                self.headers[SHOWN] = str(shown["id"])
        return answer


@pytest.fixture
def environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> pytest.MonkeyPatch:
    for name, value in {
        "PUBLIC_URL": SITE,
        "DATABASE": str(tmp_path / "accounts.db"),
        "ADMIN_NAME": ADMIN["name"],
        "ADMIN_PASSWORD": ADMIN["password"],
        "DISCORD_CLIENT_ID": "client",
        "DISCORD_CLIENT_SECRET": "a secret of the tests",
        "DISCORD_GUILD_ID": "1000",
        "DISCORD_ROLE_IDS": "2001, 2002",
    }.items():
        monkeypatch.setenv(f"ACADEMY_{name}", value)
    return monkeypatch


def migrate() -> None:
    command.upgrade(AlembicConfig(ROOT / "alembic.ini"), "head")


def forget() -> None:
    config_module.config.cache_clear()
    if db_module.engine.cache_info().currsize:
        db_module.engine().dispose()
    db_module.engine.cache_clear()
    for limiter in limiters:
        limiter.clear()


@pytest.fixture
def browser(environment: pytest.MonkeyPatch) -> Iterator[Callable[[], TestClient]]:
    """Gives a new browser each time, with its own cookies, on the page of the app."""
    from accounts.main import app

    forget()
    migrate()
    # Made again for each test, with what counts the requests: it belongs to one event loop.
    app.middleware_stack = None
    # The first one runs the start of the service.
    with TestClient(app):
        yield lambda: Browser(app, base_url=SITE, headers={"Origin": SITE}, follow_redirects=False)
    forget()


@pytest.fixture
def admin(browser: Callable[[], TestClient]) -> TestClient:
    chief = browser()
    assert chief.post("/api/login", json=ADMIN).status_code == 200
    return chief


@pytest.fixture
def pilot(browser: Callable[[], TestClient], admin: TestClient) -> TestClient:
    """Logged in, with a public account. One other place is free."""
    admin.put("/api/admin/places", json={"places": 2})
    someone = browser()
    assert someone.post("/api/sign-up", json={"name": "Archer", "password": GOOD}).status_code == 201
    return someone
