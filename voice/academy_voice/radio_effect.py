"""The radio effect of the SRS client, for an AM radio above 25 MHz.

Taken from VEAF-SRS-Gateway (https://github.com/VEAF/VEAF-SRS-Gateway, GPL-3.0), commit 7a1981f, file
`srs_gateway/radio_effect.py`, itself written after the SRS client of ciribob
(https://github.com/ciribob/DCS-SimpleRadioStandalone, GPL-3.0). Changed on 2026-12-28: only the radio
of the app is left, and the two clicks are arguments. Those of SRS are not here, and must never be. The voice
goes through quieter, and its peaks are no longer cut.
"""

import math
from functools import lru_cache

import numpy as np

RATE = 16_000
_IR_MAX = 8192
_ENVELOPE_STEP = 32  # samples, 2 ms
# The radio makes a voice 4 or 5 times louder than full scale, and SRS cuts what is above: it crackles. A voice this
# much quieter goes through without a cut.
_QUIETER = np.float32(0.3)

Filter = tuple[tuple[float, ...], tuple[float, ...]]


def _db(gain_db: float) -> float:
    return 10 ** (gain_db / 20)


def _biquad(kind: str, freq: float, q: float, gain_db: float = 0.0) -> Filter:
    w0 = 2 * math.pi * freq / RATE
    cos, alpha = math.cos(w0), math.sin(w0) / (2 * q)
    if kind == "lowpass":
        b = ((1 - cos) / 2, 1 - cos, (1 - cos) / 2)
        a = (1 + alpha, -2 * cos, 1 - alpha)
    elif kind == "highpass":
        b = ((1 + cos) / 2, -(1 + cos), (1 + cos) / 2)
        a = (1 + alpha, -2 * cos, 1 - alpha)
    else:  # peak
        amp = 10 ** (gain_db / 40)
        b = (1 + alpha * amp, -2 * cos, 1 - alpha * amp)
        a = (1 + alpha / amp, -2 * cos, 1 - alpha / amp)
    return tuple(x / a[0] for x in b), tuple(x / a[0] for x in a)


def _first_order(kind: str, freq: float) -> Filter:
    w0 = 2 * math.pi * freq / RATE
    sin, cos = math.sin(w0), math.cos(w0)
    a0, a1 = sin + 1 + cos, sin - 1 - cos
    b = (sin, sin) if kind == "lowpass" else (1 + cos, -1 - cos)
    return (b[0] / a0, b[1] / a0), (1.0, a1 / a0)


def _impulse(filters: tuple[Filter, ...], gain: float = 1.0) -> np.ndarray:
    """The impulse response of filters in a row, cut once it has died away."""
    x = np.zeros(_IR_MAX)
    x[0] = gain
    for b, a in filters:
        y = np.zeros_like(x)
        xs, ys = [0.0] * len(b), [0.0] * len(a)
        for n in range(len(x)):
            xs = [x[n], *xs[:-1]]
            acc = sum(bk * xk for bk, xk in zip(b, xs, strict=True))
            acc -= sum(ak * yk for ak, yk in zip(a[1:], ys[: len(a) - 1], strict=True))
            ys = [acc, *ys[:-1]]
            y[n] = acc
        x = y
    tail = np.cumsum((x**2)[::-1])[::-1]
    keep = int(np.searchsorted(-tail, -1e-7 * tail[0]))
    return x[: max(1, keep)].astype(np.float32)


def _fir(x: np.ndarray, h: np.ndarray) -> np.ndarray:
    return np.convolve(x, h)[: len(x)] if len(x) else x.copy()


class _Arc210:
    """The radio that SRS gives to everybody."""

    noise_db = -33

    def __init__(self) -> None:
        self.pre = _impulse(
            (_biquad("highpass", 1700, 0.53), _biquad("peak", 2801, 0.5, 5), _first_order("lowpass", 5538))
        )
        self.sat_gain, self.sat_threshold = _db(9), _db(-23)
        self.side = _impulse((_first_order("highpass", 709),))
        self.threshold_db, self.ratio, self.makeup_db = -33, 1.18, 6
        rate = RATE / _ENVELOPE_STEP
        self.attack = math.exp(-1 / (0.01 * rate))
        self.release = math.exp(-1 / (0.2 * rate))
        self.post = _impulse((_biquad("highpass", 456, 0.36), _biquad("lowpass", 5435, 0.39)), _db(12))
        self.noise = _impulse((_first_order("lowpass", 800),))
        self.receiver = _impulse((_first_order("highpass", 270), _first_order("lowpass", 4500)))

    def apply(self, x: np.ndarray) -> np.ndarray:
        y = _fir(x, self.pre)
        g = y * self.sat_gain
        y = np.where(np.abs(g) > self.sat_threshold, np.tanh(g), g)
        y *= self._gain(_fir(y, self.side), len(y))
        return _fir(y, self.post)

    def _gain(self, side: np.ndarray, n: int) -> np.ndarray:
        """The gain of the compressor. Its envelope moves by steps of 2 ms."""
        steps = -(-n // _ENVELOPE_STEP)
        padded = np.zeros(steps * _ENVELOPE_STEP)
        padded[:n] = np.abs(side)
        peak = padded.reshape(steps, _ENVELOPE_STEP).max(axis=1)
        over = np.maximum(20 * np.log10(peak + 1e-25) - self.threshold_db, 0.0).tolist()
        env, state = [0.0] * steps, 0.0
        for i, value in enumerate(over):
            coef = self.attack if value > state else self.release
            state = value + coef * (state - value)
            env[i] = state
        gain_db = np.asarray(env) * (self.ratio - 1) + self.makeup_db
        centers = np.arange(steps) * _ENVELOPE_STEP + _ENVELOPE_STEP / 2
        return (10 ** (np.interp(np.arange(n), centers, gain_db) / 20)).astype(np.float32)


@lru_cache(maxsize=1)
def _arc210() -> _Arc210:
    return _Arc210()


def radio_effect(voice: np.ndarray, mhz: float, press: np.ndarray, release: np.ndarray, seed: int = 0) -> np.ndarray:
    """A message as SRS lets it be heard, without its cut peaks. All the sounds are at 16 kHz.

    What comes out may be above 1: set its level before you write it to a file.
    """
    if mhz <= 25:
        raise ValueError("Only the noise of the frequencies above 25 MHz is here")
    model = _arc210()
    noise_db = -math.log(mhz) * 10 / 2 + model.noise_db
    noise = np.random.default_rng(seed).standard_normal(len(voice), dtype=np.float32)
    x = voice.astype(np.float32) + _fir(noise * np.float32(_db(noise_db) / math.sqrt(3)), model.noise)
    y = _fir(model.apply(x * _QUIETER) / _QUIETER, model.receiver)
    out = np.concatenate([y, release])
    head = min(len(press), len(out))
    out[:head] += press[:head]
    return out
