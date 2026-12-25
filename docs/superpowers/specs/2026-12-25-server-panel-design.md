# Sohrab 2: an always-on server and a new panel

## Intent
The owner wants a professional panel that works on phone, tablet and laptop, and a much stronger backend.
Today the panel answers only on the computer that runs Sohrab, so a phone cannot reach it.

## Goals
- Run on an always-on server and open from any device over HTTPS, signed in with a password.
- A new phone-first panel in Persian (React, TypeScript): bottom navigation on phones, columns on laptops,
  dashboard, step-by-step setup including Telegram sign-in, installable (PWA), light and dark.
- Fix the reliability faults, add live updates, faster search, duplicate detection, statistics and Docker.

## Non-goals (later)
Several users on one server, a Telegram Mini App, AI matching.

## Anti-goals
- Losing any current feature, or the local `sohrab run` on 127.0.0.1.
- Losing existing rules and found messages on upgrade.
- A server that is open to anyone who finds it.
- Turning Sohrab into a tool for following people (the current privacy rules stay).

## Constraints
- Python 3.10+, Linux and Windows. `pip install git+...` must keep working without Node.
- One SQLite file. No outside service except Telegram.
- The demo on GitHub Pages keeps working.

## Approaches
1. Home network only: simple and private; useless away from home, needs the computer on.
2. **Always-on server with password and HTTPS (chosen):** works everywhere, all day; needs a server,
   and the Telegram session lives on it.
3. Telegram Mini App: opens inside Telegram; needs the same server and more work.

The owner chose 2. Local use stays.

## Parts
1. **Reliability.** A failed reply lookup must not drop the message. No error may silently stop alert
   delivery. Newly joined chats appear without a restart.
2. **Server.** Password login with a session cookie and limits on guessing; allowed host names are
   configured; HTTPS through a reverse proxy; Telegram sign-in (phone, code, two-step password) in the
   panel; health check; Docker Compose with automatic HTTPS.
3. **Data and API.** Schema upgrades in place, full-text search, read/saved/archived state,
   one alert for the same ad posted in several chats, statistics, rule export and import, live events.
4. **Panel.** As in Goals. The bead identity stays. The Python and browser matching rules stay equal,
   checked by the shared cases.

Order: 1, 2, 3, 4. Each part leaves a program that works and passes its tests.

## Left to the builder
Libraries, visual details, API shapes, how built panel files are shipped.
