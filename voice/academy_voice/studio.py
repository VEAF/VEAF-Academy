"""Makes the sounds: two at a time, and each one once."""

import asyncio
import hashlib
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Protocol

import numpy as np

from .cache import Cache
from .config import AT_ONCE, MOST_PER_VISITOR, WAITING
from .sentences import Sentence
from .sound import finish, mp3

# Change it when the same words must give another sound: the cache then forgets the old ones.
RECIPE = 2


class Voice(Protocol):
    rate: int

    def say(self, who: str, text: str) -> np.ndarray: ...


class Busy(Exception):
    """Too many sentences are already waiting, for everybody or for this visitor."""


def fingerprint(*models: Path) -> str:
    """Of all the models: another one, and the cache forgets the sounds."""
    found = []
    for model in models:
        with model.open("rb") as file:
            found.append(hashlib.file_digest(file, "sha256").hexdigest())
    return "-".join(found)


class Studio:
    def __init__(self, voice: Voice, cache: Cache, model: str) -> None:
        self._voice = voice
        self._cache = cache
        self._model = model
        self._workers = ThreadPoolExecutor(AT_ONCE, thread_name_prefix="voice")
        self._making: dict[str, asyncio.Task[bytes]] = {}
        self._asked_by: Counter[str] = Counter()

    def _make(self, sentence: Sentence, radio: bool, key: str) -> bytes:
        voice = self._voice.say(sentence.who, sentence.text)
        rate = 16_000 if radio else self._voice.rate
        sound = mp3(finish(voice, self._voice.rate, radio, sentence.mhz, key), rate)
        self._cache.put(key, sound)
        return sound

    async def _run(self, *args: object) -> bytes:
        return await asyncio.get_running_loop().run_in_executor(self._workers, self._make, *args)

    def _done(self, key: str, visitor: str) -> None:
        self._making.pop(key, None)
        self._asked_by[visitor] -= 1
        if not self._asked_by[visitor]:
            del self._asked_by[visitor]

    async def sound(self, sentence: Sentence, radio: bool, visitor: str) -> bytes:
        words = f"{RECIPE}|{self._model}|{sentence.who}|{sentence.mhz}|{radio}|{sentence.text}"
        key = hashlib.sha256(words.encode()).hexdigest()[:32]
        known = self._cache.get(key)
        if known is not None:
            return known
        task = self._making.get(key)
        if task is None:
            if len(self._making) >= AT_ONCE + WAITING or self._asked_by[visitor] >= MOST_PER_VISITOR:
                raise Busy
            task = asyncio.create_task(self._run(sentence, radio, key))
            self._making[key] = task
            self._asked_by[visitor] += 1
            task.add_done_callback(lambda _: self._done(key, visitor))
        # Somebody who leaves does not stop it: another one may wait for the same, and it goes in the cache.
        return await asyncio.shield(task)
