"""Everything but the model, which is too big for the repository. `tests/say_all.py` tries it."""

import asyncio
import json
import threading
from collections.abc import Callable
from pathlib import Path

import httpx
import numpy as np
import pytest

from academy_voice.cache import Cache
from academy_voice.main import make_app
from academy_voice.radio_effect import RATE, radio_effect
from academy_voice.sentences import Sentences, Unknown
from academy_voice.sound import finish
from academy_voice.speech import WINGMEN, better, for_piper, voices_in, with_wingmen
from academy_voice.studio import Studio

LIST = Path(__file__).parents[2] / "src/audio/sentences.json"
A, B, C, D = "a" * 16, "b" * 16, "c" * 16, "e" * 16


class FakeVoice:
    """It holds its breath until told, to see how many speak at once."""

    rate = 22_050

    def __init__(self) -> None:
        self.said: list[tuple[str, str]] = []
        self.now = self.most = 0
        self.go = threading.Event()
        self.go.set()
        self._lock = threading.Lock()

    def say(self, who: str, text: str) -> np.ndarray:
        with self._lock:
            self.said.append((who, text))
            self.now += 1
            self.most = max(self.most, self.now)
        self.go.wait(5)
        with self._lock:
            self.now -= 1
        t = np.arange(self.rate) / self.rate
        return np.concatenate([np.zeros(5000), np.sin(2 * np.pi * 800 * t) * 0.3, np.zeros(5000)])


@pytest.fixture
def sentences(tmp_path: Path) -> Sentences:
    path = tmp_path / "sentences.json"
    lines = [
        {"name": A, "who": "pilot", "spoken": "Rocket,", "mhz": 133, "margin": 0.2},
        {"name": B, "who": "pilot", "spoken": "impair à gauche.", "mhz": 133, "margin": 0.2},
        {"name": C, "who": "tower", "spoken": "Reçu.", "mhz": 133, "margin": 0.2},
        {"name": D, "who": "pilot", "spoken": "Une phrase entière.", "mhz": 133},
    ]
    path.write_text(json.dumps(lines), encoding="utf-8")
    return Sentences(path)


@pytest.fixture
def voice() -> FakeVoice:
    return FakeVoice()


@pytest.fixture
def client(sentences: Sentences, voice: FakeVoice, tmp_path: Path) -> httpx.AsyncClient:
    studio = Studio(voice, Cache(tmp_path / "cache", 10**7), "model")
    return httpx.AsyncClient(transport=httpx.ASGITransport(make_app(studio, sentences)), base_url="http://voice")


def test_pieces_make_one_sentence(sentences: Sentences) -> None:
    assert sentences.find(f"{A}_{B}").text == "Rocket, impair à gauche."
    assert sentences.find(f"{B}~{A}").text == "impair à gauche. Rocket,"
    assert sentences.find(f"{B}-{A}").text == "impair à gauche, Rocket,"


@pytest.mark.parametrize(
    "asked", ["", "d" * 16, "bonjour", f"{A}-", f"{A}-{C}", "-".join([A] * 13), f"{A}\n", f"{A}-{D}"]
)
def test_nothing_else_can_be_said(sentences: Sentences, asked: str) -> None:
    with pytest.raises(Unknown):
        sentences.find(asked)


def test_pieces_cannot_make_a_speech(sentences: Sentences) -> None:
    assert sentences.find(D).text == "Une phrase entière."
    sentences.lines[A]["spoken"] = "x" * 100
    assert sentences.find(f"{A}-{A}")
    with pytest.raises(Unknown):
        sentences.find(f"{A}-{A}-{A}")


def test_a_wingman_has_a_voice(sentences: Sentences) -> None:
    sentences.lines[A]["who"] = sentences.lines[B]["who"] = "other"
    said = sentences.find(f"{A}_{B}")
    for n in "234":
        his = sentences.find(f"{A}_{B}", n)
        assert (his.who, his.text, his.mhz) == (f"other-{n}", said.text, said.mhz)
    for asked, n in ((A, "1"), (A, "5"), (A, ""), (C, "2"), (D, "2")):
        with pytest.raises(Unknown):
            sentences.find(asked, n)
    # His voice may be made longer first, and takes as much memory.
    sentences.lines[A]["spoken"] = "x" * 201
    assert sentences.find(A)
    with pytest.raises(Unknown):
        sentences.find(A, "2")


def test_the_voices_of_the_wingmen_are_mixed(tmp_path: Path) -> None:
    speakers = {"pilot": 0, "tower": 1, "other": 2}
    rows = np.arange(3 * 512, dtype="<f4").reshape(3, 512)
    model = tmp_path / "model.onnx"
    model.write_bytes(b"before\x42\x0cemb_g.weight\x4a\x80\x30" + rows.tobytes() + b"after")
    assert np.array_equal(voices_in(model, 3), rows)
    table, known = with_wingmen(rows, speakers)
    assert np.array_equal(table[:3], rows)
    assert sorted(known.values()) == list(range(3 + len(WINGMEN)))
    assert np.allclose(table[known["other-4"]], (rows[0] + rows[1]) / 2)
    model.write_bytes(b"nothing")
    with pytest.raises(ValueError, match="no table"):
        voices_in(model, 3)


def test_the_real_list_can_be_read() -> None:
    sentences = Sentences(LIST)
    assert len(sentences.lines) > 2000
    assert {x["who"] for x in sentences.lines.values()} == {"pilot", "tower", "other"}
    assert all(sentences.find(name).text for name in sentences.lines)


def test_what_piper_reads() -> None:
    assert for_piper("reçu. reunn-eup.") == "Reçu. Reunn-eup."
    assert better(list("a ʁˈœnˈœp.")) == list("a ʁœnˈœp.")


def test_iaf_has_the_same_time_between_its_letters() -> None:
    assert better(list("apʁoʃˈɑ̃ lˈiʲ a ˈɛf.")) == list("apʁoʃˈɑ̃ lˈiːʲ a ˈɛf.")
    # And the last one is heard before another word.
    assert better(list("lˈiʲ a ˈɛf puʁ")) == list("lˈiːʲ a ˈɛf, puʁ")


def test_the_sound(voice: FakeVoice) -> None:
    raw = voice.say("pilot", "x")
    clean = finish(raw, voice.rate, False, 133, "x")
    radio = finish(raw, voice.rate, True, 133, "x")
    assert 1 <= len(clean) / voice.rate < 1.1
    assert 1.3 < len(radio) / 16_000 < 1.5
    assert max(np.abs(clean).max(), np.abs(radio).max()) <= 0.8
    assert np.array_equal(radio, finish(raw, voice.rate, True, 133, "x"))


def test_the_radio_cuts_no_peak() -> None:
    """A voice is a row of pulses, much higher than its mean level."""
    t = np.arange(RATE) / RATE % (1 / 120)
    voice = np.sin(2 * np.pi * 700 * t) * np.exp(-t / 0.002)
    voice *= 0.2 / voice.std()
    silence = np.zeros(1, dtype=np.float32)
    out = np.abs(radio_effect(voice, 133, silence, silence))
    assert out.max() > 1.5
    # A cut leaves many points at the very top.
    assert (out > out.max() * 0.95).mean() < 0.01


def test_the_cache_drops_the_oldest(tmp_path: Path) -> None:
    import os

    cache = Cache(tmp_path, 300)
    for i, name in enumerate(["one", "two", "three"]):
        cache.put(name, b"x" * 100)
        os.utime(tmp_path / f"{name}.mp3", (i, i))
    assert cache.get("one")
    cache.put("four", b"x" * 100)
    assert [cache.get(x) is not None for x in ("one", "two", "three", "four")] == [True, False, False, True]
    assert Cache(tmp_path, 300)._size == 200


async def _get(client: httpx.AsyncClient, *paths: str) -> list[httpx.Response]:
    return await asyncio.gather(*(client.get(x) for x in paths))


def test_a_sound_is_made_once(client: httpx.AsyncClient, voice: FakeVoice) -> None:
    async def scene() -> None:
        path = f"/voice/radio/{A}_{B}.mp3"
        first, same = await _get(client, path, path)
        assert first.status_code == 200
        assert first.headers["content-type"] == "audio/mpeg"
        assert first.content == same.content == (await client.get(path)).content
        assert voice.said == [("pilot", "Rocket, impair à gauche.")]

    asyncio.run(scene())


def test_each_wingman_has_a_sound(client: httpx.AsyncClient, voice: FakeVoice, sentences: Sentences) -> None:
    sentences.lines[A]["who"] = "other"

    async def scene() -> None:
        path = f"/voice/clean/{A}.mp3"
        found = await _get(client, *(f"{path}?v=2{x}" for x in ("", "&as=2", "&as=3")))
        assert [x.status_code for x in found] == [200] * 3
        assert sorted(who for who, _ in voice.said) == ["other", "other-2", "other-3"]
        assert (await client.get(f"{path}?as=pilot")).status_code == 404

    asyncio.run(scene())


def test_unknown_addresses(client: httpx.AsyncClient, voice: FakeVoice) -> None:
    async def scene() -> None:
        paths = (f"/voice/radio/{'d' * 16}.mp3", f"/voice/other/{A}.mp3", "/voice/radio/bonjour.mp3")
        assert [x.status_code for x in await _get(client, *paths)] == [404, 404, 404]
        assert not voice.said

    asyncio.run(scene())


def test_two_at_a_time_and_a_short_queue(tmp_path: Path, voice: FakeVoice) -> None:
    path = tmp_path / "many.json"
    names = [f"{i:016x}" for i in range(14)]
    lines = [{"name": x, "who": "pilot", "spoken": x, "mhz": 133, "margin": 0} for x in names]
    path.write_text(json.dumps(lines), encoding="utf-8")
    studio = Studio(voice, Cache(tmp_path / "cache", 10**7), "model")

    async def scene() -> None:
        transport = httpx.ASGITransport(make_app(studio, Sentences(path)))

        async def ask(who_of: Callable[[int], str]) -> list[int]:
            """All the sentences at once, while nobody has finished speaking."""
            voice.go.clear()
            asked = [
                client.get(f"/voice/{effect}/{x}.mp3", headers={"x-forwarded-for": who_of(i)})
                for i, x in enumerate(names)
            ]
            waiting = asyncio.gather(*asked)
            await asyncio.sleep(0.3)
            voice.go.set()
            return [x.status_code for x in await waiting]

        async with httpx.AsyncClient(transport=transport, base_url="http://voice") as client:
            effect = "clean"
            codes = await ask(lambda i: f"visitor {i}")
            assert (codes.count(200), codes.count(503)) == (10, 4)
            assert voice.most == 2
            # One visitor alone cannot take all the places.
            effect = "radio"
            codes = await ask(lambda i: "the same" if i < 12 else "another")
            assert (codes[:12].count(200), codes[12:]) == (3, [200, 200])
            assert not studio._asked_by

    asyncio.run(scene())
