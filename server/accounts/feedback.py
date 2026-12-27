"""The remarks of the pilots: they go to a Discord channel, and the service keeps nothing of them.

https://docs.discord.com/developers/resources/webhook
"""

import json
import re
import time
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
# The name of a thread is the one of a channel: 100 characters.
LONGEST_THREAD = 100
# The app waits for 10 seconds: both tries have to fit, with some room for the way.
IN_ALL_S = 8.5
# https://docs.discord.com/developers/topics/opcodes-and-status-codes
NEEDS_THREAD, TAKES_NO_THREAD, INVALID = 220001, 220003, 50035
EXPLAINED = {
    40067: "the forum requires a tag: turn this off in the settings of the forum",
    10015: "this webhook does not exist any more: create another one",
    50027: "the address of the webhook is wrong: copy it again",
}
# What Discord may say is wrong in our message. Nothing else of its answer goes to the logs.
FIELDS = {
    "allowed_mentions", "attachments", "color", "description", "embeds", "fields", "files", "name",
    "payload_json", "thread_name", "title", "value",
}  # fmt: skip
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


def thread_name(kind: str, text: str) -> str:
    """Discord shows this name as it is: the signs of a formatting would stay on screen."""
    start = " ".join(re.sub(r"[\\*_~`|<>#]", "", _clean(text)).split())
    name = f"{TITLES[kind]} : {start}" if start else TITLES[kind]
    # An emoji may count for two.
    if len(name.encode("utf-16-le")) // 2 <= LONGEST_THREAD:
        return name
    cut = name.encode("utf-16-le")[: 2 * (LONGEST_THREAD - 1)].decode("utf-16-le", "ignore")
    return cut.rstrip(f" {_JOINER}") + "…"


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


def message(body: Feedback, *, thread: bool = False) -> dict[str, object]:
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
        **({"thread_name": thread_name(body.kind, body.text)} if thread else {}),
    }


def parts(body: Feedback, *, thread: bool = False) -> dict[str, Any]:
    """The message alone, or with the journal of the flight as a file."""
    if not body.flight:
        return {"json": message(body, thread=thread)}
    # Written again from what was checked: nothing else goes.
    flight = json.dumps(body.flight.model_dump(exclude_none=True), ensure_ascii=False, allow_nan=False)
    return {
        "data": {"payload_json": json.dumps(message(body, thread=thread))},
        "files": {"files[0]": (f"vol-{body.flight.id}.json", flight.encode(), "application/json")},
    }


def refusal(answer: httpx.Response) -> tuple[int | None, str]:
    """The code of Discord, and what the log says of it: known numbers and names, never its text."""
    said = f"answer {answer.status_code}"
    try:
        content = answer.json()
    except (ValueError, RecursionError):
        return None, said
    code = content.get("code") if isinstance(content, dict) else None
    if type(code) is not int or not 0 <= code < 10_000_000:
        return None, said
    said += f", code {code}"
    if code == INVALID and (wrong := sorted(_wrong_fields(content.get("errors")))):
        said += f", fields: {', '.join(wrong)}"
    if code in EXPLAINED:
        said += f" ({EXPLAINED[code]})"
    return code, said


def _wrong_fields(errors: Any, depth: int = 0) -> set[str]:
    if not isinstance(errors, dict) or depth > 8:
        return set()
    return {k for k in errors if k in FIELDS}.union(*(_wrong_fields(x, depth + 1) for x in errors.values()))


class Channel:
    """What Discord has said of it: a forum only takes new threads, and a usual channel never does."""

    is_forum = False


channel = Channel()


def deliver(webhook: str, body: Feedback) -> str | None:
    """Gives back what went wrong. Tries again only if Discord has refused the kind of message."""
    began = time.monotonic()
    with client() as http:
        thread = channel.is_forum
        # `wait`: Discord answers once the message is in the channel.
        answer = http.post(webhook, params={"wait": "true"}, **parts(body, thread=thread))
        if answer.is_success:
            return None
        code, problem = refusal(answer)
        left = IN_ALL_S - (time.monotonic() - began)
        if code != (TAKES_NO_THREAD if thread else NEEDS_THREAD) or left < 1:
            return problem
        channel.is_forum = not thread
        # To connect, to send, to read: each may take its share.
        again = parts(body, thread=not thread)
        answer = http.post(webhook, params={"wait": "true"}, timeout=min(4, left / 3), **again)
        return None if answer.is_success else refusal(answer)[1]


@router.post(FEEDBACK_PATH, status_code=204)
def send_feedback(body: Feedback, request: Request) -> None:
    """Asks for no account, and does not look whether there is one."""
    webhook = config().feedback_webhook
    if not webhook:
        raise Refused("not-found", 404)
    count_attempt(feedback_by_network, network_of(request))
    count_attempt(feedback_in_all, "")
    try:
        problem = deliver(webhook.get_secret_value(), body)
    except httpx.HTTPError as error:
        # Never the error itself: its text may hold the address of the webhook, which is a secret.
        problem = type(error).__name__
    if problem:
        log.warning("Feedback not sent: %s", problem)
        raise Refused("not-sent", 502)
