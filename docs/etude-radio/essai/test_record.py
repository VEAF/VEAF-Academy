"""L'enregistreur est testé avec un faux micro : aucun son n'est capté."""

from collections.abc import Callable
from pathlib import Path

import numpy as np
from audio import RATE, Audio, radio, read_wav, resample, write_wav
from record import check, session

PHRASES = [{"id": f"p{i}", "text": f"phrase {i}"} for i in range(3)]


class FakeMicrophone:
    rate = RATE

    def __init__(self) -> None:
        self.takes = 0

    def start(self) -> None:
        self.takes += 1

    def stop(self) -> Audio:
        return np.full(RATE, 0.1 * self.takes, np.float32)


def answers(*replies: str) -> Callable[[str], str]:
    remaining = iter(replies)
    return lambda _: next(remaining)


def test_records_quits_then_resumes(tmp_path: Path) -> None:
    session(PHRASES, tmp_path, FakeMicrophone(), answers("", "", "", "q"), lambda _: None)
    assert [f.name for f in tmp_path.iterdir()] == ["p0.wav"]
    shown: list[str] = []
    session(PHRASES, tmp_path, FakeMicrophone(), answers(*[""] * 6), shown.append)
    assert "p1" in shown[0]
    assert len(list(tmp_path.iterdir())) == 3


def test_retries_a_phrase(tmp_path: Path) -> None:
    microphone = FakeMicrophone()
    session(PHRASES[:1], tmp_path, microphone, answers("", "", "r", "", "", ""), lambda _: None)
    assert microphone.takes == 2
    assert np.isclose(read_wav(tmp_path / "p0.wav").max(), 0.2, atol=0.001)


def test_warns_about_a_bad_take() -> None:
    assert "court" in check(np.full(100, 0.5, np.float32), RATE)
    assert "muet" in check(np.zeros(RATE, np.float32), RATE)
    assert "sature" in check(np.ones(RATE, np.float32), RATE)
    assert check(np.full(RATE, 0.3, np.float32), RATE) == ""


def tone(frequency: float, rate: int) -> Audio:
    return np.sin(2 * np.pi * frequency * np.arange(rate) / rate).astype(np.float32) * 0.5


def test_wav_keeps_its_content_at_48_khz(tmp_path: Path) -> None:
    write_wav(tmp_path / "a.wav", tone(440, 48_000), 48_000)
    audio = read_wav(tmp_path / "a.wav")
    assert audio.size == RATE
    assert np.allclose(audio[1000:-1000], tone(440, RATE)[1000:-1000], atol=0.01)


def test_radio_cuts_outside_its_band() -> None:
    def level(audio: Audio, frequency: int) -> float:
        return float(np.abs(np.fft.rfft(audio))[frequency])

    source = resample(tone(100, RATE) + tone(1000, RATE) + tone(6000, RATE), RATE, RATE)
    result = radio(source, seed=1)
    assert level(result, 1000) > 30 * level(result, 100)
    assert level(result, 1000) > 30 * level(result, 6000)
    assert np.array_equal(result, radio(source, seed=1))
