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


def test_search_finds_short_and_long_words(store, message):
    store.save_hit(message("لپ‌تاپ با رم ۱۶ و ThinkPad", id=1), TAG, None)
    store.save_hit(message("میز چوبی", id=2), TAG, None)
    for query in ("رم", "۱۶", "تاپ", "thinkpad ۱۶", "thinkpad رم", 'a"b OR', "*"):
        found = [h["hit"] for h in store.hits(query)]
        assert found == ([] if query in ('a"b OR', "*") else [1]), query
    store.save_hit(message("صندلی", id=1), TAG, None)  # an edit is searched by its new words
    assert not store.hits("thinkpad") and store.hits("صندلی")
    store.delete_hits()
    assert not store.hits("صندلی")


AD = "فروش لپ‌تاپ لنوو تمیز با گارانتی، ۲۹ میلیون تومان، ارسال به همه‌ی شهرها"


def test_the_same_ad_in_two_chats_alerts_once(store, message):
    store.save_hit(message(AD, chat_id=-1), TAG, NOW)
    store.save_hit(message(AD.replace("‌", " "), chat_id=-2, date=NOW + 60), TAG, NOW + 60)
    assert [h["hit"] for h in store.due(NOW + 100)] == [1]
    assert [h["copies"] for h in store.hits()] == [1]
    assert [h["hit"] for h in store.hits(view="archived")] == [2]
    store.save_hit(message(AD, chat_id=-3, date=NOW + 90_000), TAG, NOW + 90_000)  # a day later it is news again
    assert len(store.hits()) == 2


def test_short_messages_are_never_duplicates(store, message):
    for chat in (-1, -2):
        store.save_hit(message("موجود شد", chat_id=chat), TAG, NOW)
    assert len(store.due(NOW)) == 2


def test_protected_messages_are_not_compared(store, message):
    for chat in (-1, -2):
        store.save_hit(message("", chat_id=chat, protected=True), TAG, NOW)
    assert len(store.due(NOW)) == 2


def test_an_ad_put_away_does_not_alert_again(store, message):
    store.save_hit(message(AD, chat_id=-1), TAG, NOW)
    store.mark([1], archived=True, read=True)
    store.save_hit(message(AD, chat_id=-2, date=NOW + 60), TAG, NOW + 60)
    assert [h["hit"] for h in store.due(NOW + 100)] == [1]
