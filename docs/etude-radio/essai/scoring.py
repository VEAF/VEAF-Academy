"""Note une transcription par éléments : nombre, terme français, terme anglais, indicatif.

Les règles ont été écrites avant de lire la moindre transcription. Deux ajouts depuis, valables
pour tous les modèles : « décimales » au pluriel, et « unity » pour « unité ».

- Un nombre se compare en chiffres : « 13 », « treize » et « unité trois » se valent, comme
  « 3 000 » et « trois mille ». « Zéro six zéro » vaut « 060 », pas « 60 ».
- Un terme ou un indicatif se compare sans accents, sans espaces ni marque du pluriel.
- `ear` accepte en plus une graphie qui se prononce pareil en français (« splache » pour
  « splash ») : ce qu'une app pourrait rattraper avec un dictionnaire. Jamais pour un nombre.
"""

import re
import unicodedata
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from functools import cache
from typing import Any

from common import load

_UNIT_WORDS = (
    "zero un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize"
)
UNITS = {w: i for i, w in enumerate(_UNIT_WORDS.split())}
TENS = {"vingt": 20, "trente": 30, "quarante": 40, "cinquante": 50, "soixante": 60}
DIGITS = {**{w: n for w, n in UNITS.items() if n < 10}, "unite": 1, "une": 1}
DECIMAL = {"decimale", "decimales", "decimal", "virgule", "point"}


@dataclass
class Token:
    """Un mot, un nombre, une décimale ou une pause (virgule, point)."""

    kind: str  # word, number, decimal, pause
    text: str
    alt: str | None = None  # autre lecture : « 3.000 » vaut 3.000 ou 3000
    weak: bool = False  # « un », « une » : article ou nombre
    used: bool = False


def plain(text: str) -> str:
    text = text.lower().replace("œ", "oe").replace("’", "'")
    text = unicodedata.normalize("NFD", text)
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def raw_tokens(text: str) -> list[str]:
    return re.findall(r"\d+(?:[.,]\d+)*|[a-z]+|[,;:.!?…]", plain(text))


def _below_100(words: list[str], i: int) -> tuple[int, int] | None:
    def at(k: int) -> str:
        return words[k] if k < len(words) else ""

    w = at(i)
    if w in ("quatre",) and at(i + 1) in ("vingt", "vingts"):
        small = UNITS.get(at(i + 2), 0)
        if 0 < small < 10 or 10 <= small <= 16:
            if small == 10 and UNITS.get(at(i + 3), 0) in (7, 8, 9):
                return 90 + UNITS[at(i + 3)], i + 4
            return 80 + small, i + 3
        return 80, i + 2
    if w in TENS:
        base, j = TENS[w], i + 1
        if at(j) == "et" and at(j + 1) in ("un", "une", "onze", "unite"):
            return base + UNITS.get(at(j + 1), 1), j + 2
        small = UNITS.get(at(j), 0)
        if 0 < small < 10:
            return base + small, j + 1
        if base == 60 and 10 <= small <= 16:
            if small == 10 and UNITS.get(at(j + 1), 0) in (7, 8, 9):
                return 70 + UNITS[at(j + 1)], j + 2
            return 60 + small, j + 1
        return base, j
    if w == "dix" and UNITS.get(at(i + 1), 0) in (7, 8, 9):
        return 10 + UNITS[at(i + 1)], i + 2
    if w in UNITS:
        return UNITS[w], i + 1
    return None


def _plain_int(word: str, limit: int) -> int | None:
    """Un nombre écrit en chiffres, sans zéro de tête : « 3 mille 500 »."""
    if word.isdigit() and not word.startswith("0") and int(word) < limit:
        return int(word)
    return None


def _below_1000(words: list[str], i: int) -> tuple[int, int] | None:
    def at(k: int) -> str:
        return words[k] if k < len(words) else ""

    def rest(base: int, j: int) -> tuple[int, int]:
        tail = _below_100(words, j)
        return (base + tail[0], tail[1]) if tail and tail[0] else (base, j)

    if at(i) in ("cent", "cents"):
        return rest(100, i + 1)
    head = UNITS.get(at(i)) or _plain_int(at(i), 10)
    if head and 1 < head < 10 and at(i + 1) in ("cent", "cents"):
        return rest(100 * head, i + 2)
    return _below_100(words, i)


def cardinal(words: list[str], i: int) -> tuple[int, int] | None:
    """Lit le plus long nombre en mots à partir de `i` : (valeur, position suivante)."""
    if words[i] in ("mille", "milles"):
        head: tuple[int, int] | None = (1, i)
    else:
        head = _below_1000(words, i)
        if head is None and (value := _plain_int(words[i], 1000)) is not None:
            head = (value, i + 1)
            if i + 1 >= len(words) or words[i + 1] not in ("mille", "milles"):
                return None
    if head is None or head[1] >= len(words) or words[head[1]] not in ("mille", "milles"):
        return head
    if head[0] == 0:
        return head
    base, j = head[0] * 1000, head[1] + 1
    if j < len(words):
        tail = _below_1000(words, j)
        if tail is None and (value := _plain_int(words[j], 1000)) is not None and value >= 100:
            tail = (value, j + 1)
        if tail and tail[0]:
            return base + tail[0], tail[1]
    return base, j


def tokenize(text: str) -> list[Token]:
    words = raw_tokens(text)
    tokens: list[Token] = []
    i = 0
    while i < len(words):
        w = words[i]
        found = cardinal(words, i)
        if found and w not in ("un", "une"):
            tokens.append(Token("number", str(found[0])))
            i = found[1]
            continue
        if w in ("unite", "unites", "unity", "zeros"):
            tokens.append(Token("number", "0" if w == "zeros" else "1"))
        elif w in ("un", "une"):
            tokens.append(Token("number", "1", weak=True))
        elif w[0].isdigit():
            value = w.replace(",", ".")
            thousands = re.fullmatch(r"\d{1,3}(\.\d{3})+", value)
            if value.count(".") > 1:
                value = value.replace(".", "")
            tokens.append(Token("number", value, value.replace(".", "") if thousands else None))
        elif w in DECIMAL and tokens and tokens[-1].kind == "number":
            tokens.append(Token("decimal", w))
        elif w in ",;:.!?…":
            tokens.append(Token("pause", w))
        else:
            tokens.append(Token("word", w))
        i += 1
    # Une « décimale » que ne suit aucun nombre est un mot (« piste 13, point d'attente »)
    for k, token in enumerate(tokens):
        if token.kind == "decimal" and not (k + 1 < len(tokens) and tokens[k + 1].kind == "number"):
            token.kind = "word"
    return tokens


def _canonical(number: str) -> str:
    return number.rstrip("0").rstrip(".") if "." in number else number


def _same_number(heard: str, value: str) -> bool:
    if "." in value:
        return _canonical(heard) == _canonical(value)
    return heard.replace(".", "") == value.replace(" ", "")


def find_number(tokens: list[Token], value: str, start: int = 0) -> list[int] | None:
    """Positions des nombres qui, mis bout à bout, donnent `value`."""
    for i in range(start, len(tokens)):
        if tokens[i].kind != "number" or tokens[i].used:
            continue
        readings, spots = [""], []
        for j in range(i, len(tokens)):
            token = tokens[j]
            if token.kind == "pause":
                continue
            if token.kind == "word" or token.used:
                break
            spots.append(j)
            if token.kind == "decimal":
                readings = [r + "." for r in readings]
                continue
            readings = [r + t for r in readings for t in (token.text, token.alt) if t]
            if any(_same_number(r, value) for r in readings):
                return spots
            if len(readings[0]) > len(value) + 6:
                break
    return None


def stem(word: str) -> str:
    return word[:-1] if len(word) > 3 and word.endswith("s") else word


@cache
def ear_key(word: str) -> str:
    """Clé grossière de prononciation française : deux graphies de même clé se disent pareil."""
    w = plain(word)
    for pattern, sound in (
        (r"sch|sh|ch", "S"), (r"ph", "f"), (r"qu|ck|k|c(?![eiy])", "k"), (r"c(?=[eiy])", "s"),
        (r"x", "ks"), (r"eau|au", "o"), (r"ou|oo|w", "u"), (r"ai|ei|ay|ey", "e"), (r"y", "i"),
        (r"h", ""), (r"z", "s"), (r"(.)\1+", r"\1"), (r"(?<=.)[est]+$", ""),
    ):  # fmt: skip
        w = re.sub(pattern, sound, w)
    return w


def find_words(
    tokens: list[Token], term: str, variants: list[str], start: int = 0, ear: bool = False
) -> list[int] | None:
    """Positions des mots qui forment `term`, écrit en un ou plusieurs mots."""

    def keys(words: list[str]) -> set[str]:
        joined = "".join(stem(w) for w in words)
        return {joined, "~" + ear_key(joined)} if ear else {joined}

    wanted: set[str] = set()
    for variant in (term, *variants):
        wanted |= keys(re.findall(r"[a-z]+", plain(variant)))
    for i in range(start, len(tokens)):
        words: list[str] = []
        spots: list[int] = []
        for j in range(i, min(len(tokens), i + 6)):
            token = tokens[j]
            if token.kind == "pause" and words:
                continue
            if token.kind != "word" or token.used:
                break
            words.append(token.text)
            spots.append(j)
            if keys(words) & wanted:
                return spots
    return None


GLOSSARY: dict[str, dict[str, list[str]]] = {
    k: v for k, v in load("glossary.json").items() if k != "_"
}


def find_element(
    tokens: list[Token], kind: str, value: str, start: int = 0, ear: bool = False
) -> list[int] | None:
    if kind == "nombre":
        return find_number(tokens, value, start)
    if kind != "indicatif":
        return find_words(tokens, value, GLOSSARY[kind][value], start, ear)
    # Indicatif : le nom, suivi aussitôt de son numéro
    name, _, number = value.partition(" ") if value[-1].isdigit() else (value, "", "")
    while (spots := find_words(tokens, name, GLOSSARY[kind][name], start, ear)) is not None:
        if not number:
            return spots
        after = spots[-1] + 1
        while after < len(tokens) and tokens[after].kind == "pause":
            after += 1
        digits = find_number(tokens, number, after)
        if digits and digits[0] == after:
            return spots + digits
        start = spots[0] + 1
    return None


@dataclass
class Score:
    exact: list[bool] = field(default_factory=list)
    ear: list[bool] = field(default_factory=list)
    new_terms: list[str] = field(default_factory=list)  # termes du glossaire jamais dits
    new_numbers: int = 0  # nombres en trop, au-delà des nombres attendus et ratés
    new_words: list[str] = field(default_factory=list)  # mots insérés


def _match(tokens: list[Token], elements: list[list[str]], ear: bool) -> list[bool]:
    result, position = [], 0
    for kind, value in elements:
        spots = find_element(tokens, kind, value, position, ear) or find_element(
            tokens, kind, value, 0, ear
        )
        result.append(spots is not None)
        for spot in spots or []:
            tokens[spot].used = True
        if spots:
            position = max(spots) + 1
    return result


def terms_in(text: str) -> dict[str, int]:
    """Nombre d'apparitions de chaque terme du glossaire, les plus longs d'abord."""
    tokens = tokenize(text)
    counts: dict[str, int] = {}
    terms = [(t, v) for kind in ("fr", "en") for t, v in GLOSSARY[kind].items()]
    for term, variants in sorted(terms, key=lambda item: -len(item[0])):
        while (spots := find_words(tokens, term, variants)) is not None:
            counts[term] = counts.get(term, 0) + 1
            for spot in spots:
                tokens[spot].used = True
    return counts


def score(phrase: dict[str, Any], heard: str) -> Score:
    elements = phrase["elements"]
    tokens = tokenize(heard)
    exact = _match(tokens, elements, ear=False)
    result = Score(exact=exact, ear=_match(tokenize(heard), elements, ear=True))
    said = terms_in(phrase["text"])
    for term, count in terms_in(heard).items():
        result.new_terms += [term] * max(0, count - said.get(term, 0))

    # Une suite de nombres non attribuée remplace un nombre raté ; au-delà, elle est inventée.
    # Les nombres dits mais hors des éléments (« deux F seize ») sont décomptés aussi.
    def runs(items: list[Token]) -> int:
        kinds = [t.kind == "number" and not t.used and not t.weak for t in items]
        return sum(now and not before for before, now in zip([False, *kinds], kinds, strict=False))

    said_tokens = tokenize(phrase["text"])
    _match(said_tokens, elements, ear=False)
    missed = sum(
        not ok and (kind == "nombre" or value[-1].isdigit())
        for ok, (kind, value) in zip(exact, elements, strict=True)
    )
    result.new_numbers = max(0, runs(tokens) - runs(said_tokens) - missed)

    said_words = [t.text for t in tokenize(phrase["text"]) if t.kind == "word"]
    heard_words = [t.text for t in tokenize(heard) if t.kind == "word"]
    for op, _, _, a, b in SequenceMatcher(None, said_words, heard_words, False).get_opcodes():
        if op == "insert":
            result.new_words += heard_words[a:b]
    return result
