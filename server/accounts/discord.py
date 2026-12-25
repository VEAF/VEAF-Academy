"""The login with Discord: OAuth2 with PKCE. Nothing given by Discord is kept but the id and the name.

https://docs.discord.com/developers/topics/oauth2
"""

import base64
import hashlib
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx

from .config import config

AUTHORIZE = "https://discord.com/oauth2/authorize"
TOKEN = "https://discord.com/api/oauth2/token"  # noqa: S105
API = "https://discord.com/api/v10"
SCOPES = "identify guilds.members.read"


class DiscordError(Exception):
    """Discord refused, or did not answer as expected."""


@dataclass(frozen=True)
class Pilot:
    id: str
    name: str
    # In the server, with one of the roles. `None`: Discord did not say.
    has_role: bool | None


def client() -> httpx.Client:
    return httpx.Client(timeout=10)


def authorize_url(state: str, verifier: str) -> str:
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    query = {
        "response_type": "code",
        "client_id": config().discord_client_id,
        "redirect_uri": config().discord_redirect,
        "scope": SCOPES,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    return f"{AUTHORIZE}?{urlencode(query)}"


def _has_role(http: httpx.Client, headers: dict[str, str]) -> bool | None:
    answer = http.get(f"{API}/users/@me/guilds/{config().discord_guild_id}/member", headers=headers)
    # Not a member of the server.
    if answer.status_code == 404:
        return False
    if answer.status_code != 200:
        return None
    return not config().discord_role_ids.isdisjoint(answer.json()["roles"])


def read_pilot(code: str, verifier: str) -> Pilot:
    settings = config()
    assert settings.discord_client_id and settings.discord_client_secret
    try:
        with client() as http:
            answer = http.post(
                TOKEN,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": settings.discord_redirect,
                    "code_verifier": verifier,
                },
                auth=(settings.discord_client_id, settings.discord_client_secret.get_secret_value()),
            )
            answer.raise_for_status()
            headers = {"Authorization": f"Bearer {answer.json()['access_token']}"}
            me = http.get(f"{API}/users/@me", headers=headers)
            me.raise_for_status()
            user = me.json()
            name = user.get("global_name") or user["username"]
            return Pilot(str(user["id"]), name, _has_role(http, headers))
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        raise DiscordError(type(error).__name__) from error
