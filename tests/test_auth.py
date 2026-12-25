import asyncio

import pytest
from aiohttp.test_utils import TestClient, TestServer

from sohrab import telegram
from sohrab.account import AccountError
from sohrab.cli import server_options
from sohrab.watch import Watcher
from sohrab.web import make_app

PASSWORD = "correct horse battery"
CHANGE = {"X-Sohrab": "1"}
HOST = "sohrab.example"


@pytest.fixture
def server(store):
    def run(test, password=PASSWORD, **options):
        async def main():
            watcher = Watcher(store)
            info = lambda: {"chats": [], "alerts": "saved"}  # noqa: E731
            app = make_app(store, watcher, info, hosts={HOST}, password=password, secure=False, **options)
            async with TestClient(TestServer(app), cookie_jar=__import__("aiohttp").CookieJar(unsafe=True)) as client:
                client.session.headers["Host"] = HOST
                await test(client)

        asyncio.run(main())

    return run


def login(client, password=PASSWORD, **headers):
    return client.post("/api/login", json={"password": password}, headers=CHANGE | headers)


@pytest.mark.parametrize(
    "env",
    [
        {},
        {"SOHRAB_PASSWORD": "short", "SOHRAB_PUBLIC_URL": "https://a.example"},
        {"SOHRAB_PASSWORD": PASSWORD},
        {"SOHRAB_PASSWORD": PASSWORD, "SOHRAB_PUBLIC_URL": "http://a.example"},
        {"SOHRAB_PASSWORD": PASSWORD, "SOHRAB_PUBLIC_URL": "https://a.example", "SOHRAB_PORT": "x"},
    ],
)
def test_serve_refuses_unsafe_settings(env):
    with pytest.raises(telegram.SohrabError):
        server_options(env)


def test_serve_settings():
    options = server_options({"SOHRAB_PASSWORD": PASSWORD, "SOHRAB_PUBLIC_URL": "https://a.example/"})
    assert options["hosts"] == {"a.example", "127.0.0.1:8717", "localhost:8717"}
    assert (options["host"], options["port"], options["secure"]) == ("0.0.0.0", 8717, True)


def test_sign_in_gives_a_session_and_sign_out_ends_it(server, store):
    async def test(client):
        assert await (await client.get("/api/mode")).json() == {"mode": "server", "signed_in": False}
        assert (await client.get("/api/state")).status == 401
        assert (await login(client, "wrong password!!")).status == 401
        done = await login(client)
        cookie = done.cookies["sohrab_session"]
        assert done.status == 200 and cookie["httponly"] and cookie["samesite"] == "Strict"
        assert (await client.get("/api/state")).status == 200
        assert cookie.value not in str(store.db.execute("SELECT * FROM sessions").fetchone()[:])
        assert (await client.post("/api/logout", headers=CHANGE)).status == 200
        stolen = {"Cookie": f"sohrab_session={cookie.value}"}
        assert (await client.get("/api/state", headers=stolen)).status == 401

    server(test)


def test_changing_the_password_ends_old_sessions(server):
    kept = {}

    async def first(client):
        kept["token"] = (await login(client)).cookies["sohrab_session"].value

    async def second(client):
        assert (await client.get("/api/state", headers={"Cookie": f"sohrab_session={kept['token']}"})).status == 401

    server(first)
    server(second, password="another long password")


def test_guessing_is_limited(server):
    async def test(client):
        for _ in range(5):
            assert (await login(client, "no")).status == 401
        assert (await login(client)).status == 429

    server(test)


def test_behind_a_proxy_each_visitor_is_limited_alone(server):
    async def test(client):
        for _ in range(5):
            await login(client, "no", **{"X-Forwarded-For": "1.1.1.1"})
        assert (await login(client, **{"X-Forwarded-For": "9.9.9.9, 1.1.1.1"})).status == 429
        assert (await login(client, **{"X-Forwarded-For": "2.2.2.2"})).status == 200

    server(test, trust_proxy=True)


def test_changes_need_the_header_and_the_host(server):
    async def test(client):
        assert (await client.post("/api/login", json={"password": PASSWORD})).status == 403
        await login(client)
        rule = {"name": "x", "any": ["y"]}
        assert (await client.post("/api/rules", json=rule)).status == 403
        assert (await client.post("/api/rules", json=rule, headers=CHANGE)).status == 201
        assert (await client.get("/api/state", headers={"Host": "evil.example"})).status == 403
        assert (await client.post("/api/login", data="x", headers=CHANGE)).status == 400

    server(test)


class FakeAccount:
    state = "signed_out"

    async def send_code(self, phone):
        if phone == "bad":
            raise AccountError("phone")
        self.state = "code"


def test_telegram_sign_in_needs_the_panel_password_first(server):
    async def test(client):
        body = {"phone": "+989121234567"}
        assert (await client.post("/api/telegram/phone", json=body, headers=CHANGE)).status == 401
        await login(client)
        done = await client.post("/api/telegram/phone", json=body, headers=CHANGE)
        assert await done.json() == {"telegram": "code"}
        bad = await client.post("/api/telegram/phone", json={"phone": "bad"}, headers=CHANGE)
        assert bad.status == 400 and await bad.json() == {"error": "phone"}
        for body in ({}, {"phone": 5}, []):
            assert (await client.post("/api/telegram/phone", json=body, headers=CHANGE)).status == 400

    server(test, account=FakeAccount())


def test_health_tells_nothing_private(server):
    async def test(client):
        assert await (await client.get("/healthz")).json() == {"ok": True, "telegram": "signed_out"}

    server(test, account=FakeAccount())


def test_events_need_sign_in_and_announce_changes(server, store):
    async def test(client):
        assert (await client.get("/api/events")).status == 401
        await login(client)
        async with client.get("/api/events") as events:
            first = await asyncio.wait_for(events.content.readline(), 3)
            assert first.startswith(b"data: ")
            await events.content.readline()
            store.set(keep_days=30)
            second = await asyncio.wait_for(events.content.readline(), 3)
            assert second.startswith(b"data: ") and second != first

    server(test)
