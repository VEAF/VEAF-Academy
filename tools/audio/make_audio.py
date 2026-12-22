"""Makes the sounds of the app: one voice per role, each sentence with and without the radio effect.

Usage, from the root of the repository (needs uv, ffmpeg and Node.js):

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
import urllib.request
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = ROOT / ".cache" / "audio"
OUTPUT = ROOT / "public" / "audio"

# Pinned: the same command must give the same sounds in a year.
GATEWAY = "srs-gateway @ git+https://github.com/VEAF/VEAF-SRS-Gateway@7a1981f03d9dd8bffdf46f3ddeedb32d9923d015"
VOICES_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/fr/fr_FR"
# Licences: public/audio/LICENSE.md. Do not add a voice without checking its own.
VOICES = {
    "pilot": {"model": "fr_FR-upmc-medium", "path": "upmc/medium", "speaker": "pierre", "slowdown": 1.2},
    "tower": {"model": "fr_FR-siwis-medium", "path": "siwis/medium", "speaker": None, "slowdown": 1.0},
}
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


def fetch_voices() -> None:
    folder = CACHE / "voices"
    folder.mkdir(parents=True, exist_ok=True)
    for voice in VOICES.values():
        for suffix in (".onnx", ".onnx.json"):
            target = folder / f"{voice['model']}{suffix}"
            if target.is_file():
                continue
            print("Downloading", target.name)
            part = target.with_suffix(".part")
            with urllib.request.urlopen(f"{VOICES_URL}/{voice['path']}/{target.name}") as r, part.open("wb") as f:
                shutil.copyfileobj(r, f)
            part.replace(target)


def main() -> None:
    npm, ffmpeg, uv = (shutil.which(x) for x in ("npm", "ffmpeg", "uv"))
    if not (npm and ffmpeg and uv):
        sys.exit("npm, ffmpeg and uv must be in the PATH")
    work = CACHE / "work"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    fetch_voices()

    subprocess.run([npm, "run", "--silent", "audio:lines", "--", str(work / "lines.json")], cwd=ROOT, check=True)
    lines = json.loads((work / "lines.json").read_text(encoding="utf-8"))
    write_wav(work / "click-start.wav", click(start=True))
    write_wav(work / "click-end.wav", click(start=False))
    jobs = {"voices": VOICES, "voices_dir": str(CACHE / "voices"), "lines": lines}
    (work / "jobs.json").write_text(json.dumps(jobs, ensure_ascii=False), encoding="utf-8")

    bridge = [uv, "run", "--no-project", "--python", "3.12", "--with", GATEWAY]
    subprocess.run([*bridge, "python", str(HERE / "gateway_bridge.py"), str(work)], check=True)

    OUTPUT.mkdir(parents=True, exist_ok=True)
    wanted = set()
    for line in lines:
        for kind in ("clean", "radio"):
            name = f"{line['name']}-{kind}"
            wanted.add(f"{name}.mp3")
            # Same loudness for every file, so that switching the effect does not change the volume.
            subprocess.run(
                [ffmpeg, "-y", "-loglevel", "error", "-i", str(work / f"{name}.wav"),
                 "-af", "loudnorm=I=-18:TP=-2:LRA=11", "-ar", "24000", "-ac", "1",
                 "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
                 "-b:a", "48k", str(OUTPUT / f"{name}.mp3")],
                check=True,
            )  # fmt: skip
    for old in OUTPUT.glob("*.mp3"):
        if old.name not in wanted:
            print("Removing", old.name)
            old.unlink()
    print(f"{len(wanted)} files in {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
