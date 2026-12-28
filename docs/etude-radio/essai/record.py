"""Enregistre les phrases du corpus, une par une.

    python record.py --micros                  liste les micros
    python record.py --pilote ninja            commence, ou reprend où on s'était arrêté
    python record.py --pilote ninja --micro 3  avec un autre micro
    python record.py --pilote ninja --refaire atc-05 jtac-02

Rien n'est joué ni envoyé : chaque phrase devient un fichier WAV sur ce PC, et rien d'autre.
Dépendances : `pip install sounddevice numpy`.
"""

import argparse
import io
import re
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, Protocol

import numpy as np
from audio import Audio, write_wav
from common import data_dir, load


class Recorder(Protocol):
    rate: int

    def start(self) -> None: ...
    def stop(self) -> Audio: ...


class Microphone:
    """Le micro n'est ouvert qu'entre `start` et `stop`."""

    def __init__(self, device: int | None) -> None:
        import sounddevice

        self._sd = sounddevice
        self._device = device
        info = sounddevice.query_devices(device, "input")
        self.name = str(info["name"])
        self.rate = int(info["default_samplerate"])
        self._blocks: list[Audio] = []
        self._stream: Any = None

    def start(self) -> None:
        self._blocks = []
        self._stream = self._sd.InputStream(
            device=self._device,
            samplerate=self.rate,
            channels=1,
            dtype="float32",
            callback=lambda data, *_: self._blocks.append(data[:, 0].copy()),
        )
        self._stream.start()

    def stop(self) -> Audio:
        # La fin du dernier mot est encore en route quand on appuie sur Entrée
        time.sleep(0.25)
        self._stream.stop()
        self._stream.close()
        return np.concatenate(self._blocks) if self._blocks else np.zeros(0, np.float32)


def check(audio: Audio, rate: int) -> str:
    """Un défaut visible sans écouter, ou une chaîne vide."""
    if audio.size < rate * 0.7:
        return "Très court : la phrase a-t-elle été dite en entier ?"
    peak = float(np.abs(audio).max())
    if peak < 0.02:
        return "Presque muet : est-ce le bon micro ? (--micros pour les voir)"
    if np.mean(np.abs(audio) > 0.99) > 0.001:
        return "Trop fort : la voix sature, éloigne le micro."
    return ""


def session(
    phrases: list[dict[str, Any]],
    folder: Path,
    recorder: Recorder,
    ask: Callable[[str], str] = input,
    say: Callable[[str], None] = print,
    redo: bool = False,
) -> None:
    index = 0
    if not redo:  # reprise : première phrase sans fichier
        missing = [i for i, p in enumerate(phrases) if not (folder / f"{p['id']}.wav").exists()]
        if not missing:
            say(f"Tout est déjà enregistré dans {folder}")
            return
        index = missing[0]
    while index < len(phrases):
        phrase = phrases[index]
        path = folder / f"{phrase['id']}.wav"
        done = "  (déjà enregistrée)" if path.exists() and not redo else ""
        say(f"\n[{index + 1}/{len(phrases)}] {phrase['id']}{done}\n\n    {phrase['text']}\n")
        answer = ask("Entrée : enregistrer   p : précédente   s : suivante   q : quitter > ")
        match answer.strip().lower():
            case "q":
                break
            case "p":
                index = max(0, index - 1)
                continue
            case "s":
                index += 1
                continue
            case "":
                pass
            case _:
                continue
        recorder.start()
        try:
            ask("  ● Parle, puis Entrée pour arrêter > ")
        finally:
            audio = recorder.stop()
        warning = check(audio, recorder.rate)
        say(f"  {audio.size / recorder.rate:.1f} s. {warning}")
        if ask("Entrée : garder   r : recommencer > ").strip().lower() == "r":
            continue
        write_wav(path, audio, recorder.rate)
        index += 1
    count = sum((folder / f"{p['id']}.wav").exists() for p in phrases)
    say(f"\n{count} phrases enregistrées sur {len(phrases)}, dans {folder}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Enregistre les phrases du corpus.")
    parser.add_argument("--pilote", help="ton pseudonyme : lettres, chiffres et tirets")
    parser.add_argument("--micros", action="store_true", help="liste les micros et s'arrête")
    parser.add_argument("--micro", type=int, help="numéro du micro (défaut : celui de Windows)")
    parser.add_argument("--refaire", nargs="+", metavar="PHRASE", help="numéros à refaire")
    args = parser.parse_args()
    if isinstance(sys.stdout, io.TextIOWrapper):
        sys.stdout.reconfigure(errors="replace")  # sortie redirigée vers une vieille console

    if args.micros:
        import sounddevice

        for number, device in enumerate(sounddevice.query_devices()):
            if device["max_input_channels"]:
                mark = "*" if number == sounddevice.default.device[0] else " "
                api = sounddevice.query_hostapis(device["hostapi"])["name"]
                print(f"{mark} {number:3}  {device['name']}  ({api})")
        return
    if not args.pilote or not re.fullmatch(r"[a-z0-9-]{2,20}", args.pilote):
        sys.exit("Donne un pseudonyme en minuscules, par exemple : --pilote ninja")

    phrases = load("corpus.json")
    if args.refaire:
        known = {p["id"] for p in phrases}
        if unknown := set(args.refaire) - known:
            sys.exit(f"Phrases inconnues : {', '.join(sorted(unknown))}")
        phrases = [p for p in phrases if p["id"] in args.refaire]

    microphone = Microphone(args.micro)
    print(f"Micro : {microphone.name}, {microphone.rate} Hz")
    print("Parle comme sur la fréquence, à ton rythme normal. Dis la phrase telle qu'écrite.")
    try:
        session(
            phrases,
            data_dir() / "voix" / args.pilote,
            microphone,
            redo=bool(args.refaire),
        )
    except (KeyboardInterrupt, EOFError):
        print("\nArrêté. Relance la même commande pour reprendre.")


if __name__ == "__main__":
    main()
