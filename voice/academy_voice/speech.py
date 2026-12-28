"""Words to voice, with Piper, on the processor."""

import json
import re
from pathlib import Path

import numpy as np
import onnxruntime
from piper_tts import PiperVoice, SynthesisConfig
from piper_tts.config import PiperConfig

# « run up » has one accent, on « up ». With one on each word, « run » is too long.
_TWO_ACCENTS = list("ʁˈœnˈœp")
_ONE_ACCENT = list("ʁœnˈœp")


def one_accent(phonemes: list[str]) -> list[str]:
    n = len(_TWO_ACCENTS)
    out: list[str] = []
    i = 0
    while i < len(phonemes):
        if phonemes[i : i + n] == _TWO_ACCENTS:
            out += _ONE_ACCENT
            i += n
        else:
            out.append(phonemes[i])
            i += 1
    return out


def for_piper(text: str) -> str:
    """Without a capital after it, a full stop is not heard."""
    return re.sub(r"(^|[.!?] )(\w)", lambda x: x[1] + x[2].upper(), text)


class _Voice(PiperVoice):
    def phonemize(self, text: str) -> list[list[str]]:
        return [one_accent(x) for x in super().phonemize(text)]


class Speech:
    def __init__(self, model: Path) -> None:
        config = json.loads(Path(f"{model}.json").read_text(encoding="utf-8"))
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        # Every sentence has another length: with these two, the memory only grows. Measured with two sentences at a
        # time: 768 MB and more with them, 505 MB at most without, in the same time.
        options.enable_cpu_mem_arena = False
        options.enable_mem_pattern = False
        session = onnxruntime.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"])
        self._voice = _Voice(config=PiperConfig.from_dict(config), session=session)
        self._speakers: dict[str, int] = config["speaker_id_map"]
        self.rate: int = config["audio"]["sample_rate"]

    def say(self, who: str, text: str) -> np.ndarray:
        """Between -1 and 1. Several threads may ask at the same time."""
        chunks = self._voice.synthesize(for_piper(text), SynthesisConfig(speaker_id=self._speakers[who]))
        return np.concatenate([x.audio_float_array for x in chunks])
