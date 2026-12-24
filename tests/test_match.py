import json
import shutil
import subprocess
from pathlib import Path

import pytest

from sohrab.match import RuleError, clean_rule, matches
from sohrab.text import language, normalize, prices

HERE = Path(__file__).parent
CASES = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("text, expected", CASES["normalize"])
def test_normalize(text, expected):
    assert normalize(text) == expected


@pytest.mark.parametrize("text, expected", CASES["language"])
def test_language(text, expected):
    assert language(text) == expected


@pytest.mark.parametrize("text, expected", CASES["prices"])
def test_prices(text, expected):
    assert prices(text) == expected


@pytest.mark.parametrize("conditions, text, expected", CASES["match"])
def test_match(conditions, text, expected, rule, message):
    assert matches(rule(**conditions), message(text)) is expected


def test_disabled_rule_never_matches(rule, message):
    assert not matches(rule(any=["متن"], enabled=False), message())


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_panel_matcher_gives_the_same_answers(rule, message):
    data = CASES | {"match": [[rule(**c), message(text), expected] for c, text, expected in CASES["match"]]}
    done = subprocess.run(
        ["node", str(HERE / "match_test.js")], input=json.dumps(data), capture_output=True, text=True, encoding="utf-8"
    )
    assert done.returncode == 0, done.stderr


@pytest.mark.parametrize(
    "data, code",
    [
        ({"name": " ", "any": ["a"]}, "name"),
        ({"name": "x"}, "matches_everything"),
        ({"name": "x", "none": ["a"]}, "matches_everything"),
        ({"name": "x", "any": ["*"]}, "matches_everything"),
        ({"name": "x", "any": "abc"}, "bad_words"),
        ({"name": "x", "any": ["a"], "senders": ["@someone"]}, "senders_need_chat"),
        ({"name": "x", "price_min": 5, "price_max": 2}, "price"),
        ({"name": "x", "any": ["a"], "chats": ["1"]}, "bad_rule"),
        ({"name": "x", "any": ["a"], "bead": 99}, "bad_rule"),
        ([], "bad_rule"),
    ],
)
def test_bad_rules_are_refused(data, code):
    with pytest.raises(RuleError, match=code):
        clean_rule(data)
