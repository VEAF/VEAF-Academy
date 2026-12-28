"""Makes the sounds: two at a time, and each one once."""

import asyncio
import hashlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Protocol

import numpy as np

from .cache import Cache
from .config import AT_ONCE, WAITING
from .sentences import Sentence
from .sound import finish, mp3

# Change it when the same words must give another sound: the cache then forgets the old ones.
RECIPE = 1


class Voice(Protocol):
    rate: int

    def say(self, who: str, text: str) -> np.ndarray: ...


class Busy(Exception):
    """Too many sentences are already waiting."""


def fingerprint(model: Path) -> str:
    with model.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


class Studio:
    def __init__(self, voice: Voice, cache: Cache, model: str) -> None:
        self._voice = voice
        self._cache = cache
        self._model = model
        self._workers = ThreadPoolExecutor(AT_ONCE, thread_name_prefix="voice")
        self._making: dict[str, asyncio.Task[bytes]] = {}

    def _make(self, sentence: Sentence, radio: bool, key: str) -> bytes:
        voice = self._voice.say(sentence.who, sentence.text)
        rate = 16_000 if radio else self._voice.rate
        sound = mp3(finish(voice, self._voice.rate, radio, sentence.mhz, key), rate)
        self._cache.put(key, sound)
        return sound

    async def _run(self, *args: object) -> bytes:
        return await asyncio.get_running_loop().run_in_executor(self._workers, self._make, *args)

    async def sound(self, sentence: Sentence, radio: bool) -> bytes:
        words = f"{RECIPE}|{self._model}|{sentence.who}|{sentence.mhz}|{radio}|{sentence.text}"
        key = hashlib.sha256(words.encode()).hexdigest()[:32]
        known = self._cache.get(key)
        if known is not None:
            return known
        task = self._making.get(key)
        if task is None:
            if len(self._making) >= AT_ONCE + WAITING:
                raise Busy
            task = asyncio.create_task(self._run(sentence, radio, key))
            self._making[key] = task
            task.add_done_callback(lambda _: self._making.pop(key, None))
        # Somebody who leaves does not stop it: another one may wait for the same, and it goes in the cache.
        return await asyncio.shield(task)
