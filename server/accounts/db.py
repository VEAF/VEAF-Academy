"""The SQLite database and its tables. The tables are made by the migrations, never here."""

from collections.abc import Iterator
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, Dialect, Engine, ForeignKey, String, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from sqlalchemy.types import TypeDecorator

from .config import config


def now() -> datetime:
    return datetime.now(UTC)


class UtcTime(TypeDecorator[datetime]):
    """SQLite keeps no time zone: the times are written in UTC, and read back as such."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        return value and value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        return value and value.replace(tzinfo=UTC)


class Base(DeclarativeBase):
    type_annotation_map = {datetime: UtcTime}


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("origin IN ('public', 'veaf', 'link', 'admin')", name="known_origin"),
        CheckConstraint("password_hash IS NOT NULL OR discord_id IS NOT NULL", name="way_in"),
        {"sqlite_autoincrement": True},
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(32))
    # The name without capitals: « Archer » and « archer » are the same pilot.
    name_key: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(200))
    discord_id: Mapped[str | None] = mapped_column(String(32), unique=True)
    # How the account came in. Only `public` takes a place of the quota.
    origin: Mapped[str] = mapped_column(String(8))
    admin: Mapped[bool] = mapped_column(default=False)
    # May publish exercises: see `library.py`. Given by the administrator.
    instructor: Mapped[bool] = mapped_column(default=False, server_default="0")
    # The text that the app saves in the browser. The app checks each value when it reads it.
    settings: Mapped[str | None]
    # Where the pilot stands in the lessons, as the app writes it. The app checks each value when it reads it.
    progress: Mapped[str | None]
    # Changes with each save: a device that has not seen the last one must read again before it writes.
    progress_revision: Mapped[int] = mapped_column(default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(default=now)
    last_login_at: Mapped[datetime] = mapped_column(default=now)


class Login(Base):
    """A device that is logged in. The cookie holds a random token, the database only its hash."""

    __tablename__ = "logins"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime]


class Invite(Base):
    """A link that opens an account outside the quota."""

    __tablename__ = "invites"
    __table_args__ = (CheckConstraint("uses <= max_uses", name="uses_left"), {"sqlite_autoincrement": True})

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    label: Mapped[str] = mapped_column(String(80))
    max_uses: Mapped[int]
    uses: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(default=now)
    expires_at: Mapped[datetime]


class PasswordLink(Base):
    """A link to choose a new password, given by an administrator. One for each pilot, used once."""

    __tablename__ = "password_links"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime]


class Exercise(Base):
    """A scenario that an instructor gives to everybody. It stays when its author goes, without their name."""

    __tablename__ = "exercises"
    # A number is never given twice: the link of a withdrawn exercise must not open another one.
    __table_args__ = ({"sqlite_autoincrement": True},)

    id: Mapped[int] = mapped_column(primary_key=True)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    # The file of the app. The app checks it when it reads it.
    scenario: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now)


class Quota(Base):
    """One row: how many accounts the public sign-up may hold."""

    __tablename__ = "quota"
    __table_args__ = (
        CheckConstraint("id = 1", name="one_row"),
        CheckConstraint("places >= 0", name="positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    places: Mapped[int]


def make_engine(path: str) -> Engine:
    engine = create_engine(f"sqlite:///{path}", hide_parameters=True, connect_args={"timeout": 10})

    @event.listens_for(engine, "connect")
    def _connect(connection: Any, _record: Any) -> None:
        # The driver must not open transactions by itself: `_begin` does it.
        connection.isolation_level = None
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        # What is deleted is overwritten: the file, and so its copies, no longer hold it.
        connection.execute("PRAGMA secure_delete = ON")

    @event.listens_for(engine, "begin")
    def _begin(connection: Any) -> None:
        # Takes the lock before the first read. Two sign-ups at the same time go one after the other,
        # so both cannot see the same last place.
        connection.exec_driver_sql("BEGIN IMMEDIATE")

    return engine


@lru_cache
def engine() -> Engine:
    return make_engine(config().database)


def session() -> Iterator[Session]:
    """One transaction for each request. What is not committed is undone."""
    with Session(engine(), expire_on_commit=False) as db:
        yield db
