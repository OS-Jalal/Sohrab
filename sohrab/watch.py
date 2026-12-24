"""Decides which messages count and when their alerts go out. Knows nothing about Telegram."""

import time
from collections import deque
from datetime import datetime, timedelta

from .match import matches
from .store import Store

RECENT = 200


def clock(value: str) -> tuple[int, int]:
    hour, minute = value.split(":")
    return int(hour), int(minute)


def next_time(now: datetime, at: str) -> datetime:
    """The next moment the wall clock shows this time."""
    hour, minute = clock(at)
    moment = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return moment if moment > now else moment + timedelta(days=1)


def is_quiet(now: datetime, start: str | None, end: str | None) -> bool:
    if not start or not end or start == end:
        return False
    current = (now.hour, now.minute)
    if clock(start) < clock(end):
        return clock(start) <= current < clock(end)
    return current >= clock(start) or current < clock(end)


def alert_time(now: datetime, rules: list[dict], settings: dict) -> datetime:
    """Now, at the daily digest, or when the quiet hours end."""
    moment = now if any(r["deliver"] == "now" for r in rules) else next_time(now, settings["digest_at"])
    if is_quiet(moment, settings["quiet_from"], settings["quiet_to"]):
        moment = next_time(moment, settings["quiet_to"])
    return moment


class Watcher:
    def __init__(self, store: Store, now=time.time):
        self.store = store
        self.now = now
        self.recent = deque(maxlen=RECENT)  # kept in memory only, to try new rules on
        self.seen = 0

    def see(self, message: dict, keep: dict | None = None) -> list[dict]:
        """Records a message if a rule wants it, and returns those rules. `keep` is the version to save."""
        rules = [r for r in self.store.rules() if matches(r, message)]
        self.seen += 1
        same = next((m for m in self.recent if (m["chat_id"], m["id"]) == (message["chat_id"], message["id"])), None)
        if same:
            self.recent.remove(same)
        self.recent.append(message)
        if rules:
            settings, now = self.store.settings(), self.now()
            due = None
            if now >= settings["paused_until"]:
                due = int(alert_time(datetime.fromtimestamp(now), rules, settings).timestamp())
            self.store.save_hit(keep or message, rules, due)
        return rules

    def clean(self) -> int:
        days = self.store.settings()["keep_days"]
        return self.store.delete_older(int(self.now()) - days * 86400) if days else 0
