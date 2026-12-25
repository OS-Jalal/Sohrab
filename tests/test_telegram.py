import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from telethon import errors, types
from telethon.tl.custom import Message

from sohrab import telegram
from sohrab.commands import run_command
from sohrab.export import safe, to_csv
from sohrab.telegram import Listener, alert_messages, alert_text, message_data, parse_proxy, without_content
from sohrab.watch import Watcher

NOW = 1_800_000_000


def channel(**more):
    base = {"id": 5, "title": "کانال", "photo": types.ChatPhotoEmpty(), "date": None}
    return types.Channel(**base | more)


def raw(text="سلام", **more):
    date = datetime(2026, 5, 1, tzinfo=timezone.utc)
    return Message(id=9, peer_id=types.PeerChannel(5), date=date, message=text, **more)


class FakeClient:
    def __init__(self, error=None):
        self.sent, self.error = [], error

    async def send_message(self, to, text, **_):
        if self.error:
            raise self.error
        self.sent.append((to, text))

    async def send_file(self, to, file, caption):
        self.sent.append((to, caption, file.read()))


@pytest.fixture
def listener(store):
    listener = Listener(FakeClient(), store, Watcher(store, now=lambda: NOW), None, log=lambda _: None)
    listener.me = SimpleNamespace(id=1)
    return listener


def test_message_data():
    entity = types.MessageEntityUrl(0, 4)
    data = message_data(raw("t.me", entities=[entity], from_id=types.PeerUser(7)), channel(username="sample"))
    assert (data["chat_id"], data["sender_id"], data["kind"], data["has_link"]) == (-1000000000005, 7, "text", True)
    assert data["link"] == "https://t.me/sample/9"
    assert message_data(raw(), channel())["link"] == "https://t.me/c/5/9"
    assert message_data(raw(), types.Chat(5, "گروه", types.ChatPhotoEmpty(), 2, None, 1))["link"] is None


def test_protected_chats_are_not_copied(store, rule):
    data = message_data(raw("متن محرمانه"), channel(noforwards=True), reply=raw("پاسخ"))
    store.save_rule(rule(any=["محرمانه"]))
    Watcher(store, now=lambda: NOW).see(data, keep=without_content(data))
    saved = store.due(NOW)[0]
    assert "محرمانه" not in str(store.db.execute("SELECT data, search FROM hits").fetchone()[:])
    assert "پاسخ" not in alert_text(saved) and saved["link"] in alert_text(saved)


def test_alert_text_is_escaped(message):
    text = alert_text(message("<b>x</b> & y") | {"rules": [{"name": "<i>"}], "hit": 1})
    assert "&lt;b&gt;x&lt;/b&gt; &amp; y" in text and "&lt;i&gt;" in text


def test_many_alerts_are_packed(message):
    hits = [message("آ" * 5000, id=i) | {"rules": [{"name": "ق"}], "hit": i} for i in range(40)]
    packs = alert_messages(hits)
    assert 1 < len(packs) < 40
    assert all(len(text) <= telegram.LIMIT for text, _ in packs)
    assert [i for _, ids in packs for i in ids] == list(range(40))
    assert len(alert_messages(hits[:3])) == 3


def test_alerts_stay_in_the_queue_until_sent(listener, store, rule, message):
    store.save_rule(rule(any=["متن"]))
    listener.watcher.see(message())
    listener.client.error = ConnectionError()
    with pytest.raises(ConnectionError):
        asyncio.run(listener.deliver())
    assert store.waiting() == 1
    listener.client.error = None
    assert asyncio.run(listener.deliver()) == 1
    assert asyncio.run(listener.deliver()) == 0
    assert len(listener.client.sent) == 1


def test_bot_is_used_first_and_saved_messages_is_the_fallback(listener):
    listener.bot = FakeClient()
    asyncio.run(listener.send("یک"))
    assert listener.bot.sent and not listener.client.sent
    listener.bot.error = errors.UserIsBlockedError(None)
    asyncio.run(listener.send("دو"))
    assert listener.client.sent == [("me", "دو")]


def test_only_the_owner_gives_commands(listener, store, rule):
    store.save_rule(rule(any=["متن"]))
    asyncio.run(listener.on_command(SimpleNamespace(sender_id=2, raw_text="/delete 1")))
    assert len(store.rules()) == 1 and not listener.client.sent
    asyncio.run(listener.on_command(SimpleNamespace(sender_id=1, raw_text="/delete ۱")))
    assert not store.rules() and listener.client.sent


def test_private_chats_are_never_read(listener, store, rule):
    store.save_rule(rule(any=["متن"]))
    asyncio.run(listener.on_message(SimpleNamespace(is_private=True, message=SimpleNamespace(action=None))))
    assert listener.watcher.seen == 0


def test_commands(store, message):
    watcher = Watcher(store, now=lambda: NOW)
    say = lambda text: run_command(text, store, watcher, [])  # noqa: E731
    assert "ساخته شد" in say("/new لپ‌تاپ: لپ تاپ، -خریدارم")[0]
    assert store.rules()[0]["none"] == ["خریدارم"]
    assert "این‌طور" in say("/new بدون دو نقطه")[0]
    assert "دست‌کم" in say("/new x: -a")[0]
    say("/off ۱")
    assert not store.rules()[0]["enabled"]
    say("/on 1")
    watcher.see(message("لپ تاپ"))
    assert "لپ تاپ" in say("/find لپ‌تاپ")[0]
    assert say("/find لپ‌تاپ")[0][0] != "/"  # an answer must not read as a command
    say("/pause ۲")
    assert store.settings()["paused_until"] == NOW + 7200
    assert "قطع" in say("/status")[0]
    say("/resume")
    assert say("/export")[1].read().startswith(b"\xef\xbb\xbf")
    assert "نمی‌شناسم" in say("/what")[0]


@pytest.mark.parametrize("value", ["=1+1", "+1", "-1", "@x", " =1", "\t=1"])
def test_csv_cells_cannot_run_as_formulas(value):
    assert safe(value) == "'" + value


def test_csv_columns(message):
    text = to_csv([message("سلام") | {"rules": [{"name": "یک"}]}]).decode("utf-8-sig")
    assert text.splitlines()[0] == "date,rules,chat,sender,kind,text,link"


def test_proxy():
    assert parse_proxy("socks5://a:b%40@127.0.0.1:1080")["password"] == "b@"
    for bad in ("127.0.0.1:1080", "ftp://x:1", "socks5://x"):
        with pytest.raises(telegram.SohrabError):
            parse_proxy(bad)


def group_event(reply):
    async def chat():
        return channel(megagroup=True)

    async def sender():
        return None

    return SimpleNamespace(
        is_private=False, is_group=True, is_reply=True, message=raw("متن"),
        get_chat=chat, get_sender=sender, get_reply_message=reply,
    )  # fmt: skip


def test_a_failed_reply_lookup_keeps_the_message(listener):
    async def reply():
        raise errors.RPCError(None, "gone")

    asyncio.run(listener.on_message(group_event(reply)))
    assert listener.watcher.seen == 1 and "reply" not in listener.watcher.recent[0]


def test_delivery_survives_any_error(listener, monkeypatch):
    rounds = []

    async def deliver():
        rounds.append(1)
        if len(rounds) == 1:
            raise ValueError("unexpected")

    async def sleep(_):
        if len(rounds) >= 2:
            raise asyncio.CancelledError

    monkeypatch.setattr(listener, "deliver", deliver)
    monkeypatch.setattr(asyncio, "sleep", sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(listener.deliver_forever())
    assert len(rounds) == 2


def test_a_newly_joined_chat_appears(listener):
    async def dialogs():
        yield SimpleNamespace(id=-100, title="تازه", is_group=True, is_channel=False)

    listener.client.iter_dialogs = dialogs
    event = SimpleNamespace(user_joined=False, user_added=True, user_left=False, user_kicked=False, user_ids=[1])
    asyncio.run(listener.on_chat_action(event))
    assert listener.chats == [{"id": -100, "title": "تازه"}]
