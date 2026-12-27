"""What the service accepts from its environment, and the migrations."""

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from accounts.config import Config
from accounts.db import Base, User, engine
from accounts.main import app
from tests.conftest import forget, migrate


@pytest.fixture(autouse=True)
def _fresh():
    forget()
    yield
    forget()


def test_the_migrations_make_the_tables_of_the_code(environment):
    migrate()
    migrate()
    with engine().connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []


@pytest.mark.parametrize(
    "change",
    [
        {"PUBLIC_URL": None},
        {"PUBLIC_URL": "http://academy.example.org"},
        {"PUBLIC_URL": "https://academy.example.org/app"},
        {"DISCORD_CLIENT_SECRET": ""},
        {"DISCORD_ROLE_IDS": " , "},
        {"ADMIN_PASSWORD": None},
    ],
    ids=str,
)
def test_a_wrong_environment_stops_the_start(environment, change):
    for name, value in change.items():
        if value is None:
            environment.delenv(f"ACADEMY_{name}")
        else:
            environment.setenv(f"ACADEMY_{name}", value)
    with pytest.raises(ValidationError) as error:
        Config()
    assert "a secret of the tests" not in str(error.value)
    assert "un mot de passe de test" not in str(error.value)


def test_discord_is_optional(environment):
    for name in ("CLIENT_ID", "CLIENT_SECRET", "GUILD_ID", "ROLE_IDS"):
        environment.setenv(f"ACADEMY_DISCORD_{name}", "")
    migrate()
    with TestClient(app, follow_redirects=False) as someone:
        assert someone.get("/api/session").json()["discord"] is False
        assert someone.get("/api/discord/start").status_code == 404
        assert someone.get("/api/discord/callback").status_code == 404
        assert someone.get("/api/health").json() == {"ok": True}
        assert someone.get("/openapi.json").status_code == 404


def test_a_weak_password_of_the_administrator_stops_the_start(environment):
    environment.setenv("ACADEMY_ADMIN_PASSWORD", "admin")
    migrate()
    with pytest.raises(RuntimeError, match="ACADEMY_ADMIN_PASSWORD"), TestClient(app):
        pass


def test_the_administrator_is_created_once(environment):
    migrate()
    with TestClient(app):
        pass
    environment.setenv("ACADEMY_ADMIN_NAME", "Another")
    forget()
    with TestClient(app), Session(engine()) as db:
        assert db.scalars(select(User.name)).all() == ["Chef"]
