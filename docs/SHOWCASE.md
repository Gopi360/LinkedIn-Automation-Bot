# LinkedIn Automation Bot — April's First Module

> A showcase document for LinkedIn posts and portfolio. Contains project overview, technical details, and content ready to use.

---

## Project Summary

**Built a fully autonomous LinkedIn networking bot** that runs 24/7 on a cloud server, automatically accepting connection requests and sending personalized icebreaker messages — handling my entire LinkedIn networking while I focus on building.

This is the first module of **April**, my personal AI assistant (think JARVIS, but for a developer's daily life).

---

## LinkedIn Post (Ready to Copy)

### Version 1: Technical Showcase

```
I built an AI assistant that handles my LinkedIn networking for me.

Here's what it does:
- Runs every 15 minutes on my cloud server
- Auto-detects and accepts pending connection requests
- Sends personalized icebreaker DMs (skips if the request has a note)
- Logs everything to a database for analytics
- Sends me a daily digest via Telegram at 9 PM
- Has a circuit breaker — if something goes wrong 3 times, it pauses and alerts me

Tech stack:
- TypeScript + Node.js
- Playwright with stealth plugin (anti-detection)
- SQLite for persistence
- Telegram Bot API for notifications
- PM2 on a Hetzner VPS (always running)

The hardest part wasn't the code — it was reverse-engineering LinkedIn's obfuscated DOM. They randomize CSS class names, so I had to build selectors entirely from aria-label attributes and DOM tree walking.

1,200+ lines of TypeScript across 12 modules. Designed with clean exported APIs so my future AI assistant "April" can orchestrate it.

This is just module #1. Next up: AI-powered conversation replies via Gemini API.

What would you automate if you could?

#automation #typescript #nodejs #playwright #linkedin #buildinpublic #ai
```

### Version 2: Story-Driven (Shorter)

```
I got tired of manually accepting LinkedIn connection requests every day.

So I built a bot that does it for me.

It runs on a $5/month cloud server, checks every 15 minutes, accepts requests with human-like behavior (random delays, mouse movements), and sends a warm icebreaker message.

If someone sent a note with their request? It accepts but stays quiet — they already started the conversation.

I get a Telegram summary every night:
"8 new connections today, 6 icebreakers sent, 2 had notes. No errors."

Built with TypeScript, Playwright stealth, and SQLite. The whole thing is 1,200 lines and runs itself.

This is the first piece of April — my personal AI assistant I'm building from scratch.

#buildinpublic #automation #typescript #ai
```

---

## Key Metrics

| Metric | Value |
|--------|-------|
| Total lines of code | 1,235 |
| TypeScript modules | 12 (+ 2 scripts) |
| Git commits | 23 |
| Dependencies | 7 (minimal) |
| Server cost | ~$5/month (Hetzner CX21) |
| Cycle frequency | Every 15 minutes |
| Max accepts per run | 10 |
| Daily cap | 50 accepts |
| Anti-detection features | 30+ fingerprint patches via stealth plugin |

---

## Architecture

```
                    +-------------------+
                    |   node-cron       |
                    |  (every 15 min)   |
                    +--------+----------+
                             |
                    +--------v----------+
                    |  Load Cookies     |
                    |  Validate Session |
                    +--------+----------+
                             |
                    +--------v----------+
                    | Playwright Stealth|
                    | (anti-detection)  |
                    +--------+----------+
                             |
                    +--------v----------+
                    | Scrape Invitations|
                    | (aria-label DOM)  |
                    +--------+----------+
                             |
              +--------------+--------------+
              |                             |
    +---------v---------+     +-------------v---------+
    | Accept Connection |     |   Send Icebreaker DM  |
    | (human-like click)|     | (skip if has note)    |
    +---------+---------+     +-------------+---------+
              |                             |
              +--------------+--------------+
                             |
                    +--------v----------+
                    |  Log to SQLite    |
                    |  (dedup + stats)  |
                    +--------+----------+
                             |
                    +--------v----------+
                    | Telegram Digest   |
                    |  (daily @ 9 PM)   |
                    +-------------------+
```

---

## Module Structure

```
src/
  config.ts       — Environment config with typed loading
  logger.ts       — Structured logging with 7-day rotation
  db.ts           — SQLite (sql.js) — connections, run logs, dedup, stats
  notify.ts       — Telegram Bot API — alerts + daily digest
  message.ts      — Icebreaker template builder
  browser.ts      — Playwright-extra + stealth plugin setup
  session.ts      — Cookie management + auto re-login + CAPTCHA detection
  scraper.ts      — Invitation page scraper with aria-label selectors
  actions.ts      — Accept + DM with human-like delays & mouse movement
  scheduler.ts    — Cron cycle, run lock, circuit breaker
  index.ts        — Entry point + public API exports
scripts/
  login.ts        — One-time manual login helper
```

---

## Technical Highlights (for portfolio)

### 1. Anti-Detection Engineering
LinkedIn actively detects and blocks automation. This bot uses `playwright-extra` with the stealth plugin, which patches 30+ browser fingerprint signals including `navigator.webdriver`, canvas fingerprints, WebGL vendors, and Chrome runtime objects. Every action has randomized delays (2-6 seconds) and human-like mouse movements.

### 2. Resilient DOM Scraping
LinkedIn obfuscates CSS class names with random hashes (e.g., `_527a0782 _97698c20`). Instead of brittle class selectors, the bot uses `aria-label` attributes and DOM tree walking to find elements. This approach survives LinkedIn UI updates that break class-based scrapers.

### 3. Smart DM Logic
The bot doesn't spam. If someone sends a note with their connection request, it accepts but does NOT send a DM — they already started the conversation. If the name is available, the message is personalized. If not, it falls back gracefully.

### 4. Circuit Breaker Pattern
After 3 consecutive failures, the bot automatically pauses for 1 hour and sends a Telegram alert. This prevents cascading failures and protects the LinkedIn account from being flagged for erratic behavior.

### 5. Clean API Design
Built as a standalone module with exported interfaces (`runLinkedInCycle()`, `getStats()`, `getRecentConnections()`, `getSessionStatus()`) so it can be imported and orchestrated by the future "April" AI assistant core.

### 6. Cross-Platform SQLite
Switched from `better-sqlite3` (native C++ addon requiring build tools) to `sql.js` (pure WebAssembly) — runs identically on Windows dev machines and Linux servers without compilation.

---

## Screenshots Available

The following screenshots are in the `data/` folder and can be used in portfolio/LinkedIn:

1. **`data/invitation-page.png`** — LinkedIn invitation manager showing 9 pending requests before the bot processed them
2. **`data/profile-page.png`** — A connection's profile page showing the Message button the bot clicks
3. **`data/dm-after-click.png`** — The DM compose window with the icebreaker message ready to send
4. **`playwright_linkedin_bot_flow.svg`** — Architecture flow diagram (SVG, dark theme)

---

## What's Next (Phase 2)

- AI-powered replies using Gemini API — contextual responses based on the person's headline and profile
- April core orchestration — this module becomes one of many that April controls
- Additional modules: email automation, calendar management, conversation engine
