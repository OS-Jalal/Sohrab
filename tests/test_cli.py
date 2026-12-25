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


def test_serve_starts_watching_and_stops_cleanly(tmp_path, monkeypatch):
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    client = FakeClient()
    monkeypatch.setenv("SOHRAB_HOME", str(tmp_path))
    monkeypatch.delenv("SOHRAB_BOT_TOKEN", raising=False)
    monkeypatch.setattr(telegram, "make_client", lambda *a, **k: client)
    env = {"SOHRAB_PASSWORD": "a long enough password", "SOHRAB_PUBLIC_URL": "http://localhost:1"}
    env |= {"SOHRAB_PORT": str(port), "SOHRAB_HOST": "127.0.0.1"}

    async def main():
        stop = asyncio.Event()
        running = asyncio.create_task(cli.serve(None, cli.server_options(env), stop))
        async with aiohttp.ClientSession() as session:
            for _ in range(100):
                await asyncio.sleep(0.05)
                try:
                    async with session.get(f"http://127.0.0.1:{port}/healthz") as answer:
                        assert await answer.json() == {"ok": True, "telegram": "ready"}
                        break
                except aiohttp.ClientConnectionError:
                    continue
            else:
                raise AssertionError("the server never answered")
        stop.set()
        await asyncio.wait_for(running, 10)
        assert not client.connected

    asyncio.run(main())
