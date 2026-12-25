import json
import sqlite3

from sohrab.store import Store

NOW = 1_800_000_000
TAG = [{"id": 1, "name": "ق", "bead": 0}]


def test_a_version_1_database_keeps_everything(tmp_path, message):
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript("""
        CREATE TABLE rules (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
        CREATE TABLE hits (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, message_id INTEGER NOT NULL,
            date INTEGER NOT NULL, data TEXT NOT NULL, search TEXT NOT NULL, due INTEGER, UNIQUE (chat_id, message_id));
        CREATE TABLE hit_rules (hit_id INTEGER NOT NULL REFERENCES hits (id) ON DELETE CASCADE,
            rule_id INTEGER NOT NULL, name TEXT NOT NULL, bead INTEGER NOT NULL, PRIMARY KEY (hit_id, rule_id));
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    """)
    old.execute("INSERT INTO rules (data) VALUES (?)", (json.dumps({"name": "قدیمی"}),))
    old.execute(
        "INSERT INTO hits (chat_id, message_id, date, data, search) VALUES (-1001, 1, ?, ?, ?)",
        (NOW, json.dumps(message("لپ تاپ")), "لپ تاپ گروه"),
    )
    old.execute("INSERT INTO hit_rules VALUES (1, 1, 'قدیمی', 0)")
    old.commit()
    old.close()
    store = Store(path)
    assert [r["name"] for r in store.rules()] == ["قدیمی"]
    (hit,) = store.hits("لپ تاپ")
    assert (hit["text"], hit["read"], hit["saved"], hit["archived"]) == ("لپ تاپ", False, False, False)
    store.close()
    Store(path).close()  # opening again changes nothing


def test_marking_and_views(store, message):
    for i in (1, 2, 3):
        store.save_hit(message(id=i), TAG, None)
    assert store.mark([1], read=True) == 1
    store.mark([2], saved=True)
    store.mark([3], archived=True)
    ids = lambda view: sorted(h["hit"] for h in store.hits(view=view))  # noqa: E731
    assert ids("inbox") == [1, 2]
    assert ids("unread") == [2]
    assert ids("saved") == [2]
    assert ids("archived") == [3]
    assert ids("all") == [1, 2, 3]
    assert store.unread() == 1


def test_saved_messages_are_not_cleaned(store, message):
    store.save_hit(message(id=1), TAG, None)
    store.save_hit(message(id=2), TAG, None)
    store.mark([1], saved=True)
    store.delete_older(NOW + 10)
    assert [h["hit"] for h in store.hits()] == [1]
