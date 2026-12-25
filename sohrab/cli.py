"""Command line: login, run, export, demo and logout."""

import argparse
import asyncio
import contextlib
import shutil
import sqlite3
import sys
from pathlib import Path
from urllib.parse import urlsplit

from aiohttp import web
from telethon import errors

from . import telegram
from .export import to_csv, to_json
from .store import Store
from .watch import Watcher
from .web import FILES, PANEL, make_app, panel_key

PORT = 8717


def parser() -> argparse.ArgumentParser:
    main = argparse.ArgumentParser(prog="sohrab", description="Find the messages that matter in busy Telegram chats.")
    commands = main.add_subparsers(dest="command", required=True)
    network = argparse.ArgumentParser(add_help=False)
    network.add_argument("--proxy", help="for example socks5://127.0.0.1:1080 (default: TG_PROXY)")
    commands.add_parser("login", parents=[network], help="sign in to Telegram once")
    commands.add_parser("logout", parents=[network], help="end the session and delete its file")
    run = commands.add_parser("run", parents=[network], help="watch your chats and open the panel")
    run.add_argument("--port", type=int, default=PORT, help=f"panel port on this computer (default: {PORT})")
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


async def run(proxy: str | None, port: int) -> None:
    client = telegram.make_client("account", proxy, catch_up=True)
    store = Store(telegram.home() / "sohrab.db")
    bot = runner = None
    try:
        await client.connect()
        if not await client.is_user_authorized():
            raise telegram.SohrabError("Sign in first: sohrab login")
        bot = await telegram.start_bot(proxy)
        watcher = Watcher(store)
        listener = telegram.Listener(client, store, watcher, bot)
        await listener.start()
        info = lambda: {"chats": listener.chats, "alerts": "bot" if bot else "saved"}  # noqa: E731
        key = panel_key(telegram.home())
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        runner = web.AppRunner(make_app(store, watcher, info, hosts=hosts, key=key), access_log=None)
        await runner.setup()
        await web.TCPSite(runner, "127.0.0.1", port).start()
        print(f"Watching {len(listener.chats)} chats. Panel: http://127.0.0.1:{port}/#{key}")
        print("Press Ctrl+C to stop.")
        delivery = asyncio.create_task(listener.deliver_forever())
        try:
            await client.run_until_disconnected()
        finally:
            delivery.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await delivery
    finally:
        if runner:
            await runner.cleanup()
        for each in (bot, client):
            if each:
                await each.disconnect()
        store.close()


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
