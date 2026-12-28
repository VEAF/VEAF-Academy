"""From the raw voice to the file that the app plays."""

import zlib
from functools import lru_cache

import lameenc
import numpy as np
import soxr

from .radio_effect import RATE, radio_effect

# Measured with ffmpeg: about -18 LUFS, as the sounds of the app.
_BEFORE_RADIO = 0.1
_LEVEL = {"clean": 0.165, "radio": 0.12}
_LOUDEST = 0.8


def _frames(sound: np.ndarray, rate: int) -> np.ndarray:
    size = rate // 100
    whole = sound[: len(sound) // size * size].reshape(-1, size)
    return np.sqrt((whole.astype(np.float64) ** 2).mean(axis=1))


def trim(sound: np.ndarray, rate: int) -> np.ndarray:
    """Without the silence around. The end of a consonant is faint: the limit is lower there."""
    levels = _frames(sound, rate)
    voiced = np.flatnonzero(levels >= 0.009)
    if not len(voiced):
        raise ValueError("The voice said nothing")
    size = rate // 100
    first = max(0, voiced[0] - 2) * size
    last = (np.flatnonzero(levels >= 0.002)[-1] + 3) * size
    return sound[first:last]


def at_level(sound: np.ndarray, rate: int, level: float) -> np.ndarray:
    """The same loudness for every sentence, long or short: the silences do not count."""
    levels = _frames(sound, rate)
    loud = levels[levels > levels.max() / 10]
    out = sound * (level / np.sqrt((loud**2).mean()))
    # The highest peaks are bent, not cut.
    over = np.abs(out) > _LOUDEST / 2
    bent = np.sign(out) * _LOUDEST / 2 * (1 + np.tanh(np.abs(out) / (_LOUDEST / 2) - 1))
    return np.where(over, bent, out)


@lru_cache(maxsize=2)
def click(press: bool) -> np.ndarray:
    """Our own sounds of a push-to-talk switch, the same ones as in `tools/audio/make_audio.py`. Never those of SRS."""
    rng = np.random.default_rng(1 if press else 2)
    t = np.arange(round(RATE * (0.07 if press else 0.16))) / RATE
    tones = ((1450, 0.006), (2600, 0.003)) if press else ((900, 0.008), (1900, 0.004))
    knock = sum(np.sin(2 * np.pi * f * t) * np.exp(-t / decay) for f, decay in tones)
    noise = np.convolve(rng.standard_normal(len(t)), np.ones(3) / 3, mode="same")
    hiss = noise * np.exp(-t / (0.010 if press else 0.045)) * (0.25 if press else 0.45)
    out = (knock + hiss) * np.minimum(t / 0.001, 1)
    out *= np.minimum((t[-1] - t) / 0.01, 1)
    return (out / np.abs(out).max() * 0.18).astype(np.float32)


def finish(voice: np.ndarray, rate: int, radio: bool, mhz: float, name: str) -> np.ndarray:
    """The sound at 16 kHz with the radio, or as it is. `name` gives the noise: the same sentence, the same sound."""
    voice = trim(voice, rate)
    if not radio:
        return at_level(voice, rate, _LEVEL["clean"])
    voice = at_level(soxr.resample(voice, rate, RATE), RATE, _BEFORE_RADIO)
    # A breath between the clicks and the voice.
    voice = np.concatenate([np.zeros(RATE // 8), voice, np.zeros(RATE // 12)])
    out = radio_effect(voice, mhz, click(True), click(False), seed=zlib.crc32(name.encode()))
    return at_level(out, RATE, _LEVEL["radio"])


def mp3(sound: np.ndarray, rate: int) -> bytes:
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(48)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(5)
    encoder.silence()
    pcm = (np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes()
    return bytes(encoder.encode(pcm) + encoder.flush())
