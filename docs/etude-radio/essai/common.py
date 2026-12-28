"""Chemins et fichiers partagés par les scripts de l'essai."""

import json
import os
import subprocess
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent


def data_dir() -> Path:
    """Dossier des données, hors de git : `data/comms-asr` du dépôt principal.

    Un worktree disparaît avec sa session : les enregistrements n'y sont donc jamais rangés.
    La variable COMMS_ASR_DATA impose un autre dossier.
    """
    if forced := os.environ.get("COMMS_ASR_DATA"):
        return Path(forced)
    try:
        git = subprocess.run(
            ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
            cwd=HERE,
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        return Path(git).parent / "data" / "comms-asr"
    except (OSError, subprocess.CalledProcessError):
        # Dossier copié seul, sans git (un autre pilote)
        return HERE / "data"


def load(name: str) -> Any:
    return json.loads((HERE / name).read_text(encoding="utf-8"))
