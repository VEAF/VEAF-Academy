import pytest
from common import load
from scoring import ear_key, score, tokenize


def number(text: str) -> str:
    return " ".join(t.text for t in tokenize(text) if t.kind == "number")


@pytest.mark.parametrize(
    ("text", "digits"),
    [
        ("treize", "13"),
        ("unité trois", "1 3"),
        ("mille treize", "1013"),
        ("trois mille", "3000"),
        ("3 mille 500", "3500"),
        ("deux mille cinq cents", "2500"),
        ("quatre-vingt-dix-huit", "98"),
        ("soixante et onze", "71"),
        ("trente et un", "31"),
        ("neuf cent quatre-vingt-dix-huit", "998"),
        ("zéro six zéro", "0 6 0"),
        ("dix-huit, vingt-huit mille", "18 28000"),
        ("zéro quatre, vingt", "0 4 20"),
    ],
)
def test_reads_french_numbers(text: str, digits: str) -> None:
    assert number(text) == digits


@pytest.mark.parametrize(
    ("value", "heard", "ok"),
    [
        ("13", "piste 13", True),
        ("13", "piste treize", True),
        ("13", "piste unité trois", True),
        ("13", "piste 1-3", True),
        ("13", "piste 30", False),
        ("13", "piste 113", False),
        ("060", "cap 060", True),
        ("060", "cap 0-6-0", True),
        ("060", "cap 60", False),
        ("3000", "3 000 pieds", True),
        ("3000", "3.000 pieds", True),
        ("3000", "3000 pieds", True),
        ("3000", "300 pieds", False),
        ("233.75", "233,75", True),
        ("233.75", "deux trois trois décimale sept cinq", True),
        ("233.75", "233 décimale 75", True),
        ("233.75", "23375", False),
        ("131.0", "131.000", True),
        ("131.0", "131 décimale 0", True),
        ("180 28", "bulls 180, 28", True),
        ("180 28", "bulls 180/28", True),
        ("180 28", "bulls 180.28", True),
        ("180 28", "bulls 180, 29", False),
    ],
)
def test_compares_numbers(value: str, heard: str, ok: bool) -> None:
    assert score({"text": "", "elements": [["nombre", value]]}, heard).exact == [ok]


@pytest.mark.parametrize(
    ("element", "heard", "exact", "ear"),
    [
        (["indicatif", "ninja 11"], "Ninja 1-1, vent arrière", True, True),
        (["indicatif", "ninja 11"], "Ninja, unité unité", True, True),
        (["indicatif", "ninja 11"], "Ninja 1", False, False),
        (["indicatif", "ninja 11"], "Ninja vent 11", False, False),
        (["indicatif", "batumi"], "Batoumi tour", True, True),
        (["en", "bullseye"], "bull's eye 120", True, True),
        (["en", "check-in"], "checkin", True, True),
        (["en", "splash"], "splache 3", False, True),
        (["en", "splash"], "place 3", False, False),
        (["fr", "vent arrière"], "vents arrières", True, True),
        (["fr", "QNH"], "Q N H 1013", True, True),
        (["fr", "point d'attente"], "au point d'attente", True, True),
    ],
)
def test_compares_words(element: list[str], heard: str, exact: bool, ear: bool) -> None:
    result = score({"text": "", "elements": [element]}, heard)
    assert (result.exact, result.ear) == ([exact], [ear])


def test_a_number_serves_once() -> None:
    phrase = {"text": "", "elements": [["nombre", "13"], ["nombre", "13"]]}
    assert score(phrase, "piste 13").exact == [True, False]


def test_counts_what_was_never_said() -> None:
    phrase = {"text": "Piste treize.", "elements": [["fr", "piste"], ["nombre", "13"]]}
    result = score(phrase, "Splash, piste 13, cap 270")
    assert sorted(result.new_terms) == ["cap", "splash"]
    assert result.new_numbers == 1
    # Un nombre remplacé est une erreur, pas une invention
    assert score(phrase, "piste 30").new_numbers == 0


def test_corpus_is_consistent() -> None:
    """Chaque phrase, lue telle quelle, obtient tous ses éléments et n'invente rien."""
    corpus = load("corpus.json")
    assert len({p["id"] for p in corpus}) == len(corpus)
    for phrase in corpus:
        result = score(phrase, phrase["text"])
        assert all(result.exact), (phrase["id"], phrase["elements"], result.exact)
        assert not result.new_terms and not result.new_numbers and not result.new_words
        if phrase["source"] == "témoin":
            assert not phrase["elements"]


def test_ear_key_keeps_different_words_apart() -> None:
    assert ear_key("splash") == ear_key("splache")
    assert ear_key("hot") != ear_key("cold")
    assert ear_key("bandit") != ear_key("bingo")
