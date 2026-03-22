Good call going deep on this one — it's the most powerful option since you own every piece of it. Let me break it all down properly.

Here's the runtime flow of how the system works end-to-end:---

![playwright_linkedin_bot_flow.svg](playwright_linkedin_bot_flow.svg)

## The full tech breakdown

### Core language choice: Node.js (TypeScript)

Given your existing stack, Node.js is the obvious fit. You already know it, and `playwright` has a first-class Node SDK. Use TypeScript for this — the type safety saves you debugging headaches when scraping dynamic DOM structures.

---

### The anti-detection setup — this is the critical part

Vanilla Playwright gets detected by LinkedIn within minutes. You need `playwright-extra` with the stealth plugin, which patches ~30 browser fingerprint signals:

```bash
npm install playwright-extra playwright-extra-plugin-stealth
```

```typescript
import { chromium } from 'playwright-extra';
import StealthPlugin from 'playwright-extra-plugin-stealth';

chromium.use(StealthPlugin());

const browser = await chromium.launch({
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-blink-features=AutomationControlled',
    '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  ]
});
```

The stealth plugin handles `navigator.webdriver = false`, realistic canvas fingerprints, proper Chrome runtime objects, and WebGL vendor strings — the main signals LinkedIn checks.

---

### Session management — the key to longevity

You log in manually once, save the cookies, and reuse them forever (until LinkedIn expires the session, typically 30–60 days):

```typescript
import fs from 'fs';

const COOKIE_FILE = './data/cookies.json';

async function saveSession(context) {
  const cookies = await context.cookies();
  fs.writeFileSync(COOKIE_FILE, JSON.stringify(cookies));
}

async function loadSession(context) {
  if (!fs.existsSync(COOKIE_FILE)) return false;
  const cookies = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf-8'));
  await context.addCookies(cookies);
  return true;
}

async function isSessionValid(page) {
  await page.goto('https://www.linkedin.com/feed/');
  return page.url().includes('/feed/'); // redirect to login = expired
}
```

When the session expires, the script sends you a Telegram alert: "LinkedIn session expired, need manual re-login." You SSH in, run a one-time login script, cookies get saved, and the bot resumes. Takes 2 minutes.

---

### The scraper logic

LinkedIn's "Manage Invitations" page at `linkedin.com/mynetwork/invitation-manager/` lists all pending requests. The DOM structure is relatively stable — you target by `data-testid` attributes rather than CSS classes (which change frequently):

```typescript
async function getPendingRequests(page) {
  await page.goto('https://www.linkedin.com/mynetwork/invitation-manager/');
  await page.waitForSelector('[data-testid="invitation-accept-btn"]', { timeout: 10000 });
  
  const requests = await page.$$eval('.invitation-card', cards =>
    cards.map(card => ({
      name: card.querySelector('.invitation-card__title')?.textContent?.trim(),
      headline: card.querySelector('.invitation-card__subtitle')?.textContent?.trim(),
      profileUrl: card.querySelector('a.invitation-card__picture-link')?.href,
      acceptBtn: card.querySelector('[data-testid="invitation-accept-btn"]')
    }))
  );
  return requests;
}
```

---

### Human behaviour simulation — critical for survival

This is what separates a bot that lasts weeks from one that gets banned in a day:

```typescript
// Random delay between actions (mimics human reading time)
const humanDelay = (min = 2000, max = 6000) =>
  new Promise(r => setTimeout(r, Math.random() * (max - min) + min));

// Randomised mouse movement before clicking
async function humanClick(page, selector) {
  const el = await page.$(selector);
  const box = await el.boundingBox();
  // Move to random point within the button
  await page.mouse.move(
    box.x + box.width * (0.3 + Math.random() * 0.4),
    box.y + box.height * (0.3 + Math.random() * 0.4),
    { steps: 10 }
  );
  await humanDelay(300, 800);
  await el.click();
}

// Throttle: max 10 accepts per run, stop if something seems off
const MAX_ACCEPTS_PER_RUN = 10;
```

Never process all pending requests in one run. Cap it at 10, spread across natural intervals with random delays between each action.

---

### SQLite dedup table

```sql
CREATE TABLE IF NOT EXISTS connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_url TEXT UNIQUE,
  name TEXT,
  headline TEXT,
  accepted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  message_sent BOOLEAN DEFAULT 0
);
```

Before accepting, check `SELECT 1 FROM connections WHERE profile_url = ?`. This prevents double-messaging if someone re-sends a request, and gives you a full history of who the bot accepted.

---

### The icebreaker message (with personalisation)

```typescript
function buildIcebreaker(firstName: string, headline: string): string {
  return `Hey ${firstName}! Thanks for connecting.

Just a heads up — Supriya's currently swamped, but I'll make sure he sees your request. He personally reviews every connection and will reach out when he's free.

In the meantime, feel free to share what's on your mind — great conversations always get a reply. 🤝`;
}
```

You can optionally pipe `headline` into a Gemini call for a single personalised line — e.g. if they're a "Founder at X", the opener could reference that. That's a Phase 2 upgrade.

---

### Project structure on Hetzner

```
linkedin-bot/
├── src/
│   ├── index.ts          # Main entry point
│   ├── browser.ts        # Playwright setup + stealth
│   ├── session.ts        # Cookie save/load/validate
│   ├── scraper.ts        # Scrape pending requests
│   ├── actions.ts        # Accept + DM logic
│   ├── db.ts             # SQLite operations
│   └── notify.ts         # Telegram alerts
├── data/
│   ├── cookies.json      # LinkedIn session (gitignored)
│   └── connections.db    # SQLite database
├── package.json
└── ecosystem.config.js   # PM2 config
```

PM2 handles keeping the process alive and running on server restart:

```javascript
// ecosystem.config.js
module.exports = {
  apps: [{
    name: 'linkedin-bot',
    script: 'dist/index.js',
    cron_restart: '*/15 * * * *',  // run every 15 min
    autorestart: false,             // don't loop, just run on schedule
    watch: false
  }]
};
```

---

### Risk summary — be realistic about this

| Risk | Level | Mitigation |
|---|---|---|
| LinkedIn detects automation | Medium | Stealth plugin + human delays + session reuse |
| LinkedIn UI changes break selectors | Medium | Use `data-testid` attrs, monitor for failures |
| Session cookie expires | Low | Telegram alert triggers manual re-login |
| Account restriction/ban | Low-Medium | Keep volume low (10 accepts/run, 15 min intervals) |

The honest truth: this works well at personal account scale (0–20 requests/day). If Supriya is getting 100+ requests/day and you crank the rate up, the risk goes up meaningfully. For personal/professional networking volume, you'll be fine.

---

### Effort to build this

Realistically 2–3 days of focused work given your Node.js experience. The hardest part isn't the code — it's the first time you get the stealth setup right and validate that LinkedIn doesn't detect the browser. Once that's confirmed working, the rest is just glue code.

Want me to scaffold out the full TypeScript project with all the files?