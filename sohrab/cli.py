"""Command line: login, run, serve, export, demo and logout."""

import argparse
import asyncio
import contextlib
import os
import shutil
import signal
import sqlite3
import sys
from pathlib import Path
from urllib.parse import urlsplit

from aiohttp import web
from telethon import errors

from . import telegram
from .account import Account
from .export import to_csv, to_json
from .store import Store
from .watch import Watcher
from .web import FILES, PANEL, make_app, panel_key

PORT = 8717
RETRY = 30  # seconds between tries to reach Telegram from a server


def parser() -> argparse.ArgumentParser:
    main = argparse.ArgumentParser(prog="sohrab", description="Find the messages that matter in busy Telegram chats.")
    commands = main.add_subparsers(dest="command", required=True)
    network = argparse.ArgumentParser(add_help=False)
    network.add_argument("--proxy", help="for example socks5://127.0.0.1:1080 (default: TG_PROXY)")
    commands.add_parser("login", parents=[network], help="sign in to Telegram once")
    commands.add_parser("logout", parents=[network], help="end the session and delete its file")
    run = commands.add_parser("run", parents=[network], help="watch your chats and open the panel")
    run.add_argument("--port", type=int, default=PORT, help=f"panel port on this computer (default: {PORT})")
    commands.add_parser("serve", parents=[network], help="run on a server, with a password (see SOHRAB_PASSWORD)")
    export = commands.add_parser("export", help="save the found messages to a file")
    export.add_argument("file", type=Path, help="ends in .csv or .json")
    demo = commands.add_parser("demo", help="build the panel with sample chats, without Telegram")
    demo.add_argument("--out", type=Path, default=Path("site"))
    return main


async def login(proxy: str | None) -> None:
    async with telegram.make_client("account", proxy) as client:  # asks for the phone, code and password
        me = await client.get_me()
        print(f"Signed in as {me.first_name}. Next: sohrab run")


async def logout(proxy: str | None) -> None:
    client = telegram.make_client("account", proxy)
    await client.connect()
    try:
        done = await client.log_out()
    finally:
        await client.disconnect()
    print("Signed out." if done else "There was no active session.")


class Watching:
    """The part that needs a signed-in account: listening to the chats and sending the alerts."""

    def __init__(self, client, store: Store, watcher: Watcher, bot):
        self.listener = telegram.Listener(client, store, watcher, bot)
        self.delivery = None

    async def start(self) -> None:
        await self.listener.start()
        self.delivery = asyncio.create_task(self.listener.deliver_forever())

    async def stop(self) -> None:
        if self.delivery:
            self.delivery.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self.delivery


async def open_panel(app: web.Application, host: str, port: int) -> web.AppRunner:
    runner = web.AppRunner(app, access_log=None, shutdown_timeout=5)
    await runner.setup()
    await web.TCPSite(runner, host, port).start()
    return runner


async def close(runner, watching, clients, store: Store) -> None:
    if watching:
        await watching.stop()
    if runner:
        await runner.cleanup()
    for each in clients:
        if each:
            await each.disconnect()
    store.close()


async def run(proxy: str | None, port: int) -> None:
    client = telegram.make_client("account", proxy, catch_up=True)
    store = Store(telegram.home() / "sohrab.db")
    bot = runner = watching = None
    try:
        await client.connect()
        if not await client.is_user_authorized():
            raise telegram.SohrabError("Sign in first: sohrab login")
        bot = await telegram.start_bot(proxy)
        watcher = Watcher(store)
        watching = Watching(client, store, watcher, bot)
        await watching.start()
        info = lambda: {"chats": watching.listener.chats, "alerts": "bot" if bot else "saved"}  # noqa: E731
        key = panel_key(telegram.home())
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        runner = await open_panel(make_app(store, watcher, info, hosts=hosts, key=key), "127.0.0.1", port)
        print(f"Watching {len(watching.listener.chats)} chats. Panel: http://127.0.0.1:{port}/#{key}")
        print("Press Ctrl+C to stop.")
        await client.run_until_disconnected()
    finally:
        await close(runner, watching, (bot, client), store)


async def serve(proxy: str | None, options: dict, stop: asyncio.Event | None = None) -> None:
    """Like run, for a server: a password instead of a key, and Telegram sign-in from the panel."""
    if not stop:
        stop = asyncio.Event()
        with contextlib.suppress(NotImplementedError):  # Windows stops with Ctrl+C instead
            for each in (signal.SIGINT, signal.SIGTERM):
                asyncio.get_running_loop().add_signal_handler(each, stop.set)
    client = telegram.make_client("account", proxy, catch_up=True)
    store = Store(telegram.home() / "sohrab.db")
    watcher = Watcher(store)
    watching = Watching(client, store, watcher, None)
    account = Account(client, watching.start)
    runner = connecting = None

    def info():
        listener = watching.listener
        return {"chats": listener.chats, "alerts": "bot" if listener.bot else "saved", "telegram": account.state}

    async def keep_connected() -> None:
        while True:
            try:
                if not client.is_connected():
                    await client.connect()
                if account.state == "connecting":
                    watching.listener.bot = await telegram.start_bot(proxy)
                    await account.start()
                    store.version += 1
            except (OSError, errors.RPCError, asyncio.TimeoutError) as error:
                print(f"Telegram cannot be reached yet: {type(error).__name__}", flush=True)
            await asyncio.sleep(RETRY)

    try:
        app = make_app(
            store,
            watcher,
            info,
            account=account,
            **{key: options[key] for key in ("hosts", "password", "secure", "trust_proxy")},
        )
        runner = await open_panel(app, options["host"], options["port"])
        print(f"Panel: {options['url']}", flush=True)
        connecting = asyncio.create_task(keep_connected())
        await asyncio.wait([connecting, asyncio.create_task(stop.wait())], return_when=asyncio.FIRST_COMPLETED)
        if connecting.done():
            connecting.result()  # a mistake in the settings, such as a bad bot token, ends the program
    finally:
        if connecting:
            connecting.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await connecting
        await close(runner, watching, (watching.listener.bot, client), store)


def server_options(env) -> dict:
    """Reads the settings of `sohrab serve`, refusing any that would leave the panel unsafe."""
    password, url = env.get("SOHRAB_PASSWORD", ""), urlsplit(env.get("SOHRAB_PUBLIC_URL", ""))
    if len(password) < 12:
        raise telegram.SohrabError("Set SOHRAB_PASSWORD to a password of at least 12 characters")
    local = url.hostname in ("localhost", "127.0.0.1")
    if not url.netloc or not (url.scheme == "https" or (url.scheme == "http" and local)):
        raise telegram.SohrabError("Set SOHRAB_PUBLIC_URL to the address of the panel, such as https://example.com")
    port = env.get("SOHRAB_PORT") or str(PORT)
    if not port.isdecimal() or not 0 < int(port) < 65536:
        raise telegram.SohrabError("SOHRAB_PORT must be a port number")
    return {
        "host": env.get("SOHRAB_HOST") or "0.0.0.0",
        "port": int(port),
        "hosts": {url.netloc, f"127.0.0.1:{port}", f"localhost:{port}"},
        "password": password,
        "secure": url.scheme == "https",
        "trust_proxy": env.get("SOHRAB_TRUST_PROXY") == "1",
        "url": f"{url.scheme}://{url.netloc}",
    }


def export(path: Path) -> None:
    convert = {".csv": to_csv, ".json": to_json}.get(path.suffix.lower())
    if not convert:
        raise telegram.SohrabError("The file name must end in .csv or .json")
    store = Store(telegram.home() / "sohrab.db")
    hits = store.hits(limit=10**6, view="all")
    store.close()
    path.write_bytes(convert(hits))
    print(f"{len(hits)} messages saved to {path}")


def build_demo(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for name in sorted(FILES):
        shutil.copyfile(PANEL / name, out / name)
    page = (PANEL / "index.html").read_text(encoding="utf-8")
    page = page.replace("<!-- demo -->", '<script src="demo.js"></script>')
    (out / "index.html").write_text(page, encoding="utf-8", newline="\n")
    print(f"Open {out / 'index.html'}")


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")  # old Windows consoles cannot print every name
    args = parser().parse_args(argv)
    try:
        if args.command == "demo":
            build_demo(args.out)
        elif args.command == "export":
            export(args.file)
        elif args.command == "run":
            asyncio.run(run(args.proxy, args.port))
        elif args.command == "serve":
            asyncio.run(serve(args.proxy, server_options(os.environ)))
        else:
            asyncio.run({"login": login, "logout": logout}[args.command](args.proxy))
    except KeyboardInterrupt:
        print("Stopped.")
    except errors.FloodWaitError as error:
        print(f"Telegram asks to wait {error.seconds} seconds. Try again later.", file=sys.stderr)
        return 1
    except (telegram.SohrabError, errors.RPCError, OSError, sqlite3.Error) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    return 0
