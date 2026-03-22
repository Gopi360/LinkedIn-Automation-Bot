# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

LinkedIn automation bot — **April's first module**. Auto-accepts pending connection requests and sends personalized icebreaker DMs. Persistent long-running Node.js process with internal scheduling via node-cron (every 15 min), supervised by PM2. Deployed on Hetzner VPS (2 vCPU, 4GB RAM, 40GB disk).

April is Gopi's (Supriya Gope) personal AI assistant. This module is standalone but designed with clean exported interfaces for future April core integration.

## Tech Stack

- **Runtime:** Node.js with TypeScript
- **Browser automation:** `playwright-extra` + `playwright-extra-plugin-stealth` (anti-detection)
- **Database:** SQLite via `better-sqlite3` (dedup + connection history + run logs)
- **Scheduler:** `node-cron` (internal) + PM2 (process supervisor only)
- **Notifications:** Telegram Bot API (alerts + daily digest)

## Architecture

```
src/
  index.ts        — Entry point, starts scheduler, exports public API
  scheduler.ts    — node-cron 15-min cycle + daily digest cron, run lock, circuit breaker
  browser.ts      — Playwright-extra + stealth setup & teardown
  session.ts      — Cookie save/load/validate + auto re-login + CAPTCHA detection
  scraper.ts      — Scrape pending invitations from LinkedIn invitation-manager
  actions.ts      — Accept requests + send DMs with human-like delays
  message.ts      — Icebreaker template builder (name/no-name/has-note logic)
  db.ts           — SQLite CRUD — connections, run_logs, dedup, stats
  notify.ts       — Telegram alerts (errors, session expiry, daily digest)
  logger.ts       — Structured logging (console + file, 7-day rotation)
  config.ts       — Central config from .env
scripts/
  login.ts        — One-time manual login helper to generate cookies
data/             — Runtime data (gitignored): cookies.json, connections.db, bot.log
```

**Runtime model:** Persistent process — does NOT exit after each cycle. node-cron triggers cycles internally. PM2 only restarts on crash.

**Flow:** node-cron triggers → load cookies → validate session (auto re-login if expired) → scrape invitation-manager → accept up to 10 requests with human-like delays → send icebreaker (skip if request had a note) → log to SQLite → wait for next trigger.

**Public API for April integration:** `runLinkedInCycle()`, `getStats()`, `getRecentConnections()`, `getSessionStatus()`

## Key Design Constraints

- **Anti-detection:** Always use `playwright-extra` with stealth plugin, never raw Playwright. Use `data-testid` selectors over CSS classes. Human-like delays (2–6s), randomized mouse movements.
- **Rate limits:** Max 10 accepts per run, 50 per day. Never bulk-process.
- **Session management:** Cookie reuse as primary. Auto re-login with stored credentials as fallback. Manual intervention only on CAPTCHA/challenge.
- **SQLite dedup:** Always check `profile_url` uniqueness before accepting.
- **DM logic:** No DM if request has a note attached. No name → send icebreaker without name.

## Build & Run Commands

```bash
npm install                          # Install dependencies
npm run build                        # Compile TypeScript to dist/
npm start                            # Start the bot (persistent process)
pm2 start ecosystem.config.js       # Start with PM2 supervisor
pm2 logs linkedin-bot                # View logs
npx playwright install chromium      # Install browser
npx playwright install-deps chromium # Install system dependencies (Linux)
```

## Sensitive Files (gitignored)

- `data/cookies.json` — LinkedIn session cookies
- `data/connections.db` — SQLite database
- `data/bot.log` — Log file
- `.env` — LinkedIn credentials, Telegram token, config

## Design Spec

Full design document: `docs/superpowers/specs/2026-03-22-linkedin-automation-design.md`
