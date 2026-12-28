"""Transcrit des séries d'enregistrements avec un modèle, et garde le texte brut.

    python run.py whisper-small                 toutes les séries, sans hotwords
    python run.py whisper-small --hot           avec le glossaire en hotwords
    python run.py whisper-small --series ninja  une seule série (un dossier de data/comms-asr/voix)

Les textes vont dans data/comms-asr/transcriptions/, hors de git. `report.py` les note.
Au plus 8 threads (4 phrases à la fois, 2 threads chacune) : la moitié du PC de l'essai.
La durée se mesure à part, avec bench.py.
"""

import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from audio import read_wav
from common import data_dir
from engines import build


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("--hot", action="store_true")
    parser.add_argument("--series", nargs="*")
    args = parser.parse_args()
    voices = data_dir() / "voix"
    series = args.series or sorted(d.name for d in voices.iterdir() if d.is_dir())
    config = args.model + ("+hot" if args.hot else "")
    transcribe = build(args.model, threads=2, workers=4, hot=args.hot)
    started = time.perf_counter()

    def heard(path: Path) -> str:
        return transcribe(read_wav(path))

    with ThreadPoolExecutor(4) as pool:
        for name in series:
            files = sorted((voices / name).glob("*.wav"))
            texts = dict(zip([f.stem for f in files], pool.map(heard, files), strict=True))
            out = data_dir() / "transcriptions" / name / f"{config}.json"
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(texts, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{config} : {len(series)} séries en {time.perf_counter() - started:.0f} s", flush=True)


if __name__ == "__main__":
    main()
