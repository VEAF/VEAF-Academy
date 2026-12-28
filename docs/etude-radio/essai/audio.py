"""Lire, écrire et dégrader du son, en mono, en flottants de -1 à 1."""

import wave
from pathlib import Path

import numpy as np
import numpy.typing as npt

Audio = npt.NDArray[np.float32]
RATE = 16_000  # ce que tous les modèles attendent


def write_wav(path: Path, audio: Audio, rate: int = RATE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    with wave.open(str(temporary), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    temporary.replace(path)  # jamais de fichier à moitié écrit


def read_wav(path: Path) -> Audio:
    """Lit un WAV 16 bits mono et le ramène à 16 kHz."""
    with wave.open(str(path), "rb") as source:
        if source.getnchannels() != 1 or source.getsampwidth() != 2:
            raise ValueError(f"{path} : WAV mono 16 bits attendu")
        rate = source.getframerate()
        audio = np.frombuffer(source.readframes(source.getnframes()), "<i2") / 32768
    return resample(audio.astype(np.float32), rate, RATE)


def resample(audio: Audio, source: int, target: int) -> Audio:
    """Change la fréquence d'échantillonnage en coupant le spectre : exact pour un fichier court."""
    if source == target or not audio.size:
        return audio
    size = round(audio.size * target / source)
    spectrum = np.fft.rfft(audio)
    keep = size // 2 + 1
    spectrum = (
        spectrum[:keep] if keep <= spectrum.size else np.pad(spectrum, (0, keep - spectrum.size))
    )
    return np.asarray(np.fft.irfft(spectrum, size) * (size / audio.size), dtype=np.float32)


def radio(audio: Audio, seed: int, snr_db: float = 20) -> Audio:
    """Simule une radio : bande de 300 à 3 000 Hz, saturation douce, souffle.

    Un filtre à nous, pas celui du client SRS, et réglé sans écoute. Un premier réglage (12 dB,
    saturation doublée) rendait la parole illisible pour tous les modèles : il a été adouci.
    """
    if not audio.size:
        return audio
    frequencies = np.fft.rfftfreq(audio.size, 1 / RATE)
    low = 1 / (1 + np.exp(-(frequencies - 300) / 25))
    high = 1 / (1 + np.exp((frequencies - 3000) / 80))
    band = low * high
    voice = np.fft.irfft(np.fft.rfft(audio) * band, audio.size)
    voice = np.tanh(2 * voice / (np.abs(voice).max() + 1e-9))
    noise = np.random.default_rng(seed).standard_normal(audio.size)
    noise = np.fft.irfft(np.fft.rfft(noise) * band, audio.size)
    loud = voice[np.abs(voice) > 0.05]  # niveau de la parole, sans ses silences
    level = np.sqrt(np.mean(loud**2)) if loud.size else 0.1
    noise *= level / np.sqrt(np.mean(noise**2)) / 10 ** (snr_db / 20)
    mixed = voice + noise
    return np.asarray(0.7 * mixed / np.abs(mixed).max(), dtype=np.float32)
