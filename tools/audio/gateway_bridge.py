# SPDX-License-Identifier: GPL-3.0-or-later
"""Small command around VEAF-SRS-Gateway: says each sentence, then applies the SRS radio effect.

This one file is under the GPL-3.0, unlike the rest of the repository, because it imports
VEAF-SRS-Gateway (https://github.com/VEAF/VEAF-SRS-Gateway, GPL-3.0). It is a build tool: it is not
part of the app, and only the sounds it makes are published. `make_audio.py` runs it on its own.

The two clicks of SRS are replaced by ours: they never reach our files.
"""

import json
import sys
import wave
from pathlib import Path

import numpy as np
from piper_tts import PiperVoice, SynthesisConfig
from srs_gateway import radio_effect
from srs_gateway.audio import resample
from srs_gateway.protocol import SAMPLE_RATE, Modulation
from srs_gateway.radio_speech import RadioSpeech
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
    jobs = json.loads((work / "jobs.json").read_text(encoding="utf-8"))
    clicks = {
        "RADIO_TRANS_START": read_wav(work / "click-start.wav"),
        "RADIO_TRANS_END": read_wav(work / "click-end.wav"),
    }
    if not hasattr(radio_effect, "_click"):
        sys.exit("The gateway changed: its clicks can no longer be replaced. Do not publish these sounds.")
    radio_effect._click = clicks.__getitem__

    speech = RadioSpeech()
    voices = {}
    for who, v in jobs["voices"].items():
        voice = PiperVoice.load(Path(jobs["voices_dir"]) / f"{v['model']}.onnx")
        speaker = voice.config.speaker_id_map[v["speaker"]] if v["speaker"] else None
        voices[who] = (voice, v["model"], SynthesisConfig(speaker_id=speaker, length_scale=voice.config.length_scale * v["slowdown"]))

    for line in jobs["lines"]:
        voice, model, config = voices[line["who"]]
        parts = []
        for piece in speech.segments(line["spoken"], model):
            if isinstance(piece, str):
                print(f"{line['who']}: {piece}")
                for chunk in voice.synthesize(piece, config):
                    parts.append(resample(chunk.audio_int16_array, chunk.sample_rate, SAMPLE_RATE))
            else:
                parts.append(np.zeros(round(piece * SAMPLE_RATE), dtype=np.int16))
        pcm = trim_silence(np.concatenate(parts))
        # A breath between the click and the voice.
        pcm = np.concatenate([np.zeros(SAMPLE_RATE // 8, dtype=np.int16), pcm, np.zeros(SAMPLE_RATE // 12, dtype=np.int16)])
        write_wav(work / f"{line['name']}-clean.wav", pcm)
        noisy = radio_effect.radio_effect(pcm, Modulation.AM, line["mhz"] * 1e6, seed=int(line["name"][:8], 16))
        write_wav(work / f"{line['name']}-radio.wav", noisy)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(Path(sys.argv[1]))
