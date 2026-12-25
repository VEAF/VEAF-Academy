"""Makes the sounds of the app: one voice per role, each sentence with and without the radio effect.

Usage, from the root of the repository (needs uv, ffmpeg, Node.js and an NVIDIA graphics card):

    uv run tools/audio/make_audio.py

This script is MIT, like the app. It never imports the radio effect: that one belongs to
VEAF-SRS-Gateway (GPL-3.0), and runs as a separate program, `gateway_bridge.py`.
"""
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2"]
# ///

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = ROOT / ".cache" / "audio"
OUTPUT = ROOT / "public" / "audio"

# Pinned: the same command must give the same sounds in a year.
GATEWAY = "srs-gateway @ git+https://github.com/VEAF/VEAF-SRS-Gateway@7a1981f03d9dd8bffdf46f3ddeedb32d9923d015"
# Licences: public/audio/LICENSE.md. A line that comes out wrong? Give it another seed here, by name.
SEEDS = {
    # « 8 nœuds » was not clear through the radio effect.
    "bc259bfbbf6a2ad1": 3,
    "7c0d576c5ecff92a": 3,
    # « 1060 pieds »: the voice said 160.
    "58bdca8c1f447d7a": 2,
    # « break main gauche »: a phoneme recogniser did not hear the French « main », or not « cinq ».
    "08555607b0124215": 5,
    "4296d39dfbc94d23": 4,
    "61355d70985a31ce": 2,
    # « Archer » said by the tower: the recogniser heard « aqchar ».
    "df098ea7315d3459": 4,
    # « QNH » in the read-back, and « zéro sept zéro » in the weather: the clearest of several.
    "32d5b886a9357694": 3,
    "723081c96c7ee92f": 5,
}
QWEN = [
    "--index", "https://download.pytorch.org/whl/cu128", "--index-strategy", "unsafe-best-match",
    "--with", "torch==2.8.0+cu128", "--with", "torchaudio==2.8.0+cu128", "--with", "qwen-tts==0.1.1",
]  # fmt: skip
RATE = 16_000


def click(start: bool) -> np.ndarray:
    """Our own press and release sounds of a push-to-talk switch, made from nothing but maths.

    A short knock (two damped resonances) and a puff of noise: high and dry when the switch is
    pressed, lower with a tail of squelch when it is released.
    """
    rng = np.random.default_rng(1 if start else 2)
    t = np.arange(round(RATE * (0.07 if start else 0.16))) / RATE
    tones = ((1450, 0.006), (2600, 0.003)) if start else ((900, 0.008), (1900, 0.004))
    knock = sum(np.sin(2 * np.pi * f * t) * np.exp(-t / decay) for f, decay in tones)
    noise = np.convolve(rng.standard_normal(len(t)), np.ones(3) / 3, mode="same")
    hiss = noise * np.exp(-t / (0.010 if start else 0.045)) * (0.25 if start else 0.45)
    fade_in = np.minimum(t / 0.001, 1)
    out = (knock + hiss) * fade_in
    out *= np.minimum((t[-1] - t) / 0.01, 1)
    return out / np.abs(out).max() * 0.18


def write_wav(path: Path, samples: np.ndarray) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())


def say(uv: str, ffmpeg: str, lines: list[dict], work: Path) -> None:
    """Writes `<name>-voice.wav` for each line. What was already said is kept in the cache."""
    said = CACHE / "said"
    said.mkdir(parents=True, exist_ok=True)
    lines = [line | {"seed": SEEDS.get(line["name"], 1)} for line in lines]
    missing = [line for line in lines if not (said / f"{line['name']}-{line['seed']}.wav").is_file()]
    if missing:
        (work / "missing.json").write_text(json.dumps(missing, ensure_ascii=False), encoding="utf-8")
        command = [uv, "run", "--no-project", "--python", "3.12", *QWEN, "python", str(HERE / "qwen_voice.py")]
        subprocess.run([*command, str(work / "missing.json"), str(CACHE / "qwen"), str(said)], check=True)
    for line in lines:
        subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-i", str(said / f"{line['name']}-{line['seed']}.wav"),
             "-af", "loudnorm=I=-20:TP=-2:LRA=11", "-ar", str(RATE), "-ac", "1", str(work / f"{line['name']}-voice.wav")],
            check=True,
        )  # fmt: skip


def rms(ffmpeg: str, sound: Path) -> float:
    pcm = subprocess.run(
        [ffmpeg, "-loglevel", "error", "-i", str(sound), "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-"],
        check=True, capture_output=True,
    ).stdout  # fmt: skip
    return float(np.sqrt(np.mean(np.frombuffer(pcm, dtype="<i2").astype(np.float64) ** 2)))


def export(ffmpeg: str, source: Path, name: str, volume: str) -> None:
    subprocess.run(
        [ffmpeg, "-y", "-loglevel", "error", "-i", str(source),
         "-af", volume, "-ar", "24000", "-ac", "1",
         "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
         "-b:a", "48k", str(OUTPUT / f"{name}.mp3")],
        check=True,
    )  # fmt: skip


def main() -> None:
    npm, ffmpeg, uv = (shutil.which(x) for x in ("npm", "ffmpeg", "uv"))
    if not (npm and ffmpeg and uv):
        sys.exit("npm, ffmpeg and uv must be in the PATH")
    work = CACHE / "work"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)

    subprocess.run([npm, "run", "--silent", "audio:lines", "--", str(work / "lines.json")], cwd=ROOT, check=True)
    lines = json.loads((work / "lines.json").read_text(encoding="utf-8"))
    write_wav(work / "click-start.wav", click(start=True))
    write_wav(work / "click-end.wav", click(start=False))
    say(uv, ffmpeg, lines, work)
    (work / "jobs.json").write_text(json.dumps(lines, ensure_ascii=False), encoding="utf-8")

    bridge = [uv, "run", "--no-project", "--python", "3.12", "--with", GATEWAY]
    subprocess.run([*bridge, "python", str(HERE / "gateway_bridge.py"), str(work)], check=True)

    OUTPUT.mkdir(parents=True, exist_ok=True)
    wanted = set()
    for kind in ("clean", "radio"):
        gains = []
        for line in lines:
            if "margin" in line:
                continue
            name = f"{line['name']}-{kind}"
            wanted.add(f"{name}.mp3")
            # Same loudness for every file, so that switching the effect does not change the volume.
            export(ffmpeg, work / f"{name}.wav", name, "loudnorm=I=-18:TP=-2:LRA=11")
            gains.append(rms(ffmpeg, OUTPUT / f"{name}.mp3") / rms(ffmpeg, work / f"{name}.wav"))
        # The labels all get the same gain, the usual one of a sentence. Setting the loudness of each one
        # would also move its background noise, and the joins would be heard.
        parts = [f"{line['name']}-{kind}" for line in lines if "margin" in line]
        if parts and kind == "radio":
            parts += ["ptt-press-radio", "ptt-release-radio"]
        for name in parts:
            wanted.add(f"{name}.mp3")
            export(ffmpeg, work / f"{name}.wav", name, f"volume={np.median(gains):.3f},alimiter=limit=0.8:level=0")
    for old in OUTPUT.glob("*.mp3"):
        if old.name not in wanted:
            print("Removing", old.name)
            old.unlink()
    print(f"{len(wanted)} files in {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
