"""Reading Persian and mixed text: spelling variants, language and prices.

panel/match.js is a port of this file and match.py; tests/cases.json runs against both.
"""

import re
import unicodedata

LETTERS = str.maketrans(
    {
        "ي": "ی",
        "ى": "ی",
        "ك": "ک",
        "ة": "ه",
        "ٱ": "ا",
        "٬": ",",
        "٫": ".",
        "\u200c": " ",  # half-space
        "\u200b": " ",
        "ـ": None,
        **{chr(0x06F0 + i): str(i) for i in range(10)},
        **{chr(0x0660 + i): str(i) for i in range(10)},
    }
)


def normalize(text: str) -> str:
    """One spelling for letters, digits, accents and half-spaces, so that equal words compare equal."""
    text = unicodedata.normalize("NFKD", text.translate(LETTERS)).translate(LETTERS).lower()
    text = "".join(c for c in text if unicodedata.category(c) not in ("Mn", "Cf"))
    return " ".join(text.split())


SCRIPTS = (
    ("ko", re.compile("[\uac00-\ud7a3]")),
    ("ja", re.compile("[\u3040-\u30ff]")),
    ("zh", re.compile("[\u4e00-\u9fff]")),
    ("ru", re.compile("[\u0400-\u04ff]")),
    ("arabic", re.compile("[\u0620-\u064a\u0671-\u06d3]")),
    ("latin", re.compile("[A-Za-z\u00c0-\u024f]")),
)


def bag(words: str) -> set[str]:
    return set(words.split())


PERSIAN = bag("از به که را این است با برای می در شد شده هست نیست های ها رو یه هم اگر اگه تا کرد کنید بود")
ARABIC = bag("فی علی الی هذا هذه التی الذی عن مع ان ما لا قد کان بعد کل هل او ثم")
LATIN = {
    "en": bag("the and is are of to in for you with this that on have not be it we"),
    "fr": bag("le les des et est une dans pour vous que qui avec sur pas je nous du"),
    "de": bag("der die das und ist nicht ein eine mit fur auf ich sie wir zu den von"),
    "es": bag("el los las es una para por con que no se del como pero muy y"),
    "it": bag("il gli che di e una per con non sono del della come ma si piu"),
}
LANGUAGES = ("fa", "en", "ar", "fr", "de", "es", "it", "ru", "zh", "ja", "ko")


def language(text: str) -> str | None:
    """A guess made from the script and common words. None when the text is too short to tell."""
    counts = {name: len(pattern.findall(text)) for name, pattern in SCRIPTS}
    if sum(counts.values()) < 3:
        return None
    if counts["ja"]:
        return "ja"  # Japanese mixes kana with Chinese characters
    script = max(counts, key=counts.get)
    if script not in ("arabic", "latin"):
        return script
    words = re.findall(r"[^\W\d_]+", normalize(text))
    if script == "arabic":
        fa = sum(w in PERSIAN for w in words) + 2 * len(re.findall("[پچژگ]", text))
        ar = sum(w in ARABIC or (w.startswith("ال") and len(w) > 4) for w in words) + text.count("ة")
        return "ar" if ar > fa else "fa"
    scores = {name: sum(w in common for w in words) for name, common in LATIN.items()}
    best = max(scores.values())
    leaders = [name for name, score in scores.items() if score == best]
    return leaders[0] if best and len(leaders) == 1 else None


SCALES = {"هزار": 10**3, "میلیون": 10**6, "ملیون": 10**6, "میلیارد": 10**9}
CURRENCIES = {"تومان": 1, "تومن": 1, "ریال": 0.1}
COUNTED = bag("نفر نفره عضو کیلومتر متر متری بازدید سال ساله تا دنبال کلمه قدم")


def number(token: str, scaled: bool) -> float | None:
    parts = re.split(r"[.,/]", token)
    if len(parts) == 1:
        return int(token)
    decimal_mark = "," not in token
    if len(parts) == 2 and (len(parts[1]) != 3 or (decimal_mark and scaled)):
        return float(".".join(parts))
    if len(parts[0]) <= 3 and all(len(p) == 3 for p in parts[1:]):
        return int("".join(parts))
    return None  # a date or a version, not an amount


def prices(text: str) -> list[int]:
    """Amounts in toman: «۲ میلیون و ۵۰۰ هزار تومان», «۱۰ تا ۱۵ میلیون», «15,000,000 ریال»."""
    tokens = re.findall(r"\d+(?:[.,/]\d+)*|[^\W\d_]+", normalize(text))
    get = lambda i: tokens[i] if i < len(tokens) else ""  # noqa: E731
    found, waiting, i = [], None, 0
    while i < len(tokens):
        if not tokens[i][0].isdigit():
            i, waiting = i + 1, None
            continue
        total, scale = 0.0, 0
        while True:
            step = SCALES.get(get(i + 1), 1)
            value = number(tokens[i], step > 1)
            total += (value or 0) * step
            i += 2 if step > 1 else 1
            first, scale = scale == 0, scale or step
            nested = SCALES.get(get(i + 2), 1)
            joined = get(i) == "و" and get(i + 1)[:1].isdigit() and 1 < nested < step
            if value is None or not joined:
                break
            i += 1
        if first and scale == 1 and value is not None and get(i) == "تا" and get(i + 1)[:1].isdigit():
            waiting, i = value, i + 1
            continue
        rate = CURRENCIES.get(get(i))
        counted = get(i) in COUNTED and not (get(i) == "تا" and get(i + 1)[:1].isdigit())
        if value is not None and (rate or (scale > 1 and not counted)):
            if waiting is not None:
                found.append(int(waiting * scale * (rate or 1)))
            found.append(int(total * (rate or 1)))
        waiting = None
    return found
