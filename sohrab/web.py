"""The control panel: a small server for this computer only."""

import hmac
import json
import re
import secrets
from pathlib import Path

from aiohttp import web

from .export import to_csv, to_json
from .match import RuleError, clean_rule
from .store import DEFAULTS, STATES, VIEWS, Store
from .watch import Watcher

PANEL = Path(__file__).parent / "panel"
FILES = {p.name for p in PANEL.iterdir() if p.suffix in (".html", ".css", ".js", ".woff2", ".svg")}
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
    "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}


def panel_key(folder: Path) -> str:
    """Other programs and users on this computer can reach the port too, so the panel asks for a key."""
    path = folder / "panel.key"
    if not path.exists():
        path.touch(mode=0o600)
        path.write_text(secrets.token_urlsafe(24), encoding="ascii")
    return path.read_text(encoding="ascii").strip()


def clean_settings(data) -> dict:
    values = {k: v for k, v in data.items() if k in DEFAULTS} if isinstance(data, dict) else {}
    for key in ("quiet_from", "quiet_to", "digest_at"):
        value = values.get(key, "00:00")
        if value is None and key != "digest_at":
            continue  # no quiet hours
        if not isinstance(value, str) or not re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", value):
            raise RuleError("time")
    for key, top in (("keep_days", 3650), ("paused_until", 2**40)):
        if key in values and (type(values[key]) is not int or not 0 <= values[key] <= top):
            raise RuleError("bad_settings")
    return values


def make_app(store: Store, watcher: Watcher, key: str, port: int, info) -> web.Application:
    """`info` returns what only the Telegram side knows: the account, its chats and how alerts travel."""
    routes = web.RouteTableDef()
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    @web.middleware
    async def guard(request: web.Request, handler):
        if request.host not in hosts:  # another site's name pointed at this computer
            raise web.HTTPForbidden()
        if request.path.startswith("/api/"):
            if not hmac.compare_digest(request.headers.get("X-Sohrab-Key", "").encode(), key.encode()):
                return web.json_response({"error": "key"}, status=401)
            try:
                return await handler(request)
            except (RuleError, json.JSONDecodeError, UnicodeDecodeError) as error:
                code = str(error) if isinstance(error, RuleError) else "bad_rule"
                return web.json_response({"error": code}, status=400)
        return await handler(request)

    async def add_headers(_request, response) -> None:
        response.headers.update(HEADERS)

    def number(request, name):
        value = request.query.get(name)
        if value is None:
            return None
        if not re.fullmatch(r"[0-9]{1,15}", value):
            raise RuleError("bad_rule")
        return int(value)

    def view(request, default):
        name = request.query.get("view", default)
        if name not in VIEWS:
            raise RuleError("bad_rule")
        return name

    @routes.get("/")
    async def index(_request):
        return web.FileResponse(PANEL / "index.html")

    @routes.get("/{name}")
    async def file(request):
        if request.match_info["name"] not in FILES:
            raise web.HTTPNotFound()
        return web.FileResponse(PANEL / request.match_info["name"])

    @routes.get("/api/state")
    async def state(request):
        version = f"{store.version}.{watcher.seen}"
        if request.query.get("version") == version:
            return web.json_response({"version": version})
        return web.json_response(
            {
                "version": version,
                "rules": store.rules(),
                "counts": store.counts(),
                "settings": store.settings(),
                "recent": list(watcher.recent),
                "seen": watcher.seen,
                "waiting": store.waiting(),
                "unread": store.unread(),
                **info(),
            }
        )

    @routes.post("/api/rules")
    async def create(request):
        return web.json_response({"id": store.save_rule(clean_rule(await request.json()))}, status=201)

    @routes.put(r"/api/rules/{id:\d{1,15}}")
    async def update(request):
        rule_id = store.save_rule(clean_rule(await request.json()), int(request.match_info["id"]))
        if rule_id is None:
            return web.json_response({"error": "gone"}, status=404)
        return web.json_response({"id": rule_id})

    @routes.delete(r"/api/rules/{id:\d{1,15}}")
    async def delete(request):
        return web.json_response({"deleted": store.delete_rule(int(request.match_info["id"]))})

    @routes.get("/api/stats")
    async def stats(request):
        days = number(request, "days")
        if days is None:
            days = 30
        if not 1 <= days <= 366:
            raise RuleError("bad_rule")
        return web.json_response(store.stats(int(watcher.now()), days))

    @routes.get("/api/rules/export")
    async def export_rules(_request):
        rules = [{k: v for k, v in r.items() if k != "id"} for r in store.rules()]
        return web.json_response({"version": 1, "rules": rules})

    @routes.post("/api/rules/import")
    async def import_rules(request):
        data = await request.json()
        rules = data.get("rules") if isinstance(data, dict) else None
        if not isinstance(rules, list) or len(rules) > 200:
            raise RuleError("bad_rule")
        for rule in [clean_rule(r) for r in rules]:  # all are checked before the first is saved
            store.save_rule(rule)
        return web.json_response({"imported": len(rules)})

    @routes.get("/api/hits")
    async def hits(request):
        found = store.hits(
            request.query.get("q", "")[:200],
            number(request, "rule"),
            number(request, "before"),
            view=view(request, "inbox"),
        )
        return web.json_response(found)

    @routes.patch("/api/hits")
    async def mark(request):
        data = await request.json()
        ids = data.get("ids") if isinstance(data, dict) else None
        states = {k: v for k, v in data.items() if k != "ids"} if ids is not None else {}
        if (
            not isinstance(ids, list)
            or len(ids) > 1000
            or not all(type(i) is int and 0 < i < 2**63 for i in ids)
            or not states
            or not all(k in STATES and type(v) is bool for k, v in states.items())
        ):
            raise RuleError("bad_rule")
        return web.json_response({"changed": store.mark(ids, **states)})

    @routes.delete("/api/hits")
    async def clear(_request):
        store.delete_hits()
        return web.json_response({})

    @routes.get(r"/api/export.{format:csv|json}")
    async def export(request):
        found = store.hits(
            request.query.get("q", "")[:200], number(request, "rule"), limit=10**6, view=view(request, "all")
        )
        if request.match_info["format"] == "csv":
            return web.Response(body=to_csv(found), content_type="text/csv")
        return web.Response(body=to_json(found), content_type="application/json")

    @routes.put("/api/settings")
    async def settings(request):
        store.set(**clean_settings(await request.json()))
        return web.json_response(store.settings())

    app = web.Application(middlewares=[guard], client_max_size=256 * 1024)
    app.on_response_prepare.append(add_headers)
    app.add_routes(routes)
    return app
