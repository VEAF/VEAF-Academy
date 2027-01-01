"""Says every line of the closed list with the real model. A failure, or a strange length, stops the CI.

Each line of another pilot is said again by a wingman, each in turn.

It does not judge whether a sentence is well said: somebody has to listen.
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from itertools import cycle

from academy_voice.config import MODEL, SENTENCES, WINGMEN_MODEL
from academy_voice.sentences import WINGMEN
from academy_voice.sound import trim
from academy_voice.speech import Speech

_speech: list[Speech] = []


def _load() -> None:
    _speech.append(Speech(MODEL, WINGMEN_MODEL))


def _seconds(line: dict[str, str]) -> float:
    speech = _speech[0]
    return len(trim(speech.say(line["who"], line["spoken"]), speech.rate)) / speech.rate


def _sounds(line: dict[str, str]) -> int:
    """What is said, more or less: a digit is a whole word, but not the zeros of 1000."""
    return sum(4 if x in "123456789" else x.isalpha() for x in line["spoken"])


if __name__ == "__main__":
    lines = json.loads(SENTENCES.read_text(encoding="utf-8"))
    others = [x for x in lines if x["who"] == "other"]
    theirs = [who for who in WINGMEN.values() if who != "other"]
    lines += [x | {"who": who} for x, who in zip(others, cycle(theirs), strict=False)]
    with ProcessPoolExecutor(os.cpu_count(), initializer=_load) as pool:
        lengths = list(pool.map(_seconds, lines, chunksize=20))
    rates = [(n - 0.15) / _sounds(x) for x, n in zip(lines, lengths, strict=True)]
    order = sorted(range(len(lines)), key=lambda i: rates[i])
    if "-v" in sys.argv:
        for i in order[:12] + order[-12:]:
            print(f"{rates[i]:.3f} s per letter, {lengths[i]:.2f} s: {lines[i]['spoken']}")
    wrong = [i for i in order if not 0.02 < rates[i] < 0.2]
    for i in wrong:
        print(f"{lengths[i]:.2f} s: {lines[i]['who']}, « {lines[i]['spoken']} »")
    print(f"{len(lines)} lines, {sum(lengths) / 60:.0f} minutes of voice, {len(wrong)} with a strange length")
    sys.exit(bool(wrong))
