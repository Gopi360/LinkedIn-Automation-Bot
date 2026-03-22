# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

LinkedIn automation bot that auto-accepts pending connection requests and sends personalized icebreaker DMs. Runs on a Hetzner VPS via PM2 cron (every 15 minutes). Built with Node.js/TypeScript.

## Tech Stack

- **Runtime:** Node.js with TypeScript
- **Browser automation:** `playwright-extra` + `playwright-extra-plugin-stealth` (anti-detection)
- **Database:** SQLite (dedup + connection history)
- **Process manager:** PM2 with cron-based scheduling
- **Notifications:** Telegram alerts (session expiry, errors)

## Architecture

```
src/
  index.ts       — Entry point, orchestrates the run cycle
  browser.ts     — Playwright launch with stealth plugin config
  session.ts     — Cookie-based session save/load/validate
  scraper.ts     — Scrape pending invitations from LinkedIn
  actions.ts     — Accept requests + send DMs
  db.ts          — SQLite operations (connections table)
  notify.ts      — Telegram bot alerts
data/
  cookies.json   — Saved LinkedIn session cookies (gitignored)
  connections.db — SQLite database
```

**Flow:** Launch stealth browser → load saved cookies → validate session (redirect check) → scrape invitation-manager page → accept up to 10 requests per run with human-like delays → send icebreaker DM → log to SQLite → exit.

## Key Design Constraints

- **Anti-detection is critical:** Always use `playwright-extra` with stealth plugin, never raw Playwright. Use `data-testid` selectors over CSS classes (LinkedIn changes classes frequently).
- **Human behavior simulation:** Random delays (2–6s between actions), randomized mouse movements, max 10 accepts per run. Never process all pending requests at once.
- **Session reuse over re-login:** Bot uses saved cookies, not credentials. Manual re-login only when session expires (30–60 day cycle). Session expiry triggers a Telegram alert.
- **SQLite dedup:** Always check `profile_url` uniqueness before accepting to prevent double-messaging on re-sent requests.

## Build & Run Commands

```bash
npm install              # Install dependencies
npm run build            # Compile TypeScript to dist/
npm start                # Run the bot once
pm2 start ecosystem.config.js   # Start scheduled runs (every 15 min)
pm2 logs linkedin-bot    # View logs
```

## Sensitive Files (gitignored)

- `data/cookies.json` — LinkedIn session cookies
- `data/connections.db` — SQLite database
- `.env` — Telegram bot token, any config secrets
