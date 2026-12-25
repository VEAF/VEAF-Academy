# SPDX-License-Identifier: GPL-3.0-or-later
"""Small command around VEAF-SRS-Gateway: applies the SRS radio effect to each sentence.

This one file is under the GPL-3.0, unlike the rest of the repository, because it imports
VEAF-SRS-Gateway (https://github.com/VEAF/VEAF-SRS-Gateway, GPL-3.0). It is a build tool: it is not
part of the app, and only the sounds it makes are published. `make_audio.py` runs it on its own.

The two clicks of SRS are replaced by ours: they never reach our files.

A line with a `margin` is a label: the app puts it together with others. It has no click, and the
background noise goes on for `margin` seconds on both sides of the voice. The clicks of a composed sentence
are two more files, `ptt-press` and `ptt-release`.
"""

import json
import sys
import wave
from pathlib import Path

import numpy as np
from srs_gateway import radio_effect
from srs_gateway.protocol import SAMPLE_RATE, Modulation
from srs_gateway.tts import trim_silence


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (SAMPLE_RATE, 1, 2)
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768


def write_wav(path: Path, pcm: np.ndarray) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(np.clip(pcm, -32768, 32767).astype("<i2").tobytes())


def main(work: Path) -> None:
    lines = json.loads((work / "jobs.json").read_text(encoding="utf-8"))
    clicks = {
        "RADIO_TRANS_START": read_wav(work / "click-start.wav"),
        "RADIO_TRANS_END": read_wav(work / "click-end.wav"),
    }
    if not hasattr(radio_effect, "_click"):
        sys.exit("The gateway changed: its clicks can no longer be replaced. Do not publish these sounds.")

    for line in lines:
        voice = (read_wav(work / f"{line['name']}-voice.wav") * 32768).astype(np.int16)
        pcm = trim_silence(voice)
        if "margin" in line:
            quiet = np.zeros(round(line["margin"] * SAMPLE_RATE), dtype=np.int16)
            pcm = np.concatenate([quiet, pcm, quiet])
            write_wav(work / f"{line['name']}-clean.wav", pcm)
            write_wav(work / f"{line['name']}-radio.wav", effect(pcm, line, clicks=NO_CLICK))
            continue
        # A breath between the click and the voice.
        pcm = np.concatenate(
            [np.zeros(SAMPLE_RATE // 8, dtype=np.int16), pcm, np.zeros(SAMPLE_RATE // 12, dtype=np.int16)]
        )
        write_wav(work / f"{line['name']}-clean.wav", pcm)
        write_wav(work / f"{line['name']}-radio.wav", effect(pcm, line, clicks))

    # Nobody speaks: the click, and the noise that fades into the first label or out of the last one.
    part = next((line for line in lines if "margin" in line), None)
    if part:
        margin = np.zeros(round(part["margin"] * SAMPLE_RATE), dtype=np.int16)
        press = np.concatenate([np.zeros(SAMPLE_RATE // 20, dtype=np.int16), margin])
        write_wav(work / "ptt-press-radio.wav", effect(press, part, clicks | {"RADIO_TRANS_END": NOTHING}))
        write_wav(work / "ptt-release-radio.wav", effect(margin, part, clicks | {"RADIO_TRANS_START": NOTHING}))


NOTHING = np.zeros(0, dtype=np.float32)
NO_CLICK = {"RADIO_TRANS_START": NOTHING, "RADIO_TRANS_END": NOTHING}


def effect(pcm: np.ndarray, line: dict, clicks: dict[str, np.ndarray]) -> np.ndarray:
    radio_effect._click = clicks.__getitem__
    return radio_effect.radio_effect(pcm, Modulation.AM, line["mhz"] * 1e6, seed=int(line["name"][:8], 16))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(Path(sys.argv[1]))
