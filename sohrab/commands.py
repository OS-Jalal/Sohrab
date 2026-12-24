"""Commands typed in Saved Messages, for when the panel is out of reach."""

import io
import re

from .export import to_csv
from .match import BEADS, RuleError, clean_rule
from .store import Store
from .watch import Watcher

HELP = """دستورهای سهراب:
/rules فهرست قانون‌ها
/new نام: کلمه، کلمه، -کلمه‌ی ناخواسته
/on ۲ و /off ۲ روشن و خاموش کردن قانون ۲
/delete ۲ حذف قانون ۲
/find متن جستجو در پیام‌های پیدا شده
/pause ۳ قطع هشدارها تا ۳ ساعت
/resume وصل کردن هشدارها
/status وضعیت
/export فایل CSV پیام‌ها

شرط‌های بیشتر مثل گروه، فرستنده، زبان، نوع پیام و قیمت در پنل هستند."""
UNKNOWN = "این دستور را نمی‌شناسم. /help را بفرستید."


def number(text: str) -> int | None:
    return int(text) if re.fullmatch(r"\d{1,9}", text) else None  # int() reads Persian digits too


def new_rule(text: str, store: Store) -> str:
    name, colon, rest = text.partition(":")
    parts = [p.strip() for p in re.split("[،,]", rest) if p.strip()]
    if not colon or not parts:
        return "این‌طور بنویسید: /new لپ‌تاپ: لپتاپ، لپ تاپ، -خریدارم"
    try:
        rule = clean_rule(
            {
                "name": name,
                "bead": len(store.rules()) % BEADS,
                "any": [p for p in parts if not p.startswith("-")],
                "none": [p[1:] for p in parts if p.startswith("-")],
            }
        )
    except RuleError as error:
        reasons = {"name": "نام قانون باید ۱ تا ۶۰ حرف باشد.", "matches_everything": "دست‌کم یک کلمه‌ی خواسته بنویسید."}
        return reasons.get(str(error), "این قانون درست نیست.")
    return f"قانون {store.save_rule(rule)} ساخته شد: {rule['name']}"


def run_command(text: str, store: Store, watcher: Watcher, chats: list[dict]) -> tuple[str, io.BytesIO | None]:
    """The answer, and a file if there is one."""
    command, _, rest = text.strip().partition(" ")
    command, rest = command.lower(), rest.strip()
    if command in ("/help", "/start"):
        return HELP, None
    if command == "/new":
        return new_rule(rest, store), None
    if command == "/rules":
        counts = store.counts()
        lines = [
            f"{r['id']}. {r['name']} ({'روشن' if r['enabled'] else 'خاموش'}، {counts.get(r['id'], 0)} پیام)"
            for r in store.rules()
        ]
        return "\n".join(lines) or "هنوز قانونی ندارید. با /new یکی بسازید.", None
    if command in ("/on", "/off", "/delete"):
        rule = next((r for r in store.rules() if r["id"] == number(rest)), None)
        if not rule:
            return "شماره‌ی قانون را از /rules بردارید.", None
        if command == "/delete":
            store.delete_rule(rule["id"])
            return f"حذف شد: {rule['name']}", None
        store.save_rule({k: v for k, v in rule.items() if k != "id"} | {"enabled": command == "/on"}, rule["id"])
        return f"{'روشن' if command == '/on' else 'خاموش'} شد: {rule['name']}", None
    if command == "/find":
        hits = store.hits(rest, limit=10) if rest else []
        lines = [f"{h['chat']}: {h['text'][:120]}\n{h.get('link') or ''}".strip() for h in hits]
        return "نتیجه‌ها:\n\n" + "\n\n".join(lines) if lines else "چیزی پیدا نشد.", None
    if command == "/pause":
        hours = number(rest) if rest else 1
        if not hours or hours > 720:
            return "تعداد ساعت را بنویسید، مثلاً /pause 3", None
        store.set(paused_until=int(watcher.now()) + hours * 3600)
        return f"هشدارها تا {hours} ساعت قطع شد. پیام‌ها همچنان ذخیره می‌شوند.", None
    if command == "/resume":
        store.set(paused_until=0)
        return "هشدارها وصل شد.", None
    if command == "/status":
        rules = store.rules()
        active = sum(r["enabled"] for r in rules)
        paused = "\nهشدارها موقتاً قطع است." if store.settings()["paused_until"] > watcher.now() else ""
        return (
            f"{active} قانون روشن از {len(rules)}\n{len(chats)} گروه و کانال\n"
            f"{watcher.seen} پیام از زمان اجرا\n{store.waiting()} هشدار در صف{paused}"
        ), None
    if command == "/export":
        hits = store.hits(limit=10**6)
        return (f"{len(hits)} پیام", io.BytesIO(to_csv(hits))) if hits else ("هنوز پیامی پیدا نشده.", None)
    return UNKNOWN, None
