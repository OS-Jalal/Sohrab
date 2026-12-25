import asyncio
import socket

import aiohttp

from sohrab import cli, telegram


class FakeClient:
    """A signed-in account with no chats."""

    def __init__(self):
        self.connected = False

    async def connect(self):
        self.connected = True

    def is_connected(self):
        return self.connected

    async def disconnect(self):
        self.connected = False

    async def is_user_authorized(self):
        return True

    async def get_me(self):
        from types import SimpleNamespace

        return SimpleNamespace(id=1, first_name="x")

    async def iter_dialogs(self):
        for each in ():
            yield each

    def add_event_handler(self, *_):
        pass

    async def catch_up(self):
        pass


def run_server(tmp_path, monkeypatch, client, seen, until):
    """Runs `serve` until /healthz says `until`, noting every state it said, then stops it."""
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    monkeypatch.setenv("SOHRAB_HOME", str(tmp_path))
    monkeypatch.delenv("SOHRAB_BOT_TOKEN", raising=False)
    monkeypatch.setattr(telegram, "make_client", lambda *a, **k: client)
    env = {"SOHRAB_PASSWORD": "a long enough password", "SOHRAB_PUBLIC_URL": "http://localhost:1"}
    env |= {"SOHRAB_PORT": str(port), "SOHRAB_HOST": "127.0.0.1"}

    async def main():
        stop = asyncio.Event()
        running = asyncio.create_task(cli.serve(None, cli.server_options(env), stop))
        async with aiohttp.ClientSession() as session:
            for _ in range(200):
                await asyncio.sleep(0.02)
                try:
                    async with session.get(f"http://127.0.0.1:{port}/healthz") as answer:
                        seen.append((await answer.json())["telegram"])
                except aiohttp.ClientConnectionError:
                    continue
                if seen[-1] == until:
                    break
            else:
                raise AssertionError(f"never {until}: {seen[-3:]}")
        stop.set()
        await asyncio.wait_for(running, 10)

    asyncio.run(main())


def test_serve_starts_watching_and_stops_cleanly(tmp_path, monkeypatch):
    client = FakeClient()
    run_server(tmp_path, monkeypatch, client, [], until="ready")
    assert not client.connected


def test_the_panel_opens_while_telegram_is_unreachable(tmp_path, monkeypatch):
    class Unreachable(FakeClient):
        async def connect(self):
            if "connecting" not in seen:  # no route until the panel has been seen saying so
                raise ConnectionError("no route")
            self.connected = True

    client = Unreachable()
    seen = []
    monkeypatch.setattr(cli, "RETRY", 0.001)
    run_server(tmp_path, monkeypatch, client, seen, until="ready")
    assert seen[0] == "connecting" and seen[-1] == "ready"
