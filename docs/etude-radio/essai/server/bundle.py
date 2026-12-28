"""Prépare l'archive à envoyer au serveur : le script, le code utile et huit phrases enregistrées.

    python server/bundle.py      écrit data/comms-asr/bench-serveur.tar.gz

Sur le serveur : `tar xzf bench-serveur.tar.gz && bash bench-serveur/bench-serveur.sh`.
"""

import io
import sys
import tarfile
from importlib.metadata import version
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from bench import PHRASES, SERIES  # noqa: E402
from common import data_dir  # noqa: E402

CODE = ("common.py", "audio.py", "fetch.py", "engines.py", "bench.py", "models.json")
CODE += ("glossary.json",)
PACKAGES = ("faster-whisper", "sherpa-onnx", "psutil", "numpy")
MODELS = ("whisper-small", "canary-180m", "parakeet-v3", "whisper-medium")


def main() -> None:
    script = (HERE / "bench-serveur.sh").read_text(encoding="utf-8")
    # Les versions mesurées sur le PC : les mêmes chiffres se comparent
    script = script.replace("@PAQUETS@", " ".join(f"{p}=={version(p)}" for p in PACKAGES))
    script = script.replace("@MODELES@", " ".join(MODELS))
    out = data_dir() / "bench-serveur.tar.gz"
    with tarfile.open(out, "w:gz") as archive:
        content = script.replace("\r\n", "\n").encode()
        entry = tarfile.TarInfo("bench-serveur/bench-serveur.sh")
        entry.size, entry.mode = len(content), 0o755
        archive.addfile(entry, io.BytesIO(content))
        for name in CODE:
            archive.add(HERE.parent / name, f"bench-serveur/essai/{name}")
        for phrase in PHRASES:
            wav = data_dir() / "voix" / SERIES / f"{phrase}.wav"
            archive.add(wav, f"bench-serveur/essai/voix/{SERIES}/{phrase}.wav")
    print(out, f"{out.stat().st_size / 1e6:.1f} Mo")


if __name__ == "__main__":
    main()
