"""Words to voice, with Piper, on the processor."""

import json
import mmap
import re
from pathlib import Path

import numpy as np
import onnxruntime
import soxr
from piper_tts import PiperVoice, SynthesisConfig
from piper_tts.config import PiperConfig

# What the voice says badly, and how to say it.
_BETTER = [
    # « run up » has one accent, on « up ». With one on each word, « run » is too long.
    (list("ʁˈœnˈœp"), list("ʁœnˈœp")),
    # « l'IAF »: the letters follow each other too fast. An accent on « A » puts a silence before it.
    # Without a short pause after it, « F » is not heard.
    (list("lˈiʲ a ˈɛf "), list("lˈiːʲ a ˈɛf, ")),
    (list("lˈiʲ a ˈɛf"), list("lˈiːʲ a ˈɛf")),
]

# Each wingman has a voice, made from those of the model: a mix of them, then higher or lower, as a smaller or a bigger
# person. What they say keeps its length. Measured, two of them differ at least as much as the pilot and the others do.
WINGMEN: dict[str, tuple[dict[str, float], float]] = {
    "2": ({"other": 0.5, "tower": 0.5}, 1.1),
    "3": ({"pilot": 1}, 0.86),
    "4": ({"pilot": 0.5, "tower": 0.5}, 0.9),
}
# The table of the voices in the model, one row each: its name, then the mark of its content in the file.
_TABLE = "emb_g.weight"


def better(phonemes: list[str]) -> list[str]:
    out: list[str] = []
    i = 0
    while i < len(phonemes):
        for bad, good in _BETTER:
            if phonemes[i : i + len(bad)] == bad:
                out += good
                i += len(bad)
                break
        else:
            out.append(phonemes[i])
            i += 1
    return out


def for_piper(text: str) -> str:
    """Without a capital after it, a full stop is not heard."""
    return re.sub(r"(^|[.!?] )(\w)", lambda x: x[1] + x[2].upper(), text)


def voices_in(model: Path, count: int) -> np.ndarray:
    """The rows of the table. ONNX Runtime does not give them, and a library to read the file would be heavy."""
    with model.open("rb") as file, mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as content:
        at = content.find(b"\x42" + bytes([len(_TABLE)]) + _TABLE.encode() + b"\x4a")
        if at < 0:
            raise ValueError("The model has no table of voices")
        at += len(_TABLE) + 3
        # How long it is: seven bits in each byte, the lowest ones first.
        size = shift = 0
        while True:
            byte = content[at]
            at += 1
            size |= (byte & 0x7F) << shift
            shift += 7
            if byte < 0x80:
                break
        return np.frombuffer(content[at : at + size], dtype="<f4").reshape(count, -1)


def with_wingmen(table: np.ndarray, speakers: dict[str, int]) -> tuple[np.ndarray, dict[str, int]]:
    """One more row for each wingman."""
    rows = [sum(part * table[speakers[who]] for who, part in mix.items()) for mix, _ in WINGMEN.values()]
    more = {f"other-{n}": len(table) + i for i, n in enumerate(WINGMEN)}
    return np.vstack([table, *rows]).astype(np.float32), speakers | more


class _Voice(PiperVoice):
    def phonemize(self, text: str) -> list[list[str]]:
        return [better(x) for x in super().phonemize(text)]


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
        known = config["speaker_id_map"]
        table, self._speakers = with_wingmen(voices_in(model, len(known)), known)
        # It must live as long as the session: nothing copies it.
        self._table = onnxruntime.OrtValue.ortvalue_from_numpy(table)
        options.add_initializer(_TABLE, self._table)
        session = onnxruntime.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"])
        self._voice = _Voice(config=PiperConfig.from_dict(config), session=session)
        self._length: float = config["inference"]["length_scale"]
        self.rate: int = config["audio"]["sample_rate"]

    def say(self, who: str, text: str) -> np.ndarray:
        """Between -1 and 1. Several threads may ask at the same time."""
        higher = WINGMEN[who.removeprefix("other-")][1] if who.startswith("other-") else 1
        how = SynthesisConfig(speaker_id=self._speakers[who], length_scale=self._length * higher)
        sound = np.concatenate([x.audio_float_array for x in self._voice.synthesize(for_piper(text), how)])
        # Played faster, a voice is higher and shorter: it was said longer before.
        return sound if higher == 1 else soxr.resample(sound, self.rate * higher, self.rate)
