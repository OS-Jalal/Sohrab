"""Rules, found messages and settings in one SQLite file."""

import json
import sqlite3
from pathlib import Path

from .text import normalize

SCHEMA = """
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
DEFAULTS = {"quiet_from": None, "quiet_to": None, "digest_at": "21:00", "keep_days": 90, "paused_until": 0}


class Store:
    def __init__(self, path: Path | str):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute("PRAGMA journal_mode = WAL")
        self.db.executescript(SCHEMA)
        self.version = 0  # grows with each change, so the panel knows when to read again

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
                hit_id = self.db.execute(
                    "INSERT INTO hits (chat_id, message_id, date, data, search, due) VALUES (?, ?, ?, ?, ?, ?)",
                    (*place, message["date"], data, search, due),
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
                **json.loads(row["data"]),
                "rules": [
                    {"id": r["rule_id"], "name": r["name"], "bead": r["bead"]}
                    for r in self.db.execute("SELECT * FROM hit_rules WHERE hit_id = ? ORDER BY rule_id", (row["id"],))
                ],
            }
            for row in rows
        ]

    def hits(self, query="", rule_id=None, before=None, limit=50) -> list[dict]:
        where, values = ["1"], []
        for word in normalize(query).split():
            where.append("instr(search, ?) > 0")
            values.append(word)
        if rule_id is not None:
            where.append("id IN (SELECT hit_id FROM hit_rules WHERE rule_id = ?)")
            values.append(rule_id)
        if before is not None:
            where.append("id < ?")
            values.append(before)
        return self._hits(" AND ".join(where), (*values, limit), "ORDER BY id DESC LIMIT ?")

    def due(self, now: int, limit=100) -> list[dict]:
        return self._hits("due <= ?", (now, limit), "ORDER BY date LIMIT ?")

    def waiting(self) -> int:
        return self.db.execute("SELECT count(*) FROM hits WHERE due IS NOT NULL").fetchone()[0]

    def mark_sent(self, hit_ids: list[int]) -> None:
        with self.db:
            self.db.executemany("UPDATE hits SET due = NULL WHERE id = ?", [(i,) for i in hit_ids])
        self.version += 1

    def counts(self) -> dict[int, int]:
        return dict(self.db.execute("SELECT rule_id, count(*) FROM hit_rules GROUP BY rule_id").fetchall())

    def delete_older(self, date: int) -> int:
        return self.write("DELETE FROM hits WHERE date < ? AND due IS NULL", (date,)).rowcount

    def delete_hits(self) -> None:
        self.write("DELETE FROM hits")
