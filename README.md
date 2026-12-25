# Sohrab

Sohrab watches your busy Telegram groups and channels and tells you only about the messages you are looking for: a laptop under 30 million toman, a remote React job, a change in the exam schedule.

**[Try the demo](https://os-jalal.github.io/Sohrab/)** (made-up chats, nothing to install) · [فارسی](README.fa.md)

![The panel: rules as beads on the side, found messages with the matching words highlighted](docs/panel.png)

In the Shahnameh, Rostam recognises Sohrab by the bead on his arm. Here every rule has a bead, and a message that fits the rule carries it.

## What a rule can check

- **Words**: any of, all of, none of. `تخفیف*` also finds longer words.
- **Prices** written in Persian text: "۲ میلیون و ۵۰۰ هزار", "۱۰ تا ۱۵ میلیون", "15,000,000 ریال".
- **Chats**, and senders inside the chats you picked.
- **Kind** (photo, file, link, poll and so on) and **language** (11 of them).

Persian spelling is handled: Arabic and Persian letters, half-spaces, accents and digits compare equal, so `لپ تاپ` finds `لپ‌تاپ` and `كتاب` finds `کتاب`.

While you write a rule, the panel tries it on the latest messages and shows what it would have caught.

## Alerts

Alerts arrive at once or in a daily digest. Quiet hours hold them until morning, many alerts are packed into one message, and an edited message does not alert twice. Alerts that could not be sent wait and are tried again.

The same long ad posted in several groups within a day alerts once.

## The panel

It works on a phone, a tablet and a laptop, light or dark, and can be installed like an app.

- Found messages: search, unread, saved and archived.
- Rules: every condition, ready-made examples, and export and import.
- A live view of new messages, and statistics: matches per day, per rule and per chat, and the prices seen.
- Found messages can be saved as CSV or JSON.

## Install

You need Python 3.10 or newer and an API id and hash from [my.telegram.org/apps](https://my.telegram.org/apps).

```
pip install git+https://github.com/OS-Jalal/Sohrab
```

Set these environment variables:

| Name | Needed | What it is |
|---|---|---|
| `TG_API_ID`, `TG_API_HASH` | yes | from my.telegram.org |
| `SOHRAB_BOT_TOKEN` | no | a bot from [@BotFather](https://t.me/BotFather) to send the alerts. Press Start in your bot once. Without it, alerts go to Saved Messages, which never makes a sound. |
| `TG_PROXY` | no | such as `socks5://127.0.0.1:1080` |
| `SOHRAB_HOME` | no | where the session and database live (default: `.sohrab` in your home folder) |

```
sohrab login
sohrab run
```

`run` prints the address of the panel. Keep it running to keep watching; after a restart it asks Telegram for what it missed.

Away from the computer, send `/help` to your own Saved Messages to manage rules from the phone.

## On a server

`sohrab serve` keeps watching day and night, and you open the panel from anywhere with a password. You sign in to Telegram in the panel itself. With Docker and a domain name, `docker compose up -d` also gets the HTTPS certificate: see [docs/server.fa.md](docs/server.fa.md) (Persian). The settings are in [.env.example](.env.example).

Know this first: your Telegram session then lives on that server, and whoever administers it can use your account.

## Privacy and safety

- It reads only groups and channels you are already in. Private chats are ignored, and it never joins a chat for you.
- Only messages that match are saved, on your computer, for 90 days unless you change that. The rest stay in memory until you close the program.
- Chats that forbid copying are respected: you get a link, not the text.
- A sender can only be a filter inside chats you picked. Sohrab is not made for following a person around.
- Commands are accepted only from your own Saved Messages.
- With `sohrab run` the panel listens on `127.0.0.1` and needs a key. With `sohrab serve` it needs a password of 12 characters or more and HTTPS, and guessing is limited.
- The files in `.sohrab` sign in as you. Never share them. `sohrab logout` ends the session.

Automating a personal account is allowed by Telegram within its [API terms](https://core.telegram.org/api/terms), but heavy use can get an account limited.

## Development

```
pip install -e ".[dev]"
pytest
ruff check .
sohrab demo --out site
node tests/browser.mjs site shots   # every page at three screen sizes, needs Playwright
```

The panel's source is in `panel-app/` (React and TypeScript). Its build is committed to `sohrab/panel/`, so installing needs no Node; after a change run `npm ci && npm test && npm run build` there.

The matching rules exist twice, in Python and in `panel-app/public/match.js` for the live preview. `tests/cases.json` runs against both.

## Credits

Sohrab grew out of [Yahya](https://github.com/mehdinmz/Yahya) by mehdinmz (MIT), to which I contributed version 2. This is a new code base with the same starting idea. The font is [Vazirmatn](https://github.com/rastikerdar/vazirmatn) (OFL).

MIT licensed.
