"""What the service reads from its environment. No weak default: a missing value stops the start."""

import re
from functools import lru_cache
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_webhook = re.compile(r"https://discord\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+")
LOCAL_HOSTS = ("localhost", "127.0.0.1")


def is_webhook(address: str) -> bool:
    return _webhook.fullmatch(address) is not None


class Config(BaseSettings):
    # `hide_input_in_errors`: a refused value may be a secret, and errors go to the logs.
    model_config = SettingsConfigDict(env_prefix="ACADEMY_", env_ignore_empty=True, hide_input_in_errors=True)

    # The address of the app, as the pilots see it: `https://academy.example.org`.
    public_url: str
    database: str = "/data/accounts.db"

    # The first administrator, created at the start when there is none.
    admin_name: str | None = None
    admin_password: SecretStr | None = None

    # Discord: all of them, or none.
    discord_client_id: str | None = None
    discord_client_secret: SecretStr | None = None
    discord_guild_id: str | None = None
    # Any of these roles gives a place outside the quota. Separated by commas.
    discord_role_ids: Annotated[frozenset[str], NoDecode] = frozenset()

    # The Discord channel that receives the remarks of the pilots. Its address is a secret: whoever has it can
    # write there. Without it, the app offers to copy the remark instead.
    feedback_webhook: SecretStr | None = None

    @field_validator("feedback_webhook")
    @classmethod
    def _discord_only(cls, value: SecretStr | None) -> SecretStr | None:
        if value and not is_webhook(value.get_secret_value()):
            raise ValueError("expected the address of a webhook: https://discord.com/api/webhooks/...")
        return value

    @field_validator("public_url")
    @classmethod
    def _origin_only(cls, value: str) -> str:
        url = urlsplit(value)
        if not url.hostname or url.path not in ("", "/") or url.query or url.fragment or url.username:
            raise ValueError("expected an address without a path, such as https://academy.example.org")
        if url.scheme != "https" and not (url.scheme == "http" and url.hostname in LOCAL_HOSTS):
            raise ValueError("expected https, except on localhost")
        return f"{url.scheme}://{url.netloc}".lower()

    @field_validator("discord_role_ids", mode="before")
    @classmethod
    def _split(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        return frozenset(x.strip() for x in value.split(",") if x.strip())

    @model_validator(mode="after")
    def _all_or_none(self) -> "Config":
        discord = {
            "ACADEMY_DISCORD_CLIENT_ID": self.discord_client_id,
            "ACADEMY_DISCORD_CLIENT_SECRET": self.discord_client_secret,
            "ACADEMY_DISCORD_GUILD_ID": self.discord_guild_id,
            "ACADEMY_DISCORD_ROLE_IDS": self.discord_role_ids,
        }
        missing = [name for name, value in discord.items() if not value]
        if missing and len(missing) < len(discord):
            raise ValueError(f"Discord is only half configured, missing: {', '.join(missing)}")
        if bool(self.admin_name) != bool(self.admin_password):
            raise ValueError("ACADEMY_ADMIN_NAME and ACADEMY_ADMIN_PASSWORD go together")
        return self

    @property
    def discord(self) -> bool:
        return bool(self.discord_client_id)

    @property
    def discord_redirect(self) -> str:
        return f"{self.public_url}/api/discord/callback"


@lru_cache
def config() -> Config:
    return Config()  # type: ignore[call-arg]
