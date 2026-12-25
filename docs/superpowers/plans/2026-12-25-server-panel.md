# Server and New Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sohrab 2: run on a server, sign in from any device, with a new responsive panel.

**Architecture:** The Python program stays one process (Telethon + aiohttp + SQLite). `sohrab run` keeps the
local key mode; `sohrab serve` adds password sessions. The panel is rebuilt in `panel-app/` and its build
output is committed to `sohrab/panel/`, so installing needs no Node.

**Tech Stack:** Python 3.10+, aiohttp 3, Telethon 1.x, SQLite; React 19, TypeScript, Vite 8, Vitest; Playwright for browser checks; Docker Compose + Caddy.

**Spec:** `docs/superpowers/specs/2026-12-25-server-panel-design.md`

## Global Constraints
- Python 3.10+, Linux and Windows. No new Python runtime dependency.
- `pip install git+...` works without Node. No outside service except Telegram. No CDN: CSP stays `default-src 'self'`.
- Panel text is Persian, right to left, Vazirmatn, light and dark. Beads 0 to 5 keep their shapes and colours.
- Usable at 360, 820 and 1366 px with no horizontal scroll; touch targets at least 44 px.
- Privacy rules of the README stay (only matches stored, protected chats keep no text, senders need a chat).
- `tests/cases.json` passes against both the Python and the browser matching.
- Each task ends with `pytest -q` and `ruff check .` clean, then a commit.

## Review Focus
1. A version 1 database is opened: every rule and found message is still there (Task 2).
2. `serve` with no password, or one under 12 characters: it refuses to start (Task 5).
3. A code or phone typed with Persian digits or spaces: sign-in accepts it (Task 6).
4. A search word of one or two letters («رم»): still found (Task 3).
5. The connection drops or the server restarts: the panel says so and reconnects by itself (Task 9).

---

### Task 1: Reliability
**Files:** modify `sohrab/telegram.py`; test `tests/test_telegram.py`.
**Produces:** `Listener.load_chats()` also runs on a chat-join action and every hour.
- [ ] Tests: `test_a_failed_reply_lookup_keeps_the_message` (get_reply_message raises RPCError, watcher still sees it, no "reply" key);
  `test_delivery_survives_any_error` (first `deliver` raises `ValueError`, second round still sends);
  `test_a_newly_joined_chat_appears` (join action refreshes `listener.chats`).
- [ ] See them fail, implement, pass, commit.

### Task 2: Schema upgrades and message states
**Files:** modify `sohrab/store.py`, `sohrab/web.py`; test new `tests/test_store.py`, `tests/test_web.py`.
**Produces:** `PRAGMA user_version` migrations; hit fields `read: bool, saved: bool, archived: bool`;
`Store.mark(ids: list[int], **states: bool) -> int`; `Store.hits(..., view: str = "inbox")` with `inbox|unread|saved|archived|all`;
`PATCH /api/hits {ids, read?, saved?, archived?}`; `GET /api/hits?view=`; state gains `unread: int`.
Saved messages are never removed by `delete_older`.
- [ ] Tests: `test_a_version_1_database_keeps_everything` (create the old SCHEMA by hand, insert, open `Store`);
  `test_marking_and_views`; `test_saved_messages_are_not_cleaned`; `test_bad_marks_are_refused` (400).
- [ ] See fail, implement, pass, commit.

### Task 3: Search and duplicates
**Files:** modify `sohrab/store.py`, `sohrab/watch.py`; test `tests/test_store.py`, `tests/test_watch.py`.
**Produces:** FTS5 trigram index used when available and every word has 3+ letters, else `instr`.
Hit field `copies: int`. A message whose normalized text (40+ characters) equals one found in the last 24 hours
raises that hit's `copies` and sends no alert; the copy is stored archived.
- [ ] Tests: `test_search_finds_short_and_long_words`; `test_the_same_ad_in_two_chats_alerts_once`;
  `test_short_messages_are_never_duplicates`; `test_protected_messages_are_not_compared`.
- [ ] See fail, implement, pass, commit.

### Task 4: Statistics and rule transfer
**Files:** modify `sohrab/store.py`, `sohrab/web.py`; test `tests/test_web.py`.
**Produces:** `GET /api/stats?days=30` → `{days:[{date,count}], rules:[{id,name,bead,count}], chats:[{chat_id,chat,count}], prices:[{date,price,rule_id}], total, unread, saved}`;
`GET /api/rules/export` → `{version:1, rules:[...]}`; `POST /api/rules/import` (all or nothing, each through `clean_rule`) → `{imported:n}`.
- [ ] Tests: `test_stats_count_by_day_rule_and_chat`; `test_rules_round_trip`; `test_one_bad_rule_imports_nothing`.
- [ ] See fail, implement, pass, commit.

### Task 5: Password sign-in and server mode
**Files:** create `sohrab/auth.py`; modify `sohrab/web.py`, `sohrab/cli.py`, `sohrab/store.py`; test `tests/test_auth.py`.
**Produces:** `auth.Password(secret).check(value)->bool` (scrypt, constant time); sessions table (token hashed, 30 days);
`auth.Limiter(5 failures, 900 s)` per client address; `make_app(store, watcher, info, *, hosts: set[str], key: str | None = None, password: str | None = None, secure=True, account=None)`;
`POST /api/login {password}` sets `sohrab_session` (HttpOnly, Secure, SameSite=Strict); `POST /api/logout`; `GET /api/mode` → `{mode:"local"|"server", signed_in}`.
Changing requests need the header `X-Sohrab: 1`. Changing the password ends old sessions.
`sohrab serve` reads `SOHRAB_PASSWORD`, `SOHRAB_PUBLIC_URL`, `SOHRAB_HOST` (0.0.0.0), `SOHRAB_PORT` (8717), `SOHRAB_TRUST_PROXY`.
- [ ] Tests: `test_serve_refuses_a_missing_or_short_password`; `test_sign_in_gives_a_session_and_sign_out_ends_it`;
  `test_guessing_is_limited` (6th try 429); `test_changes_need_the_header`; `test_other_host_names_are_refused`;
  `test_local_mode_still_uses_the_key`.
- [ ] See fail, implement, pass, commit.

### Task 6: Telegram sign-in from the panel
**Files:** create `sohrab/account.py`; modify `sohrab/cli.py`, `sohrab/web.py`; test `tests/test_account.py`.
**Produces:** `Account(client, on_ready)` with `state: "signed_out"|"code"|"password"|"ready"`, `send_code(phone)`, `sign_in(code)`, `check_password(password)`;
`POST /api/telegram/{phone,code,password}`; errors `phone|code|password|flood`. The listener starts when ready, without a restart.
Phone, code and password are never logged or stored.
- [ ] Tests with a fake client: `test_the_three_steps`; `test_persian_digits_and_spaces_are_accepted`;
  `test_wrong_code_stays_on_the_code_step`; `test_the_listener_starts_once`.
- [ ] See fail, implement, pass, commit.

### Task 7: Live events and health
**Files:** modify `sohrab/web.py`; test `tests/test_web.py`.
**Produces:** `GET /api/events` (SSE) sends `data: <version>` on change and a comment every 20 s, behind the same auth; `GET /healthz` → `{ok, telegram: state}` without auth and without private data.
- [ ] Tests: `test_events_announce_a_new_message`; `test_events_need_sign_in`; `test_health_tells_nothing_private`.
- [ ] See fail, implement, pass, commit.

### Task 8: Docker
**Files:** create `Dockerfile`, `compose.yaml`, `Caddyfile`, `.env.example`, `.dockerignore`, `docs/server.fa.md`.
**Produces:** `docker compose up -d` serves `https://$SOHRAB_DOMAIN`; data in a volume; non-root user.
- [ ] Verify: `docker compose config` passes (build too if Docker runs here; say so if not). Commit.

### Task 9: Panel foundation
**Files:** create `panel-app/` (`package.json`, `vite.config.ts`, `index.html`, `src/{main.tsx,App.tsx,api.ts,types.ts,styles/}`, `public/{match.js,demo.js,fonts,icon.svg}`); replace `sohrab/panel/`; modify `sohrab/web.py` (served suffixes), `sohrab/cli.py` (`build_demo`), `tests/match_test.js`, `.github/workflows/ci.yml`.
**Produces:** `api<T>(method, path, body?): Promise<T>` (demo hook `window.sohrabDemo` kept); `useLive(): {state, offline, refresh}`;
shell with bottom tabs below 768 px and a side rail above; password, key and Telegram sign-in screens.
Build is flat, relative (`base: './'`), committed; CI rebuilds and runs `git diff --exit-code sohrab/panel`.
- [ ] Vitest: api errors map to Persian texts; `useLive` reports offline and recovers. Build, `pytest`, commit.

### Task 10: Inbox and live feed
**Files:** `panel-app/src/pages/{Inbox,Live}.tsx`, `src/components/{MessageCard,MessageDetail,Bead}.tsx`.
**Consumes:** Task 2 to 4 API, `Match.spans`.
**Produces:** views unread/all/saved/archived, search, rule filter, older messages, bulk mark; detail beside the list from 1100 px, as a sheet below; new messages still appear after loading older ones.
- [ ] Vitest: card highlights words; marking updates the list. Build, commit.

### Task 11: Rules
**Files:** `panel-app/src/pages/{Rules,RuleEditor}.tsx`, `src/lib/amount.ts`.
**Produces:** list with on/off, every field of `match.EMPTY`, templates (laptop, remote job, exam), live preview, try-your-own-text, delete with confirm, export/import.
- [ ] Vitest: `amount('۲۰ میلیون') === 20000000`; preview counts recent matches. Build, commit.

### Task 12: Dashboard and settings
**Files:** `panel-app/src/pages/{Dashboard,Settings}.tsx`, `src/components/charts/`.
**Produces:** totals, matches per day, by rule, by chat; settings as today (pause, quiet hours, digest, keep days, export, clear), theme choice, sign out.
- [ ] Load the dataviz skill first. Vitest: empty stats show an empty state. Build, commit.

### Task 13: Install, demo, browser checks, docs
**Files:** `panel-app/public/{manifest.webmanifest,sw.js,icons}`, `public/demo.js`, `tests/browser.mjs`, `README.md`, `README.fa.md`, `docs/panel.png`, `pyproject.toml` (2.0.0).
**Produces:** installable app (the worker caches static files only, never `/api/`); demo covers every page.
- [ ] `node tests/browser.mjs`: at 360, 820, 1366 px, light and dark, every page: no horizontal scroll, no console errors, targets ≥ 44 px; screenshots reviewed by eye. Commit and push.
