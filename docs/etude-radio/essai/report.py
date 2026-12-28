"""Note les transcriptions et écrit les tableaux en Markdown.

python report.py                       voix de synthèse
python report.py --series ninja tango  vraies voix : les séries nommées
python report.py --details whisper-small+hot   chaque erreur, pour comprendre
"""

import argparse
import json
from collections import Counter, defaultdict

from common import data_dir, load
from scoring import score

KINDS = ("nombre", "fr", "en", "indicatif")
TITLES = ("Nombres", "Termes français", "Termes anglais", "Indicatifs")


def percent(part: int, total: int) -> str:
    return f"{100 * part / total:.0f} %" if total else "–"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--series", nargs="+")
    parser.add_argument("--details", metavar="CONFIG")
    args = parser.parse_args()
    root = data_dir() / "transcriptions"
    corpus = {p["id"]: p for p in load("corpus.json")}
    groups = (
        {name: [name] for name in args.series} | {"ensemble": args.series}
        if args.series
        else {
            "voix propre": ["synth-siwis", "synth-pierre"],
            "voix radio": ["synth-siwis-radio", "synth-pierre-radio"],
        }
    )
    for title, series in groups.items():
        files: dict[str, list[dict[str, str]]] = defaultdict(list)
        for name in series:
            for file in sorted((root / name).glob("*.json")):
                files[file.stem].append(json.loads(file.read_text(encoding="utf-8")))
        if args.details:
            files = {args.details: files[args.details]}
        print(f"\n### {title}\n")
        header = [*TITLES, "Total", "Total, à l'oreille", "Termes jamais dits", "Nombres en trop"]
        print("| Modèle | " + " | ".join([*header, "Mots insérés"]) + " |")
        print("|---" * (len(header) + 2) + "|")
        for config, runs in files.items():
            good: Counter[str] = Counter()
            total: Counter[str] = Counter()
            ear = extra_numbers = words = 0
            terms: Counter[str] = Counter()
            for texts in runs:
                for phrase_id, heard in texts.items():
                    phrase = corpus[phrase_id]
                    result = score(phrase, heard)
                    for (kind, value), ok in zip(phrase["elements"], result.exact, strict=True):
                        total[kind] += 1
                        good[kind] += ok
                        if args.details and not ok:
                            print(f"{phrase_id}  {kind} « {value} »  ←  {heard}")
                    ear += sum(result.ear)
                    terms.update(result.new_terms)
                    extra_numbers += result.new_numbers
                    words += len(result.new_words)
            cells = [percent(good[k], total[k]) for k in KINDS]
            everything = sum(total.values())
            cells += [percent(sum(good.values()), everything), percent(ear, everything)]
            cells += [str(sum(terms.values())), str(extra_numbers), str(words)]
            print(f"| `{config}` | " + " | ".join(cells) + " |")
            if args.details:
                print("Termes jamais dits :", dict(terms))
    mute = sorted((root / "muet").glob("*.json"))
    if mute and not args.series:
        print("\n### Sans parole (silence, souffle, souffle radio)\n")
        for file in mute:
            invented = {k: v for k, v in json.loads(file.read_text("utf-8")).items() if v}
            print(f"- `{file.stem}` : {invented or 'rien'}")


if __name__ == "__main__":
    main()
