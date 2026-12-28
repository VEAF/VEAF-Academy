"""Télécharge les modèles et les voix de models.json, à leur révision figée.

    python fetch.py                   tout
    python fetch.py whisper-small     un seul modèle

`whisper-small-fr` n'existe qu'au format PyTorch : sa conversion demande en plus
`pip install "transformers<5" torch`.
"""

import shutil
import sys
from pathlib import Path

from common import data_dir, load


def model_path(name: str) -> Path:
    spec = (load("models.json")["asr"] | load("models.json")["voices"])[name]
    root = data_dir() / "models" / name
    if spec.get("convert"):
        return root / "ct2"
    return root / spec["subdir"] if spec.get("subdir") else root


def fetch(name: str) -> None:
    from huggingface_hub import snapshot_download

    specs = load("models.json")
    spec = (specs["asr"] | specs["voices"])[name]
    root = data_dir() / "models" / name
    source = root / "pytorch" if spec.get("convert") else root
    snapshot_download(
        spec["repo"], revision=spec["revision"], allow_patterns=spec["files"], local_dir=source
    )
    if spec.get("convert") and not (root / "ct2" / "model.bin").exists():
        from ctranslate2.converters import TransformersConverter

        TransformersConverter(
            str(source), copy_files=["preprocessor_config.json"], low_cpu_mem_usage=True
        ).convert(str(root / "ct2"), quantization="int8", force=True)
        # Même vocabulaire que Whisper small ; sinon faster-whisper irait le chercher en ligne
        shutil.copy(model_path("whisper-small") / "tokenizer.json", root / "ct2")
    print(name, spec["license"], "->", root, flush=True)


if __name__ == "__main__":
    specs = load("models.json")
    for wanted in sys.argv[1:] or [*specs["voices"], *specs["asr"]]:
        fetch(wanted)
