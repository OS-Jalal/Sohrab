import asyncio

import pytest
from aiohttp.test_utils import TestClient, TestServer

from sohrab.watch import Watcher
from sohrab.web import make_app, panel_key

KEY = {"X-Sohrab-Key": "secret"}
RULE = {"name": "لپ‌تاپ", "any": ["لپ تاپ"]}


@pytest.fixture
def panel(store):
    """Runs a test against the panel server."""

    def run(test, port=8717):
        async def main():
            watcher = Watcher(store, now=lambda: 1_800_000_000)
            info = lambda: {"chats": [], "alerts": "saved"}  # noqa: E731
            app = make_app(store, watcher, info, hosts={f"127.0.0.1:{port}"}, key="secret")
            async with TestClient(TestServer(app)) as client:
                client.session.headers["Host"] = "127.0.0.1:8717"
                await test(client, watcher)

        asyncio.run(main())

    return run


def test_only_the_key_and_the_right_host_get_in(panel):
    async def test(client, _):
        assert (await client.get("/api/state")).status == 401
        assert (await client.get("/api/state", headers={"X-Sohrab-Key": "wrong"})).status == 401
        assert (await client.get("/api/state", headers={"X-Sohrab-Key": "\u00e9"})).status == 401
        assert (await client.get("/api/state", headers=KEY)).status == 200
        assert (await client.get("/api/state", headers=KEY | {"Host": "evil.example"})).status == 403
        assert (await client.get("/", headers={"Host": "evil.example"})).status == 403
        page = await client.get("/")
        assert page.status == 200 and "frame-ancestors 'none'" in page.headers["Content-Security-Policy"]

    panel(test)


def test_files_outside_the_panel_are_not_served(panel):
    async def test(client, _):
        assert (await client.get("/match.js")).status == 200
        for path in ("/..%2Fcli.py", "/..%5Ccli.py", "/panel.key", "/nothing.js"):
            assert (await client.get(path)).status == 404

    panel(test)


def test_rules_and_messages(panel, message):
    async def test(client, watcher):
        made = await client.post("/api/rules", json=RULE, headers=KEY)
        assert made.status == 201
        path = f"/api/rules/{(await made.json())['id']}"
        watcher.see(message("لپ تاپ، =HYPERLINK"))
        state = await (await client.get("/api/state", headers=KEY)).json()
        assert state["counts"] == {"1": 1} and len(state["recent"]) == 1
        same = await (await client.get("/api/state", params={"version": state["version"]}, headers=KEY)).json()
        assert same == {"version": state["version"]}
        assert len(await (await client.get("/api/hits", params={"q": "لپ‌تاپ", "rule": 1}, headers=KEY)).json()) == 1
        assert (await client.put(path, json=RULE | {"enabled": False}, headers=KEY)).status == 200
        assert not watcher.see(message("لپ تاپ", id=2))
        assert (await client.delete(path, headers=KEY)).status == 200
        assert (await client.put(path, json=RULE, headers=KEY)).status == 404
        assert "لپ تاپ" in (await (await client.get("/api/export.csv", headers=KEY)).read()).decode("utf-8-sig")
        await client.delete("/api/hits", headers=KEY)
        assert await (await client.get("/api/hits", headers=KEY)).json() == []

    panel(test)


def test_bad_input_gets_a_clear_error(panel):
    async def test(client, _):
        for send, path, body, code in (
            (client.post, "/api/rules", {"name": "x"}, "matches_everything"),
            (client.post, "/api/rules", [], "bad_rule"),
            (client.put, "/api/settings", {"quiet_from": "25:00"}, "time"),
            (client.put, "/api/settings", {"digest_at": None}, "time"),
            (client.put, "/api/settings", {"keep_days": -1}, "bad_settings"),
        ):
            answer = await send(path, json=body, headers=KEY)
            assert (answer.status, await answer.json()) == (400, {"error": code})
        assert (await client.post("/api/rules", data=b"{", headers=KEY)).status == 400
        assert (await client.get("/api/hits", params={"rule": "1 or 1"}, headers=KEY)).status == 400
        good = await client.put("/api/settings", json={"quiet_from": "23:00", "quiet_to": "07:30", "x": 1}, headers=KEY)
        assert "x" not in await good.json()

    panel(test)


def test_panel_key_is_kept(tmp_path):
    assert panel_key(tmp_path) == panel_key(tmp_path)
    assert len(panel_key(tmp_path)) >= 32


def test_marking_found_messages(panel, message):
    async def test(client, watcher):
        await client.post("/api/rules", json=RULE, headers=KEY)
        watcher.see(message("لپ تاپ"))
        assert (await (await client.get("/api/state", headers=KEY)).json())["unread"] == 1
        done = await client.patch("/api/hits", json={"ids": [1], "read": True, "archived": True}, headers=KEY)
        assert (await done.json()) == {"changed": 1}
        assert await (await client.get("/api/hits", headers=KEY)).json() == []
        assert len(await (await client.get("/api/hits?view=archived", headers=KEY)).json()) == 1
        for bad in ({}, {"ids": [1]}, {"ids": "1", "read": True}, {"ids": [1], "read": 1}, {"ids": [1], "due": True}):
            assert (await client.patch("/api/hits", json=bad, headers=KEY)).status == 400
        assert (await client.get("/api/hits?view=x", headers=KEY)).status == 400

    panel(test)


def test_stats_count_by_day_rule_and_chat(panel, message):
    async def test(client, watcher):
        await client.post("/api/rules", json=RULE, headers=KEY)
        watcher.see(message("لپ تاپ ۲۰ میلیون", id=1))
        watcher.see(message("لپ تاپ", id=2, date=1_800_000_000 - 86400))
        watcher.see(message("لپ تاپ", id=3, date=1_800_000_000 - 40 * 86400))
        stats = await (await client.get("/api/stats?days=7", headers=KEY)).json()
        assert [d["count"] for d in stats["days"]] == [0, 0, 0, 0, 0, 1, 1]
        assert stats["rules"] == [{"id": 1, "name": "لپ‌تاپ", "bead": 0, "count": 2}]
        assert stats["chats"] == [{"chat_id": -1001, "chat": "گروه", "count": 2}]
        assert [(p["price"], p["rule_id"]) for p in stats["prices"]] == [(20_000_000, 1)]
        assert (stats["total"], stats["unread"], stats["saved"]) == (3, 3, 0)
        assert (await client.get("/api/stats?days=0", headers=KEY)).status == 400

    panel(test)


def test_rules_round_trip_and_one_bad_rule_imports_nothing(panel, store):
    async def test(client, _):
        await client.post("/api/rules", json=RULE, headers=KEY)
        saved = await (await client.get("/api/rules/export", headers=KEY)).json()
        assert saved["version"] == 1 and "id" not in saved["rules"][0]
        done = await client.post("/api/rules/import", json=saved, headers=KEY)
        assert await done.json() == {"imported": 1} and len(store.rules()) == 2
        saved["rules"].append({"name": "x"})  # matches everything
        for bad in (saved, {}, {"rules": "x"}, []):
            assert (await client.post("/api/rules/import", json=bad, headers=KEY)).status == 400
        assert len(store.rules()) == 2

    panel(test)


def test_every_file_of_the_built_panel_is_served(panel):
    names = ("app.js", "index.css", "match.js", "sw.js", "manifest.webmanifest", "icon-192.png")

    async def test(client, _):
        for name in names:
            assert (await client.get(f"/{name}")).status == 200, name

    panel(test)


def test_a_restarted_server_never_repeats_a_version(store):
    async def version():
        app = make_app(store, Watcher(store), lambda: {}, hosts={"127.0.0.1:1"}, key="k")
        async with TestClient(TestServer(app)) as client:
            answer = await client.get("/api/state", headers={"Host": "127.0.0.1:1", "X-Sohrab-Key": "k"})
            return (await answer.json())["version"]

    store.version = 0
    assert asyncio.run(version()) != asyncio.run(version())
