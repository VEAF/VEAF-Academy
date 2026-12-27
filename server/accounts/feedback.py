"""The remarks of the pilots: they go to a Discord channel, and the service keeps nothing of them.

https://docs.discord.com/developers/resources/webhook
"""

import json
import re
import unicodedata
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, Request
from pydantic import AfterValidator, BaseModel, StringConstraints

from .config import config
from .flight import Flight
from .security import feedback_by_network, feedback_in_all
from .service import Refused, log
from .web import FEEDBACK_PATH, count_attempt, network_of

router = APIRouter()

# With each sign escaped, all of it still fits in one message of Discord: 4096 characters for the text,
# 6000 in all.
LONGEST_TEXT, LONGEST_NAME, LONGEST_DETAIL = 1500, 40, 120
TITLES = {"idea": "Idée", "problem": "Problème"}
COLOURS = {"idea": 0x14693F, "problem": 0xA8231A}
# What the app adds by itself. It shows the same lines to the pilot before they send.
DETAILS = {
    "mode": "Mode",
    "exercise": "Leçon ou exercice",
    "step": "Étape ou écran",
    "aircraft": "Avion",
    "airfield": "Terrain",
    "runway": "Piste",
    "time": "Heure du vol",
    "version": "Version de l'app",
}
_JOINER = "\u200d"  # Inside some emojis.
_signs = re.compile(r"([\\*_~`|>#\-\[\]()<@:/.])")


def _clean(value: str) -> str:
    """Without what nobody sees, such as the signs that turn the text around, nor a wall of empty lines."""
    value = value.replace("\r\n", "\n").replace("\t", " ")
    seen = (x for x in value if x in ("\n", _JOINER) or unicodedata.category(x)[0] != "C")
    return re.sub(r"\n\s*\n\s*", "\n\n", "".join(seen)).strip()


def _written(value: str) -> str:
    value = _clean(value)
    # An invisible sign alone is not a remark.
    if not value.replace(_JOINER, "").strip():
        raise ValueError("empty")
    return value


def _one_line(value: str) -> str:
    return " ".join(_clean(value).split())


def plain(value: str) -> str:
    """Discord shows it as it was written: no link, no mention, no formatting."""
    return _signs.sub(r"\\\1", value)


Detail = Annotated[str, StringConstraints(max_length=LONGEST_DETAIL), AfterValidator(_one_line)]


class Context(BaseModel):
    mode: Detail = ""
    exercise: Detail = ""
    step: Detail = ""
    aircraft: Detail = ""
    airfield: Detail = ""
    runway: Detail = ""
    time: Detail = ""
    version: Detail = ""


class Feedback(BaseModel):
    kind: Literal["idea", "problem"]
    text: Annotated[str, StringConstraints(max_length=LONGEST_TEXT), AfterValidator(_written)]
    name: Annotated[str, StringConstraints(max_length=LONGEST_NAME), AfterValidator(_one_line)] = ""
    context: Context = Context()
    flight: Flight | None = None


def client() -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(4, connect=3))


def message(body: Feedback) -> dict[str, object]:
    lines = [("Pseudo", body.name), *((label, getattr(body.context, key)) for key, label in DETAILS.items())]
    return {
        "embeds": [
            {
                "title": TITLES[body.kind],
                "color": COLOURS[body.kind],
                "description": plain(body.text),
                "fields": [{"name": k, "value": plain(v), "inline": True} for k, v in lines if v],
            }
        ],
        "allowed_mentions": {"parse": []},
    }


def parts(body: Feedback) -> dict[str, Any]:
    """The message alone, or with the journal of the flight as a file."""
    if not body.flight:
        return {"json": message(body)}
    # Written again from what was checked: nothing else goes.
    flight = json.dumps(body.flight.model_dump(exclude_none=True), ensure_ascii=False, allow_nan=False)
    return {
        "data": {"payload_json": json.dumps(message(body))},
        "files": {"files[0]": (f"vol-{body.flight.id}.json", flight.encode(), "application/json")},
    }


@router.post(FEEDBACK_PATH, status_code=204)
def send_feedback(body: Feedback, request: Request) -> None:
    """Asks for no account, and does not look whether there is one."""
    webhook = config().feedback_webhook
    if not webhook:
        raise Refused("not-found", 404)
    count_attempt(feedback_by_network, network_of(request))
    count_attempt(feedback_in_all, "")
    try:
        with client() as http:
            # `wait`: Discord answers once the message is in the channel.
            answer = http.post(webhook.get_secret_value(), params={"wait": "true"}, **parts(body))
        problem = None if answer.is_success else f"answer {answer.status_code}"
    except httpx.HTTPError as error:
        # Never the error itself: its text may hold the address of the webhook, which is a secret.
        problem = type(error).__name__
    if problem:
        log.warning("Feedback not sent: %s", problem)
        raise Refused("not-sent", 502)
