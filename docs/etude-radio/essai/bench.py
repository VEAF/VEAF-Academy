"""Mesure la durée et la mémoire de chaque modèle, avec 2 threads, une phrase à la fois.

    python bench.py                             tous les modèles
    python bench.py whisper-small parakeet-v3   ceux-là
    python bench.py whisper-small+hot           avec les hotwords

Chaque modèle tourne dans son propre processus : sa mémoire ne compte que lui.
Rien d'autre de lourd ne doit tourner en même temps.
"""

import json
import os
import subprocess
import sys
import time
from pathlib import Path
from statistics import median

import psutil

THREADS = 2
SERIES = "synth-siwis"
# De 2 à 10 secondes, comme de vraies annonces
PHRASES = (
    "atc-03", "atc-09", "atc-16", "awacs-01", "awacs-05", "awacs-07", "jtac-04", "jtac-11",
)  # fmt: skip


def peak_memory() -> int:
    if sys.platform == "win32":
        return int(psutil.Process().memory_info().peak_wset)
    import resource

    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024


def measure(config: str) -> dict[str, object]:
    from audio import RATE, read_wav
    from common import data_dir
    from engines import build

    folder = data_dir() / "voix" / SERIES
    clips = [read_wav(folder / f"{p}.wav") for p in PHRASES]
    process = psutil.Process()
    before = process.memory_info().rss
    started = time.perf_counter()
    transcribe = build(config.removesuffix("+hot"), threads=THREADS, hot=config.endswith("+hot"))
    load_time = time.perf_counter() - started
    transcribe(clips[0])  # le premier appel charge aussi le filtre de silence
    durations: list[float] = []
    cpu = sum(process.cpu_times()[:2])
    wall = time.perf_counter()
    for clip in clips * 2:
        one = time.perf_counter()
        transcribe(clip)
        durations.append(time.perf_counter() - one)
    wall = time.perf_counter() - wall
    seconds = 2 * sum(c.size for c in clips) / RATE
    return {
        "modele": config,
        "chargement_s": round(load_time, 1),
        "mediane_s": round(median(durations), 2),
        "max_s": round(max(durations), 2),
        "fois_temps_reel": round(sum(durations) / seconds, 2),
        "coeurs_occupes": round((sum(process.cpu_times()[:2]) - cpu) / wall, 1),
        "memoire_avant_mo": round(before / 1e6),
        "memoire_max_mo": round(peak_memory() / 1e6),
    }


def main() -> None:
    from common import data_dir, load

    if sys.argv[1:2] == ["--un"]:
        print(json.dumps(measure(sys.argv[2])))
        return
    env = os.environ | {"OMP_NUM_THREADS": str(THREADS)}
    rows = []
    for config in sys.argv[1:] or list(load("models.json")["asr"]):
        done = subprocess.run(
            [sys.executable, str(Path(__file__)), "--un", config],
            capture_output=True, text=True, env=env, check=False,
        )  # fmt: skip
        if done.returncode:
            # Mémoire refusée, modèle absent : on le dit et on passe au suivant
            print(f"{config} : échec ({done.returncode})\n{done.stderr[-600:]}", flush=True)
            continue
        rows.append(json.loads(done.stdout.strip().splitlines()[-1]))
        print(rows[-1], flush=True)
    if not rows:
        sys.exit("Aucun modèle mesuré")
    out = data_dir() / "bench.json"
    out.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    print("\n| " + " | ".join(rows[0]) + " |\n" + "|---" * len(rows[0]) + "|")
    for row in rows:
        print("| " + " | ".join(map(str, row.values())) + " |")


if __name__ == "__main__":
    main()
