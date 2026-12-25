"""Everything that talks to Telegram: signing in, listening, alerts and commands."""

import asyncio
import os
import re
from html import escape
from pathlib import Path
from urllib.parse import unquote, urlsplit

from telethon import TelegramClient, errors, events, types, utils

from .commands import run_command
from .store import Store
from .watch import Watcher

KINDS = ("photo", "voice", "audio", "gif", "sticker", "video", "poll", "document")  # a GIF is also a video
LIMIT = 4000  # Telegram allows 4096 characters in a message


class SohrabError(Exception):
    """A problem to show to the user as it is."""


def home() -> Path:
    """Holds the session, which signs in as you, and the database."""
    folder = Path(os.environ.get("SOHRAB_HOME") or Path.home() / ".sohrab")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    return folder


def parse_proxy(value: str | None) -> dict | None:
    """Reads socks5://user:password@host:port (or socks4, http)."""
    if not value:
        return None
    parts = urlsplit(value)
    try:
        port = parts.port
    except ValueError:
        port = None
    if parts.scheme not in ("socks5", "socks4", "http") or not parts.hostname or not port:
        raise SohrabError("The proxy must look like socks5://127.0.0.1:1080")
    proxy = {"proxy_type": parts.scheme, "addr": parts.hostname, "port": port, "rdns": True}
    if parts.username:
        proxy.update(username=unquote(parts.username), password=unquote(parts.password or ""))
    return proxy


def make_client(name: str, proxy: str | None = None, **options) -> TelegramClient:
    api_id, api_hash = os.environ.get("TG_API_ID", ""), os.environ.get("TG_API_HASH", "")
    if not api_id.isdecimal() or not api_hash:
        raise SohrabError("Set TG_API_ID and TG_API_HASH first. Get them from https://my.telegram.org/apps")
    return TelegramClient(
        home() / name, int(api_id), api_hash, proxy=parse_proxy(proxy or os.environ.get("TG_PROXY")), **options
    )


def message_link(chat, message_id: int) -> str | None:
    if getattr(chat, "username", None):
        return f"https://t.me/{chat.username}/{message_id}"
    if isinstance(chat, types.Channel):
        return f"https://t.me/c/{chat.id}/{message_id}"  # opens only for members
    return None


def message_data(message, chat, sender=None, reply=None) -> dict:
    """The parts of a message the rules and the panel use, as plain JSON values."""
    protected = bool(getattr(chat, "noforwards", False) or message.noforwards)
    entities = message.entities or []
    data = {
        "id": message.id,
        "chat_id": utils.get_peer_id(chat),
        "chat": getattr(chat, "title", None) or "?",
        "date": int(message.date.timestamp()),
        "sender_id": message.sender_id,
        "sender": message.post_author or (utils.get_display_name(sender) if sender else None),
        "sender_username": getattr(sender, "username", None),
        "text": message.raw_text or "",
        "kind": next((k for k in KINDS if getattr(message, k, None)), "text"),
        "has_link": any(isinstance(e, types.MessageEntityUrl | types.MessageEntityTextUrl) for e in entities),
        "link": message_link(chat, message.id),
        "protected": protected,
    }
    if reply and reply.raw_text and not protected:
        data["reply"] = reply.raw_text[:300]
    return data


def without_content(message: dict) -> dict:
    """Chats can forbid copying. Their messages are matched, but only a link to them is kept."""
    return {**message, "text": "", "reply": None} if message.get("protected") else message


def alert_text(hit: dict, limit: int = 1500) -> str:
    names = "، ".join(r["name"] for r in hit["rules"])
    source = escape(hit["chat"]) + (f"، {escape(hit['sender'])}" if hit.get("sender") else "")
    text = hit["text"].strip()
    text = text[:limit].rstrip() + "…" if len(text) > limit else text
    if hit.get("protected"):
        text = "این گروه اجازه‌ی کپی نمی‌دهد. متن را از لینک ببینید."
    lines = [f"🔹 <b>{escape(names)}</b>", source]
    if hit.get("reply"):
        lines.append(f"<blockquote>{escape(hit['reply'][:200])}</blockquote>")
    lines.append(escape(text) if text else "(بدون متن)")
    if hit.get("link"):
        lines.append(f'<a href="{escape(hit["link"])}">دیدن پیام</a>')
    return "\n".join(lines)


def alert_messages(hits: list[dict]) -> list[tuple[str, list[int]]]:
    """A few alerts go out one by one; many are packed together. Pairs of text and the hits in it."""
    if len(hits) <= 3:
        return [(alert_text(h), [h["hit"]]) for h in hits]
    packs, text, ids = [], f"<b>{len(hits)} پیام تازه</b>", []
    for hit in hits:
        part = alert_text(hit, 280)
        if ids and len(text) + len(part) + 2 > LIMIT:
            packs.append((text, ids))
            text, ids = "", []
        text = f"{text}\n\n{part}".strip()
        ids = [*ids, hit["hit"]]
    return [*packs, (text, ids)]


class Listener:
    def __init__(self, client: TelegramClient, store: Store, watcher: Watcher, bot: TelegramClient | None, log=print):
        self.client, self.store, self.watcher, self.bot, self.log = client, store, watcher, bot, log
        self.me = None
        self.chats: list[dict] = []

    async def start(self) -> None:
        self.me = await self.client.get_me()
        await self.load_chats()
        self.client.add_event_handler(self.on_message, events.NewMessage(incoming=True))
        self.client.add_event_handler(self.on_message, events.MessageEdited(incoming=True))
        self.client.add_event_handler(self.on_chat_action, events.ChatAction())
        # commands are read only from Saved Messages, so nobody else can give orders to this account
        self.client.add_event_handler(self.on_command, events.NewMessage(chats=self.me.id, pattern=r"/\w"))
        await self.client.catch_up()

    async def load_chats(self) -> None:
        self.chats = [
            {"id": d.id, "title": d.title} async for d in self.client.iter_dialogs() if d.is_group or d.is_channel
        ]
        self.store.version += 1

    async def on_message(self, event) -> None:
        if event.is_private or event.message.action:
            return
        try:
            chat = await event.get_chat()
            sender = await event.get_sender() if event.is_group else None
            message = message_data(event.message, chat, sender, await self._reply(event))
        except (ValueError, errors.RPCError) as error:
            self.log(f"A message could not be read: {type(error).__name__}")
            return
        self.watcher.see(message, keep=without_content(message))

    async def _reply(self, event):
        """The message answered to is only context: failing to fetch it must not lose the message itself."""
        if not event.is_reply:
            return None
        try:
            return await event.get_reply_message()
        except (ValueError, OSError, errors.RPCError) as error:
            self.log(f"A reply could not be read: {type(error).__name__}")
            return None

    async def on_chat_action(self, event) -> None:
        """Joining or leaving a group changes the list the panel offers."""
        moved = event.user_joined or event.user_added or event.user_left or event.user_kicked
        if moved and self.me.id in (event.user_ids or []):
            await self.load_chats()

    async def on_command(self, event) -> None:
        if event.sender_id != self.me.id:
            return
        answer, file = run_command(event.raw_text, self.store, self.watcher, self.chats)
        if file:
            file.name = "sohrab.csv"
            await self.client.send_file("me", file, caption=answer)
        else:
            await self.client.send_message("me", answer, link_preview=False)

    async def send(self, text: str) -> None:
        if self.bot:
            try:
                # a bot may address a user without an access hash
                owner = types.InputPeerUser(self.me.id, 0)
                await self.bot.send_message(owner, text, parse_mode="html", link_preview=False)
                return
            except (errors.UserIsBlockedError, errors.PeerIdInvalidError, errors.InputUserDeactivatedError):
                self.log("The bot cannot write to you yet. Open it in Telegram and press Start.")
        await self.client.send_message("me", text, parse_mode="html", link_preview=False)

    async def deliver(self) -> int:
        """Sends the alerts that are due. Anything not sent stays in the queue for the next round."""
        sent = 0
        for text, ids in alert_messages(self.store.due(int(self.watcher.now()))):
            await self.send(text)
            self.store.mark_sent(ids)
            sent += len(ids)
        return sent

    async def deliver_forever(self) -> None:
        rounds = 0
        while True:
            try:
                await self.deliver()
                if rounds % 720 == 0 and rounds:  # hourly
                    self.watcher.clean()
                    await self.load_chats()  # joining a channel does not always announce itself
                elif not rounds:
                    self.watcher.clean()
            except errors.FloodWaitError as error:
                self.log(f"Telegram asked to wait {error.seconds} seconds")
                await asyncio.sleep(error.seconds)
            except Exception as error:  # whatever went wrong, alerts must not stop without anyone knowing
                self.log(f"Alerts will be tried again: {type(error).__name__}")
                await asyncio.sleep(30)
            rounds += 1
            await asyncio.sleep(5)


async def start_bot(proxy: str | None) -> TelegramClient | None:
    """Your own notes never ring your phone; alerts from a bot do."""
    token = os.environ.get("SOHRAB_BOT_TOKEN", "")
    if not token:
        return None
    if not re.fullmatch(r"\d+:[\w-]{30,}", token):
        raise SohrabError("SOHRAB_BOT_TOKEN does not look like a token from @BotFather")
    bot = make_client("bot", proxy, receive_updates=False)
    await bot.start(bot_token=token)
    return bot
