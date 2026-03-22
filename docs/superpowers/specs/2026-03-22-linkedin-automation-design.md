# LinkedIn Automation Module — April's First Module

## Overview

A Node.js/TypeScript bot that runs every 15 minutes via node-cron (supervised by PM2), automating LinkedIn connection request management. This is the first standalone module of **April** — Gopi's personal AI assistant (JARVIS-style). Built to work independently now, and be importable by the April core later.

### Runtime Model

This is a **persistent long-running Node.js process** with internal scheduling via `node-cron`. PM2 is only the process supervisor (restart on crash, log management). The bot does NOT exit after each cycle — it stays alive and node-cron triggers cycles internally. This allows in-memory state for the circuit breaker, run lock, and digest scheduling.

## Core Behavior

1. Launch stealth Playwright browser → validate cookie session → auto re-login if expired (with CAPTCHA detection fallback)
2. Scrape pending invitations from the invitation-manager page
3. Accept up to 10 requests per run with human-like delays (2–6s, randomized mouse movements)
4. Send professional & warm icebreaker DM as April — skip DM if request had a note, handle missing names gracefully
5. Log everything to SQLite, send daily digest at 9 PM via Telegram
6. Alert immediately on critical failures, handle most errors automatically

## Tech Stack

- **Runtime:** Node.js with TypeScript
- **Browser automation:** `playwright-extra` + `playwright-extra-plugin-stealth`
- **Database:** SQLite via `better-sqlite3`
- **Scheduler:** `node-cron` (internal) + PM2 (process supervisor)
- **Notifications:** Telegram Bot API
- **Logging:** Structured console + file logging

## Architecture & Module Structure

```
linkedin-automation/
├── src/
│   ├── index.ts              # Entry point — starts scheduler, exports public API
│   ├── scheduler.ts          # node-cron based 15-min cycle manager
│   ├── browser.ts            # Playwright-extra + stealth setup & teardown
│   ├── session.ts            # Cookie save/load/validate + auto re-login + challenge detection
│   ├── scraper.ts            # Scrape invitation-manager page for pending requests
│   ├── actions.ts            # Accept requests + send icebreaker DMs
│   ├── message.ts            # Icebreaker template builder (name/no-name/has-note logic)
│   ├── db.ts                 # SQLite operations — connections table, dedup, stats
│   ├── notify.ts             # Telegram alerts (errors, session expiry, daily digest)
│   ├── logger.ts             # Structured logging (console + file)
│   └── config.ts             # Central config from .env (limits, intervals, tokens)
├── data/                     # Runtime data (gitignored)
│   ├── cookies.json
│   ├── connections.db
│   └── bot.log
├── scripts/
│   └── login.ts              # One-time manual login helper to generate cookies
├── .env                      # Secrets + config (gitignored)
├── .env.example              # Template showing required env vars
├── .gitignore                # Ignore data/, .env, node_modules/, dist/
├── ecosystem.config.js       # PM2 supervisor config
├── tsconfig.json
└── package.json
```

### Module Responsibilities

| Module | Responsibility |
|---|---|
| `index.ts` | Entry point, starts scheduler, exports public API for April integration |
| `scheduler.ts` | node-cron 15-min cycle + separate daily digest cron (`0 21 * * *`), run lock (no overlapping), circuit breaker |
| `browser.ts` | Launch/close Playwright-extra with stealth plugin, browser args |
| `session.ts` | Cookie load/save/validate, auto re-login with credentials, CAPTCHA/challenge detection, retry with backoff |
| `scraper.ts` | Navigate to invitation-manager, extract pending requests (name, headline, profileUrl, hasNote). Detect `hasNote` by checking for message/note preview text element in the invitation card DOM — exact selector TBD during implementation as LinkedIn DOM may vary. |
| `actions.ts` | Accept connection + send DM with human-like delays and mouse movement |
| `message.ts` | Build icebreaker text — with name, without name, skip if has note |
| `db.ts` | SQLite CRUD — connections table, run_logs table, dedup checks, stats queries |
| `notify.ts` | Telegram bot — immediate alerts and daily digest formatting |
| `logger.ts` | Structured logging to console (PM2) + `data/bot.log` with 7-day rotation |
| `config.ts` | Load `.env`, export typed config object with all tunables |
| `scripts/login.ts` | Opens headed browser for manual first-time login, saves cookies |

## Public API (for future April integration)

```typescript
export { runLinkedInCycle } from './scheduler';    // trigger a single cycle on demand
export { getStats, getRecentConnections } from './db';  // query connection data
export { getSessionStatus } from './session';      // check if session is alive
```

When April core is built as a separate project, it imports this module and calls these functions. No rewrite needed.

## Data Flow — Single Run Cycle

```
node-cron triggers cycle
        │
        ▼
  Load cookies → Validate session (navigate to /feed, check for redirect)
        │
        ├── Session valid → continue
        │
        └── Session expired → Auto re-login with stored credentials
                │
                ├── Login success → save new cookies → continue
                └── Login failed (CAPTCHA/challenge) → Telegram alert → abort cycle
        │
        ▼
  Navigate to invitation-manager
        │
        ▼
  Scrape pending requests → list of { name?, headline?, profileUrl, hasNote }
  (hasNote detected by checking for message preview text or "message" indicator in invitation card DOM)
        │
        ▼
  For each request (max 10 per run):
        │
        ├── Check SQLite: already processed? → skip
        │
        ├── Has note attached? → Accept only, NO DM
        │
        └── No note → Accept + send icebreaker
                ├── Has name → "Hi {firstName}, happy to connect..."
                └── No name → "Hey, happy to connect..."
        │
        ▼
  Log to SQLite (connections + run_logs)
        │
        ▼
  Human-like delay (2–6s) between each action
        │
        ▼
  Close browser
        │
        ▼
  Separate node-cron job at 0 21 * * * → send Telegram daily digest
        │
        ▼
  Cycle complete → wait for next cron trigger
```

## SQLite Schema

```sql
CREATE TABLE connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_url TEXT UNIQUE,
  name TEXT,
  headline TEXT,
  had_note BOOLEAN DEFAULT 0,
  message_sent BOOLEAN DEFAULT 0,
  accepted_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE run_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  accepted_count INTEGER DEFAULT 0,
  messages_sent INTEGER DEFAULT 0,
  errors TEXT,
  session_status TEXT
);
```

## Icebreaker Message Logic

### Templates

**With name, no note:**
> "Hi {firstName}, happy to connect with you! I'm April, Gopi's assistant. He's currently caught up with something exciting, but I've let him know. He'll reach out to you soon. Feel free to share anything in the meantime!"

**Without name, no note:**
> "Hey, happy to connect with you! I'm April, Gopi's assistant. He's currently caught up with something exciting, but I've let him know. He'll reach out to you soon. Feel free to share anything in the meantime!"

**Has note:** No message sent. Accept only.

### Rules
- Never send DM if request has a note attached
- Never send duplicate DMs — check SQLite `message_sent` flag
- If DM delivery fails (user disabled messaging) → log silently, continue

### `message.ts` interface
```typescript
function buildIcebreaker(firstName?: string): string
```

Phase 2: this function gets replaced/extended with AI-generated responses via Gemini API.

## Session Management

### Tiered Recovery System

1. **Primary:** Cookie-based session reuse (invisible to LinkedIn, lasts 30–60 days)
2. **Auto-recovery:** When cookies expire → automated re-login with stored credentials + human-like typing, delays, mouse movement
3. **Challenge fallback:** If LinkedIn throws CAPTCHA or security challenge → stop auto-login, send Telegram alert, wait for manual intervention
4. **Hard failure:** If auto-login fails 2 times → stop retrying, Telegram urgent alert

### Credentials in `.env`
```
LINKEDIN_EMAIL=xxx
LINKEDIN_PASSWORD=xxx
```

## Anti-Detection

- `playwright-extra` with stealth plugin (patches ~30 fingerprint signals)
- `navigator.webdriver = false`, realistic canvas fingerprints, Chrome runtime objects
- Random delays between actions: 2–6 seconds
- Randomized mouse movement before clicking (move to random point within button, 10 steps)
- Use `data-testid` selectors over CSS classes (LinkedIn changes classes frequently)
- Max 10 accepts per run — never bulk-process
- Cookie reuse over fresh logins

## Notification System

### Telegram — Immediate Alerts
- Session expired + auto-login failed (CAPTCHA)
- Account restricted / temporarily banned
- Selectors broken — LinkedIn UI changed (3 consecutive scrape failures)

### Telegram — Daily Digest (9 PM)
```
Hey Gopi, here's your LinkedIn update for today:

Accepted: 8 new connections
Icebreakers sent: 6
Skipped (had notes): 2
Total connections managed: 234

Session: Healthy
No errors today.

— April
```

### Silent (logged only)
- DM skipped (user disabled messaging)
- Zero pending requests
- Successful auto-login recovery

### Config
```
TELEGRAM_BOT_TOKEN=xxx
TELEGRAM_CHAT_ID=xxx
DAILY_DIGEST_HOUR=21
```

## Error Handling & Resilience

### Retry Strategy

| Operation | Retries | Backoff | On final failure |
|---|---|---|---|
| Page navigation / load | 2 | 5s, 15s | Abort cycle, Telegram alert |
| Auto re-login | 2 | 30s, 60s | Stop, Telegram alert, wait for manual |
| Accept button click | 1 | 3s | Skip that request, log, continue |
| DM send | 1 | 3s | Mark `message_sent = false`, continue |
| SQLite write | 3 | 1s, 2s, 5s | Log to file, Telegram alert |
| Telegram API | 2 | 5s, 10s | Log to file only |

### Safety Mechanisms

- **Circuit breaker:** 3 consecutive full cycle failures → pause bot for 1 hour, send alert
- **Rate limiting:** Max 10 accepts per run, even if 50+ pending. Daily cap of 50 total accepts tracked via `run_logs` — stops processing if daily cap reached.
- **Run lock:** Only one cycle at a time. If a cycle exceeds 15 min, next trigger skips.
- **Graceful shutdown:** Always close browser on any unhandled error. No orphaned Chromium processes.

### Logging
- Console output for PM2 logs
- File output to `data/bot.log`
- 7-day log rotation
- Structured format: `logger.info('Accepted connection', { name, profileUrl })`

## Deployment — Hetzner VPS

### Server Specs
- **CPU:** 2 vCPU
- **RAM:** 4 GB
- **Disk:** 40 GB
- **IP:** 65.21.149.119

### Resource Usage (estimated)
- Headless Chromium: ~300–500 MB RAM (only during active cycle, ~30–60s every 15 min)
- Node.js process: ~100 MB RAM
- SQLite + logs: negligible disk
- Playwright Chromium binary: ~400 MB disk
- **Total peak:** ~600 MB RAM, ~1 GB disk — well within server capacity

### Deployment Notes
- Install Chromium + system dependencies: `npx playwright install chromium && npx playwright install-deps chromium`
- PM2 as process supervisor (auto-restart on crash)
- Log rotation to prevent disk fill
- Set `DRY_RUN=true` in `.env` for first deployment — scrapes and logs but does not click Accept or send DMs. Validate selectors before going live.
- All timestamps stored in UTC. `DAILY_DIGEST_HOUR` is interpreted in the server's local timezone — set server TZ to match Gopi's timezone (IST: `Asia/Kolkata`) or use UTC and adjust the hour accordingly.

### `.env.example`
```
LINKEDIN_EMAIL=
LINKEDIN_PASSWORD=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
DAILY_DIGEST_HOUR=21
MAX_ACCEPTS_PER_RUN=10
MAX_ACCEPTS_PER_DAY=50
CRON_INTERVAL=*/15 * * * *
DRY_RUN=false
HUMAN_DELAY_MIN=2000
HUMAN_DELAY_MAX=6000
```

## Phase 2 (Future)

- AI-powered conversation replies via Gemini API
- `message.ts` extended to generate contextual responses based on headline/profile
- April core project imports this module via public API
- Additional modules: email handling, calendar, etc.
