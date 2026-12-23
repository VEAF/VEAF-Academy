"""Says each line with Qwen3-TTS, in the voice of its role.

`make_audio.py` runs it on its own, because it needs PyTorch and an NVIDIA graphics card.

The reference recordings, `voice-*.wav`, are synthetic too: Qwen3-TTS-12Hz-1.7B-VoiceDesign
invented the first two from these descriptions, with the seed 101. They copy nobody.

- Pilot: « Homme français d'environ 35 ans, voix grave et posée, accent français de Paris. Pilote privé
  qui parle à la radio : calme, net, débit régulier, articulation précise, sans émotion. »
- Tower: « Femme française d'environ 35 ans, voix nette de médium, accent français de France. Contrôleuse
  aérienne à la radio : ton professionnel, neutre, débit un peu rapide mais très bien articulé. »
- Other pilots: the voice of the pilot, higher, for a smaller and younger man:
  `ffmpeg -i voice-pilot.wav -af asetrate=24000*1.17,aresample=24000,atempo=0.9 -bitexact voice-other.wav`
"""

import json
import sys
from pathlib import Path

import soundfile
import torch
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

HERE = Path(__file__).resolve().parent
# Pinned: the same command must give the same sounds in a year.
MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"
REVISION = "fd4b254389122332181a7c3db7f27e918eec64e3"
# What each reference recording says.
REFERENCES = {
    "pilot": "Koutaïssi Tour, Foxtrot Bravo X-ray, vent arrière main gauche, piste zéro sept.",
    "other": "Koutaïssi Tour, Foxtrot Bravo X-ray, vent arrière main gauche, piste zéro sept.",
    "tower": "Foxtrot Bravo X-ray, piste zéro sept, autorisé atterrissage, vent zéro sept zéro degrés, huit nœuds.",
}


def main(jobs: Path, model_dir: Path, output: Path) -> None:
    if not torch.cuda.is_available():
        sys.exit("The voices need an NVIDIA graphics card")
    # In a plain folder: the shared cache needs symbolic links, which Windows often refuses.
    snapshot_download(MODEL, revision=REVISION, local_dir=model_dir)
    model = Qwen3TTSModel.from_pretrained(str(model_dir), device_map="cuda:0", dtype=torch.bfloat16)
    voices = {
        who: model.create_voice_clone_prompt(ref_audio=str(HERE / f"voice-{who}.wav"), ref_text=text)
        for who, text in REFERENCES.items()
    }
    for line in json.loads(jobs.read_text(encoding="utf-8")):
        torch.manual_seed(line["seed"])
        waves, rate = model.generate_voice_clone(
            text=line["spoken"], language="French", voice_clone_prompt=voices[line["who"]]
        )
        soundfile.write(output / f"{line['name']}-{line['seed']}.wav", waves[0], rate, subtype="PCM_16")
        print(f"{line['who']}: {line['spoken']}", flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(*(Path(a) for a in sys.argv[1:4]))
