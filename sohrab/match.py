"""Rules, and whether a message fits one."""

import re

from .text import LANGUAGES, language, normalize, prices

KINDS = ("text", "photo", "video", "voice", "audio", "gif", "sticker", "document", "poll", "link")
WORD_LISTS = ("any", "all", "none")
BEADS = 6
EMPTY = {
    "name": "",
    "enabled": True,
    "bead": 0,
    "chats": [],
    "senders": [],
    "any": [],
    "all": [],
    "none": [],
    "languages": [],
    "kinds": [],
    "price_min": None,
    "price_max": None,
    "deliver": "now",
}


class RuleError(ValueError):
    """What is wrong with a rule, as a code the panel translates."""


def words(value, limit=50) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise RuleError("bad_words")
    clean = list(dict.fromkeys(" ".join(v.split()) for v in value))
    clean = [v for v in clean if normalize(v).strip("* ")]
    if len(clean) > limit or any(len(v) > 100 for v in clean):
        raise RuleError("too_many_words")
    return clean


def clean_rule(data) -> dict:
    """Checks a rule from the panel or a command and fills in what is missing."""
    if not isinstance(data, dict):
        raise RuleError("bad_rule")
    rule = {**EMPTY, **{k: v for k, v in data.items() if k in EMPTY}}
    if not isinstance(rule["name"], str) or not 1 <= len(rule["name"].strip()) <= 60:
        raise RuleError("name")
    rule["name"] = " ".join(rule["name"].split())
    rule["enabled"] = rule["enabled"] is True
    if type(rule["bead"]) is not int or not 0 <= rule["bead"] < BEADS:
        raise RuleError("bad_rule")
    if not isinstance(rule["chats"], list) or not all(type(c) is int for c in rule["chats"]):
        raise RuleError("bad_rule")
    for key in WORD_LISTS:
        rule[key] = words(rule[key])
    rule["senders"] = [s.removeprefix("@").lower() for s in words(rule["senders"])]
    for key, allowed in (("languages", LANGUAGES), ("kinds", KINDS)):
        if not isinstance(rule[key], list) or not all(v in allowed for v in rule[key]):
            raise RuleError("bad_rule")
    for key in ("price_min", "price_max"):
        if rule[key] is not None and (type(rule[key]) is not int or not 0 <= rule[key] <= 10**15):
            raise RuleError("price")
    if None not in (rule["price_min"], rule["price_max"]) and rule["price_min"] > rule["price_max"]:
        raise RuleError("price")
    if rule["deliver"] not in ("now", "digest"):
        raise RuleError("bad_rule")
    if rule["senders"] and not rule["chats"]:
        raise RuleError("senders_need_chat")  # a sender is a filter inside a group, not a way to follow a person
    narrowing = ("chats", "any", "all", "languages", "kinds", "price_min", "price_max")
    if not any(rule[key] not in ([], None) for key in narrowing):
        raise RuleError("matches_everything")
    return rule


def has_word(text: str, word: str) -> bool:
    """Whole words; a star at either end leaves that end open: «تخفیف*» also finds «تخفیف‌دار»."""
    word = normalize(word)
    start = "" if word.startswith("*") else r"(?<!\w)"
    end = "" if word.endswith("*") else r"(?!\w)"
    return bool(re.search(start + re.escape(word.strip("* ")) + end, text))


def check(rule: dict, message: dict) -> dict[str, bool]:
    """Every condition the rule sets, and whether the message meets it."""
    text = normalize(message["text"])
    result = {}
    if rule["chats"]:
        result["chats"] = message["chat_id"] in rule["chats"]
    if rule["senders"]:
        names = (str(message.get("sender_id") or ""), (message.get("sender_username") or "").lower())
        result["senders"] = any(name and name in rule["senders"] for name in names)
    if rule["any"]:
        result["any"] = any(has_word(text, w) for w in rule["any"])
    if rule["all"]:
        result["all"] = all(has_word(text, w) for w in rule["all"])
    if rule["none"]:
        result["none"] = not any(has_word(text, w) for w in rule["none"])
    if rule["languages"]:
        result["languages"] = (language(message["text"]) or rule["languages"][0]) in rule["languages"]
    if rule["kinds"]:
        result["kinds"] = message["kind"] in rule["kinds"] or (
            "link" in rule["kinds"] and bool(message.get("has_link"))
        )
    if rule["price_min"] is not None or rule["price_max"] is not None:
        low, high = rule["price_min"] or 0, rule["price_max"]
        result["price"] = any(low <= p and (high is None or p <= high) for p in prices(message["text"]))
    return result


def matches(rule: dict, message: dict) -> bool:
    return rule["enabled"] and all(check(rule, message).values())
