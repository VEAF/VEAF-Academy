"""Les moteurs de reconnaissance, derrière une seule fonction : du son vers du texte."""

import os
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
from audio import RATE, Audio
from common import data_dir, load
from fetch import model_path

Transcribe = Callable[[Audio], str]


def hotwords() -> list[str]:
    """Les termes du glossaire, l'anglais d'abord : ni nombre, ni indicatif, ni valeur attendue."""
    glossary = load("glossary.json")
    return [*glossary["en"], *glossary["fr"]]


def build(name: str, *, threads: int, workers: int = 1, hot: bool = False) -> Transcribe:
    os.environ["HF_HUB_OFFLINE"] = "1"  # rien ne se télécharge pendant une mesure
    engine = load("models.json")["asr"][name]["engine"]
    path = model_path(name)
    if engine == "whisper":
        return _whisper(path, threads, workers, hot)
    return _sherpa(engine, path, threads, hot)


def _fitting(tokenizer: Any) -> str:
    """Les hotwords qui tiennent dans les 223 jetons de faster-whisper, qui coupe sans prévenir.

    Tout l'anglais tient ; du français, seulement les premiers termes du glossaire.
    """
    kept: list[str] = []
    for word in hotwords():
        line = " " + ", ".join([*kept, word])
        if len(tokenizer.encode(line, add_special_tokens=False).ids) > 223:
            break
        kept.append(word)
    print(f"hotwords : {len(kept)} termes sur {len(hotwords())}", flush=True)
    return ", ".join(kept)


def _whisper(path: Path, threads: int, workers: int, hot: bool) -> Transcribe:
    from faster_whisper import WhisperModel

    model = WhisperModel(
        str(path), device="cpu", compute_type="int8", cpu_threads=threads, num_workers=workers
    )
    words = _fitting(model.hf_tokenizer) if hot else None

    def transcribe(audio: Audio) -> str:
        # Mêmes réglages que Boarding Pass, l'app d'origine de l'essai, sauf la langue et les hotwords
        segments, _ = model.transcribe(
            audio,
            language="fr",
            beam_size=5,
            without_timestamps=True,
            condition_on_previous_text=False,
            vad_filter=True,
            hotwords=words,
        )
        return " ".join(s.text.strip() for s in segments).strip()

    return transcribe


def _sherpa(engine: str, path: Path, threads: int, hot: bool) -> Transcribe:
    import sherpa_onnx
    from faster_whisper.vad import get_speech_timestamps

    def file(name: str) -> str:
        return str(path / name)

    if engine == "canary":
        if hot:
            raise ValueError("canary ne prend pas de hotwords")
        recognizer = sherpa_onnx.OfflineRecognizer.from_nemo_canary(
            encoder=file("encoder.int8.onnx"),
            decoder=file("decoder.int8.onnx"),
            tokens=file("tokens.txt"),
            src_lang="fr",
            tgt_lang="fr",
            num_threads=threads,
        )
    else:
        extra = {}
        if hot:
            listing = data_dir() / "hotwords.txt"
            listing.write_text("\n".join(hotwords()) + "\n", encoding="utf-8")
            extra = {
                "decoding_method": "modified_beam_search",
                "hotwords_file": str(listing),
                "modeling_unit": "bpe",
                "bpe_vocab": file("bpe.vocab"),
            }
        recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
            encoder=file("encoder.int8.onnx"),
            decoder=file("decoder.int8.onnx"),
            joiner=file("joiner.int8.onnx"),
            tokens=file("tokens.txt"),
            num_threads=threads,
            model_type="nemo_transducer",
            **extra,
        )

    def transcribe(audio: Audio) -> str:
        # Le même filtre de silence que Whisper, pour comparer à armes égales
        spans = get_speech_timestamps(audio)
        if not spans:
            return ""
        speech = np.concatenate([audio[s["start"] : s["end"]] for s in spans])
        stream = recognizer.create_stream()
        stream.accept_waveform(RATE, speech)
        recognizer.decode_stream(stream)
        return str(stream.result.text).strip()

    return transcribe
