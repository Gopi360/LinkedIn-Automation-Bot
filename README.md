# LinkedIn Automation Bot

> **April's first module** — an autonomous LinkedIn networking bot that accepts connection requests and sends personalized icebreaker DMs, running 24/7 on a cloud server.

April is my personal AI assistant (think JARVIS for a developer's daily life). This is module #1.

![Architecture Flow](playwright_linkedin_bot_flow.svg)

---

## What It Does

- Runs every **15 minutes** on a Hetzner VPS via node-cron + PM2
- Scrapes pending connection requests from LinkedIn's invitation manager
- **Accepts** up to 10 requests per cycle with human-like delays and mouse movements
- **Sends personalized icebreaker DMs** — skips if the request already has a note attached
- Logs every connection to **SQLite** for dedup and analytics
- Sends a **daily Telegram digest** at 9 PM with stats
- **Circuit breaker** — auto-pauses for 1 hour after 3 consecutive failures

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js + TypeScript |
| Browser Automation | Playwright-extra + stealth plugin (30+ anti-detection patches) |
| Database | SQLite via sql.js (pure WebAssembly, zero native deps) |
| Scheduler | node-cron (internal) + PM2 (process supervisor) |
| Notifications | Telegram Bot API |
| Hosting | Hetzner VPS (2 vCPU, 4 GB RAM) |

## Architecture

```
src/
  config.ts       — Typed environment config from .env
  logger.ts       — Structured logging with 7-day file rotation
  db.ts           — SQLite CRUD — connections, run logs, dedup, stats
  notify.ts       — Telegram alerts + daily digest formatting
  message.ts      — Icebreaker template builder (name/no-name/has-note)
  browser.ts      — Playwright-extra + stealth plugin setup & teardown
  session.ts      — Cookie save/load/validate + auto re-login + CAPTCHA detection
  scraper.ts      — Invitation page scraper using aria-label selectors
  actions.ts      — Accept + DM with human-like delays & randomized mouse movement
  scheduler.ts    — node-cron cycles, run lock, circuit breaker, daily digest
  index.ts        — Entry point, public API exports, graceful shutdown
scripts/
  login.ts        — One-time manual login helper (auto-detects successful login)
```

## How It Works

```
node-cron trigger (every 15 min)
        |
        v
  Load cookies --> Validate session (navigate to /feed)
        |
        +-- Valid --> Continue
        +-- Expired --> Auto re-login with stored credentials
                |
                +-- Success --> Save new cookies, continue
                +-- CAPTCHA --> Telegram alert, abort cycle
        |
        v
  Navigate to invitation-manager
        |
        v
  Scrape pending requests (name, headline, profileUrl, hasNote)
        |
        v
  For each request (max 10/run, 50/day):
        |
        +-- Already in SQLite? --> Skip
        +-- Has note? --> Accept only, no DM
        +-- No note --> Accept + send icebreaker DM
        |
        v
  Log to SQLite + wait for next cycle
        |
  Daily at 9 PM --> Telegram digest
```

## Anti-Detection

This isn't a naive scraper. LinkedIn actively detects and blocks automation.

- **Stealth plugin** — patches `navigator.webdriver`, canvas fingerprints, WebGL vendors, Chrome runtime objects, and 25+ other signals
- **Human-like behavior** — randomized delays (2–6s), mouse movements with random trajectories (8–12 steps to reach a button)
- **Aria-label selectors** — LinkedIn obfuscates CSS classes with random hashes. This bot uses `aria-label` attributes and DOM tree walking, which survive UI updates
- **Rate limiting** — max 10 accepts per run, 50 per day. Never bulk-processes
- **Cookie reuse** — session cookies last 30–60 days, avoiding repeated logins

## Smart DM Logic

```typescript
// Request has a note? They started the conversation — just accept, no DM
// Has name? → "Hi {firstName}, happy to connect..."
// No name?  → "Hey, happy to connect..."
// DM failed? → Log silently, continue to next
```

## Setup

### Prerequisites

- Node.js 20+
- Chromium (installed via Playwright)

### Install

```bash
git clone <repo>
cd linkedin-automation
npm install
npx playwright install chromium
npx playwright install-deps chromium  # Linux only
```

### Configure

```bash
cp .env.example .env
# Edit .env with your credentials
```

Required environment variables:

```
LINKEDIN_EMAIL=         # LinkedIn login email
LINKEDIN_PASSWORD=      # LinkedIn password
TELEGRAM_BOT_TOKEN=     # From @BotFather on Telegram
TELEGRAM_CHAT_ID=       # Your Telegram user/chat ID
```

### First-Time Login

Generate session cookies by logging in manually:

```bash
npm run login
# Browser opens → log in to LinkedIn → cookies auto-saved when feed loads
```

### Run

```bash
npm run build           # Compile TypeScript
npm start               # Start (persistent process with internal scheduling)

# Or with PM2:
pm2 start ecosystem.config.js
pm2 logs linkedin-bot
```

### Dry Run

Set `DRY_RUN=true` in `.env` to scrape and log without clicking anything on LinkedIn. Useful for validating selectors before going live.

## Public API

Designed for future April core integration:

```typescript
import { runLinkedInCycle } from './scheduler';   // Trigger a cycle on demand
import { getStats, getRecentConnections } from './db';  // Query connection data
import { getSessionStatus } from './session';     // Check session health
```

## Safety & Resilience

| Mechanism | Description |
|-----------|------------|
| **Circuit breaker** | 3 consecutive failures → pause 1 hour + Telegram alert |
| **Run lock** | Only one cycle at a time — next trigger skips if previous is still running |
| **Daily cap** | Stops processing after 50 accepts per day |
| **Graceful shutdown** | Always closes browser on error — no orphaned Chromium processes |
| **CAPTCHA detection** | Detects security challenges, stops auto-login, alerts via Telegram |

## Project Stats

- **1,235** lines of TypeScript
- **12** modules + 2 utility scripts
- **23** commits
- **7** dependencies (minimal footprint)
- **~$5/month** server cost

## What's Next

- [ ] AI-powered conversation replies via Gemini API
- [ ] Context-aware messages based on headline/profile data
- [ ] April core orchestration — this becomes one module of many
- [ ] Additional modules: email automation, calendar, conversation engine

## Disclaimer

This project is built for **personal use and educational purposes**. Use responsibly and at your own risk. Automated interaction with LinkedIn may violate their Terms of Service.

---

## Project Docs

- [CLAUDE.md](CLAUDE.md) — Development guidelines and architecture reference for AI-assisted coding
- [Design Spec](docs/superpowers/specs/2026-03-22-linkedin-automation-design.md) — Full design document with data flows, schemas, and error handling
- [Implementation Plan](docs/superpowers/plans/2026-03-22-linkedin-automation.md) — Step-by-step build plan (14 tasks)
- [Showcase](docs/SHOWCASE.md) — LinkedIn post drafts and portfolio content

---

**Built by [Supriya Gope](https://github.com/Gopi6069)** as the first module of April — a personal AI assistant.
