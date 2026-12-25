"""Rules, found messages and settings in one SQLite file."""

import hashlib
import json
import sqlite3
from datetime import date, datetime, time, timedelta
from pathlib import Path

from .text import normalize, prices

FIRST = """
CREATE TABLE IF NOT EXISTS rules (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    message_id INTEGER NOT NULL,
    date INTEGER NOT NULL,
    data TEXT NOT NULL,
    search TEXT NOT NULL,
    due INTEGER,            -- when to send the alert; NULL once sent or muted
    UNIQUE (chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS hits_due ON hits (due) WHERE due IS NOT NULL;
CREATE TABLE IF NOT EXISTS hit_rules (
    hit_id INTEGER NOT NULL REFERENCES hits (id) ON DELETE CASCADE,
    rule_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    bead INTEGER NOT NULL,
    PRIMARY KEY (hit_id, rule_id)
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
# Each entry takes the database one version further; PRAGMA user_version counts the ones applied.
MIGRATIONS = (
    FIRST,  # IF NOT EXISTS: databases made before versions were counted say 0 too
    """
    ALTER TABLE hits ADD COLUMN read INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE hits ADD COLUMN saved INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE hits ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
    """,
    """
    ALTER TABLE hits ADD COLUMN copies INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE hits ADD COLUMN print TEXT;    -- equal for the same long text, to spot an ad posted again
    CREATE INDEX hits_print ON hits (print) WHERE print IS NOT NULL;
    """,
    "CREATE TABLE sessions (print TEXT PRIMARY KEY, expires INTEGER NOT NULL);",
)
# Kept beside the table, not as a migration, because not every SQLite has the trigram index.
INDEX = """
CREATE VIRTUAL TABLE IF NOT EXISTS found USING fts5 (search, content='hits', content_rowid='id', tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS found_add AFTER INSERT ON hits BEGIN
    INSERT INTO found (rowid, search) VALUES (new.id, new.search);
END;
CREATE TRIGGER IF NOT EXISTS found_drop AFTER DELETE ON hits BEGIN
    INSERT INTO found (found, rowid, search) VALUES ('delete', old.id, old.search);
END;
CREATE TRIGGER IF NOT EXISTS found_change AFTER UPDATE OF search ON hits BEGIN
    INSERT INTO found (found, rowid, search) VALUES ('delete', old.id, old.search);
    INSERT INTO found (rowid, search) VALUES (new.id, new.search);
END;
"""
SAME_AD_WITHIN = 86400
SAME_AD_LENGTH = 40  # shorter texts repeat without being the same thing
STATES = ("read", "saved", "archived")
VIEWS = {
    "inbox": "archived = 0",
    "unread": "archived = 0 AND read = 0",
    "saved": "saved = 1",
    "archived": "archived = 1",
    "all": "1",
}
DEFAULTS = {"quiet_from": None, "quiet_to": None, "digest_at": "21:00", "keep_days": 90, "paused_until": 0}


class Store:
    def __init__(self, path: Path | str):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute("PRAGMA journal_mode = WAL")
        self.migrate()
        self.indexed = self.index()
        self.version = 0  # grows with each change, so the panel knows when to read again

    def migrate(self) -> None:
        done = self.db.execute("PRAGMA user_version").fetchone()[0]
        for number, script in enumerate(MIGRATIONS[done:], done + 1):
            self.db.executescript(f"BEGIN;{script};PRAGMA user_version = {number};COMMIT;")

    def index(self) -> bool:
        """The search index, built on first use. Without it, search still works by reading every message."""
        try:
            fresh = not self.db.execute("SELECT 1 FROM sqlite_master WHERE name = 'found'").fetchone()
            self.db.executescript(INDEX)
            if fresh:
                with self.db:
                    self.db.execute("INSERT INTO found (found) VALUES ('rebuild')")
        except sqlite3.OperationalError:
            return False
        return True

    def close(self) -> None:
        self.db.close()

    def write(self, sql: str, values=()) -> sqlite3.Cursor:
        with self.db:
            cursor = self.db.execute(sql, values)
        self.version += 1
        return cursor

    def rules(self) -> list[dict]:
        return [{"id": r["id"], **json.loads(r["data"])} for r in self.db.execute("SELECT * FROM rules ORDER BY id")]

    def save_rule(self, rule: dict, rule_id: int | None = None) -> int | None:
        data = json.dumps(rule, ensure_ascii=False)
        if rule_id is None:
            return self.write("INSERT INTO rules (data) VALUES (?)", (data,)).lastrowid
        changed = self.write("UPDATE rules SET data = ? WHERE id = ?", (data, rule_id)).rowcount
        return rule_id if changed else None

    def delete_rule(self, rule_id: int) -> bool:
        return self.write("DELETE FROM rules WHERE id = ?", (rule_id,)).rowcount > 0

    def settings(self) -> dict:
        return DEFAULTS | {r["key"]: json.loads(r["value"]) for r in self.db.execute("SELECT * FROM settings")}

    def set(self, **values) -> None:
        for key, value in values.items():
            self.write("INSERT OR REPLACE INTO settings VALUES (?, ?)", (key, json.dumps(value)))

    def save_hit(self, message: dict, rules: list[dict], due: int | None) -> bool:
        """True for a new message. An edit of a known one updates its text and rules without a second alert."""
        place = (message["chat_id"], message["id"])
        data, search = json.dumps(message, ensure_ascii=False), normalize(f"{message['text']} {message['chat']}")
        with self.db:
            known = self.db.execute("SELECT id FROM hits WHERE chat_id = ? AND message_id = ?", place).fetchone()
            if known:
                hit_id = known["id"]
                self.db.execute("UPDATE hits SET data = ?, search = ? WHERE id = ?", (data, search, hit_id))
            else:
                text = normalize(message["text"])
                mark = hashlib.sha256(text.encode()).hexdigest() if len(text) >= SAME_AD_LENGTH else None
                first = mark and self.db.execute(
                    "SELECT id FROM hits WHERE print = ? AND date > ? AND archived = 0 ORDER BY id LIMIT 1",
                    (mark, message["date"] - SAME_AD_WITHIN),
                ).fetchone()
                if first:
                    self.db.execute("UPDATE hits SET copies = copies + 1 WHERE id = ?", (first["id"],))
                    due = None
                hit_id = self.db.execute(
                    "INSERT INTO hits (chat_id, message_id, date, data, search, due, print, archived)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (*place, message["date"], data, search, due, mark, int(bool(first))),
                ).lastrowid
            self.db.executemany(
                "INSERT OR IGNORE INTO hit_rules VALUES (?, ?, ?, ?)",
                [(hit_id, r["id"], r["name"], r["bead"]) for r in rules],
            )
        self.version += 1
        return not known

    def _hits(self, where: str, values: tuple, tail: str = "") -> list[dict]:
        rows = self.db.execute(f"SELECT * FROM hits WHERE {where} {tail}", values).fetchall()
        return [
            {
                "hit": row["id"],
                "copies": row["copies"],
                **{state: bool(row[state]) for state in STATES},
                **json.loads(row["data"]),
                "rules": [
                    {"id": r["rule_id"], "name": r["name"], "bead": r["bead"]}
                    for r in self.db.execute("SELECT * FROM hit_rules WHERE hit_id = ? ORDER BY rule_id", (row["id"],))
                ],
            }
            for row in rows
        ]

    def hits(self, query="", rule_id=None, before=None, limit=50, view="inbox") -> list[dict]:
        where, values = [VIEWS[view]], []
        words = normalize(query).split()
        if words and self.indexed and all(len(w) >= 3 for w in words):  # trigrams cannot find one or two letters
            where.append("id IN (SELECT rowid FROM found WHERE found MATCH ?)")
            values.append(" ".join('"' + w.replace('"', '""') + '"' for w in words))
        else:
            for word in words:
                where.append("instr(search, ?) > 0")
                values.append(word)
        if rule_id is not None:
            where.append("id IN (SELECT hit_id FROM hit_rules WHERE rule_id = ?)")
            values.append(rule_id)
        if before is not None:
            where.append("id < ?")
            values.append(before)
        return self._hits(" AND ".join(where), (*values, limit), "ORDER BY id DESC LIMIT ?")

    def mark(self, hit_ids: list[int], **states: bool) -> int:
        """Sets read, saved or archived; returns how many messages there were."""
        if not states or set(states) - set(STATES):
            raise ValueError(states)
        sets = ", ".join(f"{name} = ?" for name in states)
        with self.db:
            changed = self.db.executemany(
                f"UPDATE hits SET {sets} WHERE id = ?", [(*map(int, states.values()), i) for i in hit_ids]
            ).rowcount
        self.version += 1
        return changed

    def unread(self) -> int:
        return self.db.execute(f"SELECT count(*) FROM hits WHERE {VIEWS['unread']}").fetchone()[0]

    def due(self, now: int, limit=100) -> list[dict]:
        return self._hits("due <= ?", (now, limit), "ORDER BY date LIMIT ?")

    def waiting(self) -> int:
        return self.db.execute("SELECT count(*) FROM hits WHERE due IS NOT NULL").fetchone()[0]

    def stats(self, now: int, days: int) -> dict:
        """What was found in the last `days` days, by this computer's calendar."""
        today = date.fromtimestamp(now)
        per_day = {(today - timedelta(days=back)).isoformat(): 0 for back in reversed(range(days))}
        since = int(datetime.combine(today - timedelta(days=days - 1), time()).timestamp())
        recent = self._hits("date >= ?", (since,), "ORDER BY date")
        rules, chats, found_prices = {}, {}, []
        for hit in recent:
            day = date.fromtimestamp(hit["date"]).isoformat()
            if day in per_day:
                per_day[day] += 1
            chat = chats.setdefault(hit["chat_id"], {"chat_id": hit["chat_id"], "chat": hit["chat"], "count": 0})
            chat["count"] += 1
            price = next(iter(prices(hit["text"])), None)
            for r in hit["rules"]:
                rules.setdefault(r["id"], {**r, "count": 0})["count"] += 1
                if price:
                    found_prices.append({"date": hit["date"], "price": price, "rule_id": r["id"]})
        top = lambda items: sorted(items, key=lambda i: -i["count"])  # noqa: E731
        total, saved = self.db.execute("SELECT count(*), coalesce(sum(saved), 0) FROM hits").fetchone()
        return {
            "days": [{"date": d, "count": n} for d, n in per_day.items()],
            "rules": top(rules.values()),
            "chats": top(chats.values())[:10],
            "prices": found_prices[-500:],
            "total": total,
            "unread": self.unread(),
            "saved": saved,
        }

    def mark_sent(self, hit_ids: list[int]) -> None:
        with self.db:
            self.db.executemany("UPDATE hits SET due = NULL WHERE id = ?", [(i,) for i in hit_ids])
        self.version += 1

    def counts(self) -> dict[int, int]:
        return dict(self.db.execute("SELECT rule_id, count(*) FROM hit_rules GROUP BY rule_id").fetchall())

    def delete_older(self, date: int) -> int:
        return self.write("DELETE FROM hits WHERE date < ? AND due IS NULL AND saved = 0", (date,)).rowcount

    def delete_hits(self) -> None:
        self.write("DELETE FROM hits")
