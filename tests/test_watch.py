from datetime import datetime

import pytest

from sohrab.watch import Watcher, alert_time

QUIET = {"quiet_from": "23:00", "quiet_to": "07:30", "digest_at": "21:00"}
LOUD = QUIET | {"quiet_from": None}


@pytest.mark.parametrize(
    "now, deliver, settings, expected",
    [
        ("2026-05-01 12:00", ["now"], QUIET, "2026-05-01 12:00"),
        ("2026-05-01 23:10", ["now"], QUIET, "2026-05-02 07:30"),
        ("2026-05-02 03:00", ["now"], QUIET, "2026-05-02 07:30"),
        ("2026-05-02 07:30", ["now"], QUIET, "2026-05-02 07:30"),
        ("2026-05-02 03:00", ["now"], LOUD, "2026-05-02 03:00"),
        ("2026-05-01 12:00", ["digest"], QUIET, "2026-05-01 21:00"),
        ("2026-05-01 22:00", ["digest"], QUIET, "2026-05-02 21:00"),
        ("2026-05-01 12:00", ["digest", "now"], QUIET, "2026-05-01 12:00"),
        ("2026-05-01 12:00", ["digest"], QUIET | {"digest_at": "23:30"}, "2026-05-02 07:30"),
    ],
)
def test_alert_time(now, deliver, settings, expected):
    when = alert_time(datetime.fromisoformat(now), [{"deliver": d} for d in deliver], settings)
    assert when == datetime.fromisoformat(expected)


@pytest.fixture
def watcher(store):
    return Watcher(store, now=lambda: 1_800_000_000)


def test_only_wanted_messages_are_saved(store, watcher, rule, message):
    store.save_rule(rule(any=["لپ تاپ"]))
    assert not watcher.see(message("سلام"))
    assert watcher.see(message("لپ‌تاپ", id=2))
    assert [h["id"] for h in store.hits()] == [2]
    assert len(watcher.recent) == 2  # the rest stays in memory to try rules on


def test_an_edit_updates_the_message_without_a_second_alert(store, watcher, rule, message):
    store.save_rule(rule(any=["لپ تاپ"]))
    watcher.see(message("لپ تاپ ۲۰ میلیون"))
    store.mark_sent([store.hits()[0]["hit"]])
    watcher.see(message("لپ تاپ ۱۸ میلیون"))
    assert [h["text"] for h in store.hits()] == ["لپ تاپ ۱۸ میلیون"]
    assert store.waiting() == 0
    assert len(watcher.recent) == 1


def test_two_rules_make_one_alert(store, watcher, rule, message):
    store.save_rule(rule(name="یک", any=["react"]))
    store.save_rule(rule(name="دو", any=["دورکاری"]))
    watcher.see(message("React دورکاری"))
    assert [r["name"] for r in store.due(1_800_000_000)[0]["rules"]] == ["یک", "دو"]


def test_paused_alerts_are_saved_but_not_sent(store, watcher, rule, message):
    store.save_rule(rule(any=["متن"]))
    store.set(paused_until=1_800_000_100)
    watcher.see(message())
    assert len(store.hits()) == 1 and store.waiting() == 0


def test_search_and_filters(store, watcher, rule, message):
    first = store.save_rule(rule(any=["کتاب"]))
    store.save_rule(rule(any=["گوشی"]))
    watcher.see(message("كتاب درسی ۱۲", id=1))
    watcher.see(message("گوشی", id=2))
    assert [h["id"] for h in store.hits("کتاب 12")] == [1]
    assert [h["id"] for h in store.hits("%")] == []
    assert [h["id"] for h in store.hits(rule_id=first)] == [1]
    assert [h["id"] for h in store.hits(limit=1)] == [2]
    assert [h["id"] for h in store.hits(before=store.hits(limit=1)[0]["hit"])] == [1]


def test_old_messages_are_removed_but_waiting_ones_stay(store, rule, message):
    late = Watcher(store, now=lambda: 1_800_000_000 + 91 * 86400)
    rule_id = store.save_rule(rule(any=["متن"]))
    old = [{**rule(any=["متن"]), "id": rule_id}]
    store.save_hit(message(id=1), old, None)
    store.save_hit(message(id=2), old, 1_800_000_000)
    assert late.clean() == 1
    assert [h["id"] for h in store.hits()] == [2]
    store.set(keep_days=0)
    assert late.clean() == 0
