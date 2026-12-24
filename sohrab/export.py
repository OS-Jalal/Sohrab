"""Found messages as CSV or JSON."""

import csv
import io
import json
from datetime import datetime, timezone

COLUMNS = ("date", "rules", "chat", "sender", "kind", "text", "link")


def rows(hits: list[dict]) -> list[dict]:
    return [
        {
            "date": datetime.fromtimestamp(h["date"], timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "rules": "، ".join(r["name"] for r in h["rules"]),
            **{key: h.get(key) or "" for key in ("chat", "sender", "kind", "text", "link")},
        }
        for h in hits
    ]


def safe(value: str) -> str:
    """Spreadsheets run cells that start like a formula, and these texts were written by strangers."""
    return "'" + value if value.lstrip()[:1] in ("=", "+", "-", "@") or value[:1] in ("\t", "\r") else value


def to_csv(hits: list[dict]) -> bytes:
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(COLUMNS)
    writer.writerows([safe(row[c]) for c in COLUMNS] for row in rows(hits))
    return out.getvalue().encode("utf-8-sig")  # the mark makes Excel read Persian correctly


def to_json(hits: list[dict]) -> bytes:
    return json.dumps(rows(hits), ensure_ascii=False, indent=1).encode()
