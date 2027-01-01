"""The voice of VEAF-Academy, over HTTP. The app works without it: it then plays the sounds that it has."""

from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import Route

from . import config
from .cache import Cache
from .sentences import Sentences, Unknown
from .speech import Speech
from .studio import Busy, Studio, fingerprint


async def _sound(request: Request) -> Response:
    effect = request.path_params["effect"]
    if effect not in ("radio", "clean"):
        return Response(status_code=404)
    try:
        sentence = request.app.state.sentences.find(request.path_params["asked"], request.query_params.get("as"))
    except Unknown:
        return Response(status_code=404)
    try:
        # Only the container of the app reaches this service, and it writes this address itself: see `nginx.conf`.
        visitor = request.headers.get("x-forwarded-for", "")
        sound = await request.app.state.studio.sound(sentence, effect == "radio", visitor)
    except Busy:
        return Response(status_code=503, headers={"Retry-After": "2"})
    # The address has the version of the voice: see `src/audio/voice.ts`.
    return Response(sound, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=2592000"})


async def _health(_request: Request) -> Response:
    return Response("ok", media_type="text/plain")


def make_app(studio: Studio, sentences: Sentences) -> Starlette:
    app = Starlette(routes=[Route("/voice/health", _health), Route("/voice/{effect}/{asked}.mp3", _sound)])
    app.state.studio, app.state.sentences = studio, sentences
    return app


def create() -> Starlette:
    """For uvicorn. The first sentence is slower than the others: nobody has to wait for it."""
    speech = Speech(config.MODEL, config.WINGMEN_MODEL)
    for who in ("tower", "pierre"):
        speech.say(who, "Bonjour.")
    studio = Studio(speech, Cache(config.CACHE, config.CACHE_BYTES), fingerprint(config.MODEL, config.WINGMEN_MODEL))
    return make_app(studio, Sentences(config.SENTENCES))
