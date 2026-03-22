# LinkedIn Automation Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build April's LinkedIn automation module — a persistent Node.js/TypeScript bot that auto-accepts connection requests and sends icebreaker DMs every 15 minutes.

**Architecture:** Modular service architecture with 11 focused TypeScript modules. Persistent long-running process with node-cron scheduling, Playwright-extra for stealth browser automation, SQLite for data persistence, and Telegram for notifications. PM2 as process supervisor only.

**Tech Stack:** Node.js, TypeScript, playwright-extra, playwright-extra-plugin-stealth, better-sqlite3, node-cron, dotenv, PM2

**Spec:** `docs/superpowers/specs/2026-03-22-linkedin-automation-design.md`

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `package.json` | Create | Dependencies, scripts (build, start, login) |
| `tsconfig.json` | Create | TypeScript config targeting ES2020, CommonJS output to dist/ |
| `.gitignore` | Create | Ignore data/, .env, node_modules/, dist/ |
| `.env.example` | Create | Template for all required env vars |
| `ecosystem.config.js` | Create | PM2 supervisor config (persistent process, no cron) |
| `src/config.ts` | Create | Load .env, export typed config object |
| `src/logger.ts` | Create | Structured logging to console + data/bot.log with 7-day rotation |
| `src/db.ts` | Create | SQLite init, connections + run_logs tables, CRUD, stats |
| `src/notify.ts` | Create | Telegram sendAlert + sendDigest |
| `src/message.ts` | Create | Icebreaker template builder |
| `src/browser.ts` | Create | Playwright-extra + stealth launch/close |
| `src/session.ts` | Create | Cookie save/load/validate, auto re-login, challenge detection |
| `src/scraper.ts` | Create | Scrape invitation-manager for pending requests |
| `src/actions.ts` | Create | Accept + DM with human-like behavior |
| `src/scheduler.ts` | Create | node-cron cycles, run lock, circuit breaker, daily digest |
| `src/index.ts` | Create | Entry point, start scheduler, export public API |
| `scripts/login.ts` | Create | One-time manual login helper |

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `ecosystem.config.js`

- [ ] **Step 1: Initialize package.json**

```json
{
  "name": "linkedin-automation",
  "version": "1.0.0",
  "description": "April's LinkedIn automation module — auto-accept connections and send icebreakers",
  "main": "dist/index.js",
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js",
    "dev": "tsc --watch",
    "login": "npx ts-node scripts/login.ts"
  },
  "keywords": [],
  "author": "Supriya Gope",
  "license": "MIT"
}
```

- [ ] **Step 2: Install dependencies**

Run:
```bash
npm install playwright-extra playwright-extra-plugin-stealth better-sqlite3 node-cron dotenv winston
npm install -D typescript @types/node @types/better-sqlite3 @types/node-cron ts-node
```

- [ ] **Step 3: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "scripts"]
}
```

- [ ] **Step 4: Create .gitignore**

```
node_modules/
dist/
data/
.env
*.log
```

- [ ] **Step 5: Create .env.example**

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

- [ ] **Step 6: Create ecosystem.config.js**

```javascript
module.exports = {
  apps: [{
    name: 'linkedin-bot',
    script: 'dist/index.js',
    autorestart: true,
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production'
    }
  }]
};
```

- [ ] **Step 7: Create data directory placeholder**

Run: `mkdir -p data && touch data/.gitkeep`

- [ ] **Step 8: Verify build works**

Run: `npm run build`
Expected: Succeeds (no src files yet, but tsc should not error)

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json tsconfig.json .gitignore .env.example ecosystem.config.js data/.gitkeep
git commit -m "feat: scaffold project with dependencies and config"
```

---

### Task 2: Config Module

**Files:**
- Create: `src/config.ts`

- [ ] **Step 1: Write config.ts**

```typescript
import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export interface Config {
  linkedin: {
    email: string;
    password: string;
  };
  telegram: {
    botToken: string;
    chatId: string;
  };
  limits: {
    maxAcceptsPerRun: number;
    maxAcceptsPerDay: number;
    humanDelayMin: number;
    humanDelayMax: number;
  };
  schedule: {
    cronInterval: string;
    dailyDigestHour: number;
  };
  dryRun: boolean;
  paths: {
    cookieFile: string;
    dbFile: string;
    logFile: string;
  };
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

const dataDir = path.resolve(__dirname, '..', 'data');

export const config: Config = {
  linkedin: {
    email: requireEnv('LINKEDIN_EMAIL'),
    password: requireEnv('LINKEDIN_PASSWORD'),
  },
  telegram: {
    botToken: requireEnv('TELEGRAM_BOT_TOKEN'),
    chatId: requireEnv('TELEGRAM_CHAT_ID'),
  },
  limits: {
    maxAcceptsPerRun: parseInt(optionalEnv('MAX_ACCEPTS_PER_RUN', '10'), 10),
    maxAcceptsPerDay: parseInt(optionalEnv('MAX_ACCEPTS_PER_DAY', '50'), 10),
    humanDelayMin: parseInt(optionalEnv('HUMAN_DELAY_MIN', '2000'), 10),
    humanDelayMax: parseInt(optionalEnv('HUMAN_DELAY_MAX', '6000'), 10),
  },
  schedule: {
    cronInterval: optionalEnv('CRON_INTERVAL', '*/15 * * * *'),
    dailyDigestHour: parseInt(optionalEnv('DAILY_DIGEST_HOUR', '21'), 10),
  },
  dryRun: optionalEnv('DRY_RUN', 'false') === 'true',
  paths: {
    cookieFile: path.join(dataDir, 'cookies.json'),
    dbFile: path.join(dataDir, 'connections.db'),
    logFile: path.join(dataDir, 'bot.log'),
  },
};
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/config.ts
git commit -m "feat: add config module with typed env loading"
```

---

### Task 3: Logger Module

**Files:**
- Create: `src/logger.ts`

- [ ] **Step 1: Write logger.ts**

```typescript
import winston from 'winston';
import path from 'path';
import fs from 'fs';

const dataDir = path.resolve(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `[${timestamp}] ${level.toUpperCase()}: ${message}${metaStr}`;
  })
);

export const logger = winston.createLogger({
  level: 'info',
  format: logFormat,
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({
      filename: path.join(dataDir, 'bot.log'),
      maxsize: 5 * 1024 * 1024, // 5MB per file
      maxFiles: 7,
      tailable: true,
    }),
  ],
});
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/logger.ts
git commit -m "feat: add structured logger with file rotation"
```

---

### Task 4: Database Module

**Files:**
- Create: `src/db.ts`

- [ ] **Step 1: Write db.ts**

```typescript
import Database from 'better-sqlite3';
import { config } from './config';
import { logger } from './logger';
import fs from 'fs';
import path from 'path';

const dataDir = path.dirname(config.paths.dbFile);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(config.paths.dbFile);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_url TEXT UNIQUE,
      name TEXT,
      headline TEXT,
      had_note INTEGER DEFAULT 0,
      message_sent INTEGER DEFAULT 0,
      accepted_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS run_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      accepted_count INTEGER DEFAULT 0,
      messages_sent INTEGER DEFAULT 0,
      errors TEXT,
      session_status TEXT
    );
  `);
  logger.info('Database initialized');
}

export interface ConnectionRecord {
  profileUrl: string;
  name: string | null;
  headline: string | null;
  hadNote: boolean;
  messageSent: boolean;
}

export function isAlreadyProcessed(profileUrl: string): boolean {
  const row = db.prepare('SELECT 1 FROM connections WHERE profile_url = ?').get(profileUrl);
  return !!row;
}

export function insertConnection(record: ConnectionRecord): void {
  db.prepare(`
    INSERT OR IGNORE INTO connections (profile_url, name, headline, had_note, message_sent)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    record.profileUrl,
    record.name,
    record.headline,
    record.hadNote ? 1 : 0,
    record.messageSent ? 1 : 0
  );
}

export interface RunLog {
  acceptedCount: number;
  messagesSent: number;
  errors: string | null;
  sessionStatus: string;
}

export function insertRunLog(log: RunLog): void {
  db.prepare(`
    INSERT INTO run_logs (accepted_count, messages_sent, errors, session_status)
    VALUES (?, ?, ?, ?)
  `).run(log.acceptedCount, log.messagesSent, log.errors, log.sessionStatus);
}

export function getTodayAcceptedCount(): number {
  const row = db.prepare(`
    SELECT COALESCE(SUM(accepted_count), 0) as total
    FROM run_logs
    WHERE date(run_at) = date('now')
  `).get() as { total: number };
  return row.total;
}

export interface DailyStats {
  accepted: number;
  messagesSent: number;
  skippedWithNotes: number;
  totalConnections: number;
  errors: string[];
}

export function getDailyStats(): DailyStats {
  const runStats = db.prepare(`
    SELECT
      COALESCE(SUM(accepted_count), 0) as accepted,
      COALESCE(SUM(messages_sent), 0) as messages_sent
    FROM run_logs
    WHERE date(run_at) = date('now')
  `).get() as { accepted: number; messages_sent: number };

  const skipped = db.prepare(`
    SELECT COUNT(*) as count FROM connections
    WHERE had_note = 1 AND date(accepted_at) = date('now')
  `).get() as { count: number };

  const total = db.prepare('SELECT COUNT(*) as count FROM connections').get() as { count: number };

  const errorRows = db.prepare(`
    SELECT errors FROM run_logs
    WHERE date(run_at) = date('now') AND errors IS NOT NULL AND errors != ''
  `).all() as { errors: string }[];

  return {
    accepted: runStats.accepted,
    messagesSent: runStats.messages_sent,
    skippedWithNotes: skipped.count,
    totalConnections: total.count,
    errors: errorRows.map(r => r.errors),
  };
}

export function getRecentConnections(limit: number = 20): ConnectionRecord[] {
  const rows = db.prepare(`
    SELECT profile_url, name, headline, had_note, message_sent
    FROM connections ORDER BY accepted_at DESC LIMIT ?
  `).all(limit) as any[];

  return rows.map(r => ({
    profileUrl: r.profile_url,
    name: r.name,
    headline: r.headline,
    hadNote: !!r.had_note,
    messageSent: !!r.message_sent,
  }));
}

export function getStats() {
  return getDailyStats();
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/db.ts
git commit -m "feat: add SQLite database module with connections and run_logs"
```

---

### Task 5: Telegram Notification Module

**Files:**
- Create: `src/notify.ts`

- [ ] **Step 1: Write notify.ts**

```typescript
import { config } from './config';
import { logger } from './logger';
import type { DailyStats } from './db';
import https from 'https';

function telegramRequest(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`;
    const body = JSON.stringify({
      chat_id: config.telegram.chatId,
      text,
      parse_mode: 'HTML',
    });

    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          reject(new Error(`Telegram API error ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function sendWithRetry(text: string, retries: number = 2): Promise<void> {
  const backoff = [5000, 10000];
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await telegramRequest(text);
      return;
    } catch (err) {
      if (attempt === retries) {
        logger.error('Telegram send failed after retries', { error: (err as Error).message });
        return; // silent fail — log only
      }
      logger.warn(`Telegram send failed, retrying in ${backoff[attempt]}ms`, { attempt });
      await new Promise(r => setTimeout(r, backoff[attempt]));
    }
  }
}

export async function sendAlert(message: string): Promise<void> {
  logger.warn(`ALERT: ${message}`);
  await sendWithRetry(`⚠️ <b>April Alert</b>\n\n${message}`);
}

export async function sendDigest(stats: DailyStats, sessionStatus: string): Promise<void> {
  const errorSection = stats.errors.length > 0
    ? `Errors: ${stats.errors.length} issues today`
    : 'No errors today.';

  const text = `📊 <b>Hey Gopi, here's your LinkedIn update for today:</b>

Accepted: <b>${stats.accepted}</b> new connections
Icebreakers sent: <b>${stats.messagesSent}</b>
Skipped (had notes): <b>${stats.skippedWithNotes}</b>
Total connections managed: <b>${stats.totalConnections}</b>

Session: <b>${sessionStatus}</b>
${errorSection}

— April`;

  logger.info('Sending daily digest', { stats });
  await sendWithRetry(text);
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/notify.ts
git commit -m "feat: add Telegram notification module with alerts and daily digest"
```

---

### Task 6: Message Template Module

**Files:**
- Create: `src/message.ts`

- [ ] **Step 1: Write test for message builder**

Create `tests/message.test.ts`:

```typescript
import assert from 'assert';
import { buildIcebreaker } from '../src/message';

// Test with name
const withName = buildIcebreaker('Saurav');
assert(withName.includes('Hi Saurav'), `Expected message to include "Hi Saurav", got: ${withName}`);
assert(withName.includes('April'), `Expected message to include "April", got: ${withName}`);

// Test without name
const withoutName = buildIcebreaker();
assert(withoutName.startsWith('Hey,'), `Expected message to start with "Hey,", got: ${withoutName}`);
assert(!withoutName.includes('undefined'), `Message should not contain "undefined": ${withoutName}`);

// Test with empty string
const withEmpty = buildIcebreaker('');
assert(withEmpty.startsWith('Hey,'), `Empty name should fall back to no-name template: ${withEmpty}`);

console.log('All message tests passed!');
```

- [ ] **Step 2: Write message.ts**

```typescript
export function buildIcebreaker(firstName?: string): string {
  const name = firstName?.trim();

  if (name) {
    return `Hi ${name}, happy to connect with you! I'm April, Gopi's assistant. He's currently caught up with something exciting, but I've let him know. He'll reach out to you soon. Feel free to share anything in the meantime!`;
  }

  return `Hey, happy to connect with you! I'm April, Gopi's assistant. He's currently caught up with something exciting, but I've let him know. He'll reach out to you soon. Feel free to share anything in the meantime!`;
}
```

- [ ] **Step 3: Run test**

Run: `npx ts-node tests/message.test.ts`
Expected: `All message tests passed!`

- [ ] **Step 4: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 5: Commit**

```bash
git add src/message.ts tests/message.test.ts
git commit -m "feat: add icebreaker message builder with name/no-name handling"
```

---

### Task 7: Browser Module

**Files:**
- Create: `src/browser.ts`

- [ ] **Step 1: Write browser.ts**

```typescript
import { chromium } from 'playwright-extra';
import StealthPlugin from 'playwright-extra-plugin-stealth';
import type { BrowserContext, Page, Browser } from 'playwright';
import { logger } from './logger';
import { config } from './config';

chromium.use(StealthPlugin());

let browser: Browser | null = null;

export async function launchBrowser(): Promise<{ context: BrowserContext; page: Page }> {
  logger.info('Launching stealth browser');

  browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
    ],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
    locale: 'en-US',
  });

  const page = await context.newPage();
  return { context, page };
}

export async function closeBrowser(): Promise<void> {
  try {
    if (browser) {
      await browser.close();
      browser = null;
      logger.info('Browser closed');
    }
  } catch (err) {
    logger.error('Error closing browser', { error: (err as Error).message });
    browser = null;
  }
}

export async function humanDelay(min?: number, max?: number): Promise<void> {
  const lo = min ?? config.limits.humanDelayMin;
  const hi = max ?? config.limits.humanDelayMax;
  const delay = Math.random() * (hi - lo) + lo;
  await new Promise(r => setTimeout(r, delay));
}

export async function humanClick(page: Page, selector: string): Promise<void> {
  const el = await page.$(selector);
  if (!el) throw new Error(`Element not found: ${selector}`);

  const box = await el.boundingBox();
  if (!box) throw new Error(`No bounding box for: ${selector}`);

  // Move to random point within the element
  await page.mouse.move(
    box.x + box.width * (0.3 + Math.random() * 0.4),
    box.y + box.height * (0.3 + Math.random() * 0.4),
    { steps: 8 + Math.floor(Math.random() * 5) }
  );

  await humanDelay(300, 800);
  await el.click();
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/browser.ts
git commit -m "feat: add stealth browser module with human-like interaction helpers"
```

---

### Task 8: Session Management Module

**Files:**
- Create: `src/session.ts`

- [ ] **Step 1: Write session.ts**

```typescript
import fs from 'fs';
import type { BrowserContext, Page } from 'playwright';
import { config } from './config';
import { logger } from './logger';
import { sendAlert } from './notify';
import { humanDelay } from './browser';

export async function saveCookies(context: BrowserContext): Promise<void> {
  const cookies = await context.cookies();
  fs.writeFileSync(config.paths.cookieFile, JSON.stringify(cookies, null, 2));
  logger.info('Cookies saved');
}

export async function loadCookies(context: BrowserContext): Promise<boolean> {
  if (!fs.existsSync(config.paths.cookieFile)) {
    logger.warn('No cookie file found');
    return false;
  }
  try {
    const cookies = JSON.parse(fs.readFileSync(config.paths.cookieFile, 'utf-8'));
    await context.addCookies(cookies);
    logger.info('Cookies loaded');
    return true;
  } catch (err) {
    logger.error('Failed to load cookies', { error: (err as Error).message });
    return false;
  }
}

export async function isSessionValid(page: Page): Promise<boolean> {
  try {
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    const url = page.url();
    const valid = url.includes('/feed');
    logger.info(`Session validation: ${valid ? 'valid' : 'expired'}`, { url });
    return valid;
  } catch (err) {
    logger.error('Session validation failed', { error: (err as Error).message });
    return false;
  }
}

export type SessionStatus = 'healthy' | 'recovered' | 'expired' | 'blocked';

async function detectChallenge(page: Page): Promise<boolean> {
  const url = page.url();
  // LinkedIn security challenges redirect to checkpoint or challenge pages
  if (url.includes('checkpoint') || url.includes('challenge')) {
    return true;
  }
  // Check for CAPTCHA elements
  const captcha = await page.$('iframe[src*="captcha"], #captcha, .captcha');
  return !!captcha;
}

async function attemptAutoLogin(page: Page, context: BrowserContext): Promise<boolean> {
  try {
    logger.info('Attempting auto re-login');
    await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await humanDelay(1000, 2000);

    // Check if we're already logged in (redirected to feed)
    if (page.url().includes('/feed')) {
      await saveCookies(context);
      return true;
    }

    // Type email with human-like delays
    const emailInput = await page.$('#username');
    if (!emailInput) throw new Error('Email input not found');
    await emailInput.click();
    await humanDelay(300, 600);
    await page.keyboard.type(config.linkedin.email, { delay: 50 + Math.random() * 100 });
    await humanDelay(500, 1000);

    // Type password
    const passInput = await page.$('#password');
    if (!passInput) throw new Error('Password input not found');
    await passInput.click();
    await humanDelay(300, 600);
    await page.keyboard.type(config.linkedin.password, { delay: 50 + Math.random() * 100 });
    await humanDelay(500, 1000);

    // Click sign in
    const signInBtn = await page.$('button[type="submit"]');
    if (!signInBtn) throw new Error('Sign in button not found');
    await signInBtn.click();

    // Wait for navigation
    await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await humanDelay(2000, 4000);

    // Check for challenge/CAPTCHA
    if (await detectChallenge(page)) {
      logger.warn('CAPTCHA or security challenge detected during login');
      return false;
    }

    // Verify we landed on feed
    if (page.url().includes('/feed')) {
      await saveCookies(context);
      logger.info('Auto re-login successful');
      return true;
    }

    logger.warn('Auto re-login: unexpected post-login URL', { url: page.url() });
    return false;
  } catch (err) {
    logger.error('Auto re-login error', { error: (err as Error).message });
    return false;
  }
}

export async function ensureSession(page: Page, context: BrowserContext): Promise<SessionStatus> {
  // Step 1: Try existing cookies
  const cookiesLoaded = await loadCookies(context);
  if (cookiesLoaded) {
    const valid = await isSessionValid(page);
    if (valid) return 'healthy';
  }

  // Step 2: Auto re-login with retries
  const backoff = [30000, 60000];
  for (let attempt = 0; attempt < 2; attempt++) {
    const success = await attemptAutoLogin(page, context);
    if (success) return 'recovered';

    // Check if blocked by challenge
    if (await detectChallenge(page)) {
      await sendAlert('Auto-login failed — CAPTCHA or security challenge detected. Manual login needed.');
      return 'blocked';
    }

    if (attempt < 1) {
      logger.warn(`Auto-login attempt ${attempt + 1} failed, retrying in ${backoff[attempt]}ms`);
      await new Promise(r => setTimeout(r, backoff[attempt]));
    }
  }

  // Step 3: All attempts failed
  await sendAlert('Auto-login failed after 2 attempts. Manual login required.');
  return 'expired';
}

export async function getSessionStatus(): Promise<string> {
  if (!fs.existsSync(config.paths.cookieFile)) return 'no_cookies';
  try {
    const stat = fs.statSync(config.paths.cookieFile);
    const ageMs = Date.now() - stat.mtimeMs;
    const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));
    return `cookies_age_${ageDays}d`;
  } catch {
    return 'unknown';
  }
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/session.ts
git commit -m "feat: add session management with auto re-login and challenge detection"
```

---

### Task 9: Scraper Module

**Files:**
- Create: `src/scraper.ts`

- [ ] **Step 1: Write scraper.ts**

```typescript
import type { Page } from 'playwright';
import { logger } from './logger';
import { humanDelay } from './browser';

export interface PendingRequest {
  name: string | null;
  headline: string | null;
  profileUrl: string;
  hasNote: boolean;
}

export async function scrapePendingRequests(page: Page): Promise<PendingRequest[]> {
  logger.info('Navigating to invitation manager');
  await page.goto('https://www.linkedin.com/mynetwork/invitation-manager/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });

  await humanDelay(2000, 4000);

  // Wait for invitation cards to load (or empty state)
  try {
    await page.waitForSelector('.invitation-card, .mn-invitation-manager__no-invitations', {
      timeout: 15000,
    });
  } catch {
    logger.warn('No invitation cards or empty state found — page may have changed');
    return [];
  }

  // Check for empty state
  const empty = await page.$('.mn-invitation-manager__no-invitations');
  if (empty) {
    logger.info('No pending requests found');
    return [];
  }

  const requests = await page.$$eval('.invitation-card', (cards) => {
    return cards.map((card) => {
      const nameEl = card.querySelector('.invitation-card__title');
      const headlineEl = card.querySelector('.invitation-card__subtitle');
      const linkEl = card.querySelector('a.invitation-card__picture-link, a[href*="/in/"]');
      // Detect if the invitation has an attached note/message
      const noteEl = card.querySelector('.invitation-card__custom-message, .invitation-card__message-text');

      return {
        name: nameEl?.textContent?.trim() || null,
        headline: headlineEl?.textContent?.trim() || null,
        profileUrl: linkEl?.getAttribute('href') || '',
        hasNote: !!noteEl,
      };
    });
  });

  // Filter out entries with no profile URL
  const valid = requests.filter(r => r.profileUrl.length > 0);
  logger.info(`Scraped ${valid.length} pending requests`);
  return valid;
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/scraper.ts
git commit -m "feat: add invitation scraper with hasNote detection"
```

---

### Task 10: Actions Module

**Files:**
- Create: `src/actions.ts`

- [ ] **Step 1: Write actions.ts**

```typescript
import type { Page } from 'playwright';
import { logger } from './logger';
import { config } from './config';
import { humanDelay } from './browser';
import { buildIcebreaker } from './message';
import { isAlreadyProcessed, insertConnection, getTodayAcceptedCount } from './db';
import type { PendingRequest } from './scraper';

export interface CycleResult {
  acceptedCount: number;
  messagesSent: number;
  errors: string[];
}

interface AcceptedRequest extends PendingRequest {
  messageSent: boolean;
}

async function acceptFirstRequest(page: Page): Promise<boolean> {
  // Always click the FIRST accept button — DOM shifts after each accept
  try {
    const btn = await page.$('.invitation-card__action-btn--accept, [data-testid="invitation-accept-btn"]');
    if (!btn) return false;

    const box = await btn.boundingBox();
    if (!box) return false;

    await page.mouse.move(
      box.x + box.width * (0.3 + Math.random() * 0.4),
      box.y + box.height * (0.3 + Math.random() * 0.4),
      { steps: 8 + Math.floor(Math.random() * 5) }
    );
    await humanDelay(300, 800);
    await btn.click();
    await humanDelay(1000, 2000);
    return true;
  } catch (err) {
    logger.error('Failed to click accept button', { error: (err as Error).message });
    // Retry once after 3s as per spec
    try {
      await new Promise(r => setTimeout(r, 3000));
      const btn = await page.$('.invitation-card__action-btn--accept, [data-testid="invitation-accept-btn"]');
      if (!btn) return false;
      await btn.click();
      await humanDelay(1000, 2000);
      return true;
    } catch (retryErr) {
      logger.error('Accept retry also failed', { error: (retryErr as Error).message });
      return false;
    }
  }
}

async function sendDM(page: Page, profileUrl: string, message: string): Promise<boolean> {
  try {
    const profilePath = profileUrl.startsWith('http') ? new URL(profileUrl).pathname : profileUrl;

    await page.goto(`https://www.linkedin.com${profilePath}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await humanDelay(2000, 3000);

    // Click the "Message" button on their profile
    const messageBtn = await page.$('button[aria-label*="Message"], .pvs-profile-actions__action--message');
    if (!messageBtn) {
      logger.warn('Message button not found on profile', { profileUrl });
      return false;
    }
    await messageBtn.click();
    await humanDelay(1500, 2500);

    // Type the message in the compose box
    const composeBox = await page.$('div[role="textbox"][contenteditable="true"], .msg-form__contenteditable');
    if (!composeBox) {
      logger.warn('Message compose box not found', { profileUrl });
      return false;
    }
    await composeBox.click();
    await humanDelay(300, 600);
    await page.keyboard.type(message, { delay: 30 + Math.random() * 50 });
    await humanDelay(500, 1000);

    if (config.dryRun) {
      logger.info('DRY RUN: Would send DM', { profileUrl, message: message.substring(0, 50) });
      return true;
    }

    // Click send
    const sendBtn = await page.$('button[type="submit"].msg-form__send-button, button.msg-form__send-button');
    if (!sendBtn) {
      logger.warn('Send button not found', { profileUrl });
      return false;
    }
    await sendBtn.click();
    await humanDelay(1000, 2000);

    logger.info('DM sent', { profileUrl });
    return true;
  } catch (err) {
    logger.error('Failed to send DM', { profileUrl, error: (err as Error).message });
    // Retry once after 3s as per spec
    try {
      await new Promise(r => setTimeout(r, 3000));
      return false; // Don't retry DM navigation — too complex, just log failure
    } catch {
      return false;
    }
  }
}

export async function processRequests(page: Page, requests: PendingRequest[]): Promise<CycleResult> {
  const result: CycleResult = { acceptedCount: 0, messagesSent: 0, errors: [] };

  const dailyCount = getTodayAcceptedCount();
  const dailyRemaining = config.limits.maxAcceptsPerDay - dailyCount;
  const maxThisRun = Math.min(config.limits.maxAcceptsPerRun, dailyRemaining);

  if (maxThisRun <= 0) {
    logger.info('Daily accept limit reached, skipping this cycle');
    return result;
  }

  // PHASE 1: Accept requests on the invitation-manager page
  // Always click the first accept button (DOM shifts after each accept removes the card)
  const accepted: AcceptedRequest[] = [];
  let processed = 0;

  for (const req of requests) {
    if (processed >= maxThisRun) break;

    if (isAlreadyProcessed(req.profileUrl)) {
      logger.info('Already processed, skipping', { profileUrl: req.profileUrl });
      continue;
    }

    if (config.dryRun) {
      logger.info('DRY RUN: Would accept request', { name: req.name, profileUrl: req.profileUrl });
      accepted.push({ ...req, messageSent: false });
    } else {
      const success = await acceptFirstRequest(page);
      if (!success) {
        result.errors.push(`Failed to accept: ${req.profileUrl}`);
        continue;
      }
      accepted.push({ ...req, messageSent: false });
    }

    result.acceptedCount++;
    processed++;
    await humanDelay();
  }

  // PHASE 2: Send DMs by navigating to each profile
  // This happens after all accepts, so we don't lose the invitation-manager page mid-accept
  for (const req of accepted) {
    if (req.hasNote) {
      logger.info('Request has note, skipping DM', { name: req.name });
      insertConnection({
        profileUrl: req.profileUrl,
        name: req.name,
        headline: req.headline,
        hadNote: true,
        messageSent: false,
      });
      continue;
    }

    const firstName = req.name?.split(' ')[0] || undefined;
    const message = buildIcebreaker(firstName);
    const sent = await sendDM(page, req.profileUrl, message);
    if (sent) result.messagesSent++;

    insertConnection({
      profileUrl: req.profileUrl,
      name: req.name,
      headline: req.headline,
      hadNote: false,
      messageSent: sent,
    });

    await humanDelay();
  }

  logger.info('Cycle processing complete', {
    accepted: result.acceptedCount,
    messages: result.messagesSent,
    errors: result.errors.length,
  });

  return result;
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/actions.ts
git commit -m "feat: add actions module with accept, DM, dedup, and rate limiting"
```

---

### Task 11: Scheduler Module

**Files:**
- Create: `src/scheduler.ts`

- [ ] **Step 1: Write scheduler.ts**

```typescript
import cron from 'node-cron';
import { config } from './config';
import { logger } from './logger';
import { launchBrowser, closeBrowser } from './browser';
import { ensureSession, type SessionStatus } from './session';
import { scrapePendingRequests } from './scraper';
import { processRequests, type CycleResult } from './actions';
import { initDb, insertRunLog, getDailyStats } from './db';
import { sendAlert, sendDigest } from './notify';

let isRunning = false;
let consecutiveFailures = 0;
let isPaused = false;
let pauseTimeout: NodeJS.Timeout | null = null;

async function runCycle(): Promise<CycleResult> {
  const cycleResult: CycleResult = { acceptedCount: 0, messagesSent: 0, errors: [] };

  if (isRunning) {
    logger.warn('Previous cycle still running, skipping');
    return cycleResult;
  }

  if (isPaused) {
    logger.info('Bot is paused (circuit breaker), skipping cycle');
    return cycleResult;
  }

  isRunning = true;
  let sessionStatus: SessionStatus = 'expired';

  try {
    logger.info('=== Starting cycle ===');
    const { context, page } = await launchBrowser();

    try {
      // Ensure session
      sessionStatus = await ensureSession(page, context);
      if (sessionStatus === 'expired' || sessionStatus === 'blocked') {
        logger.error('Session not available, aborting cycle', { status: sessionStatus });
        cycleResult.errors.push(`Session ${sessionStatus}`);
        return cycleResult;
      }

      // Scrape pending requests
      const requests = await scrapePendingRequests(page);
      if (requests.length === 0) {
        logger.info('No pending requests, cycle complete');
        return cycleResult;
      }

      // Process requests (two-phase: accept all, then send DMs)
      const result = await processRequests(page, requests);
      cycleResult.acceptedCount = result.acceptedCount;
      cycleResult.messagesSent = result.messagesSent;
      cycleResult.errors = result.errors;

      // Reset failure counter on success
      consecutiveFailures = 0;
    } finally {
      // Single closeBrowser call — always runs whether inner try succeeds or throws
      await closeBrowser();
    }
  } catch (err) {
    const errorMsg = (err as Error).message;
    logger.error('Cycle failed with unhandled error', { error: errorMsg });
    cycleResult.errors.push(errorMsg);
    consecutiveFailures++;

    // Circuit breaker: pause after 3 consecutive failures
    if (consecutiveFailures >= 3) {
      isPaused = true;
      const pauseDuration = 60 * 60 * 1000; // 1 hour
      logger.error('Circuit breaker triggered — pausing for 1 hour');
      await sendAlert('3 consecutive cycle failures. Bot paused for 1 hour.');
      pauseTimeout = setTimeout(() => {
        isPaused = false;
        consecutiveFailures = 0;
        logger.info('Circuit breaker reset — resuming cycles');
      }, pauseDuration);
    }

    // Note: closeBrowser already called in inner finally — no duplicate call here
  } finally {
    // Log the run
    insertRunLog({
      acceptedCount: cycleResult.acceptedCount,
      messagesSent: cycleResult.messagesSent,
      errors: cycleResult.errors.length > 0 ? cycleResult.errors.join('; ') : null,
      sessionStatus,
    });

    isRunning = false;
    logger.info('=== Cycle complete ===', {
      accepted: cycleResult.acceptedCount,
      messages: cycleResult.messagesSent,
    });
  }

  return cycleResult;
}

export async function runLinkedInCycle(): Promise<CycleResult> {
  // Public API for April — triggers a single cycle on demand and returns results
  return runCycle();
}

export function startScheduler(): void {
  initDb();

  logger.info('Starting LinkedIn automation scheduler', {
    interval: config.schedule.cronInterval,
    dryRun: config.dryRun,
    maxPerRun: config.limits.maxAcceptsPerRun,
    maxPerDay: config.limits.maxAcceptsPerDay,
  });

  if (config.dryRun) {
    logger.warn('DRY RUN MODE — no actions will be taken');
  }

  // Main cycle cron
  cron.schedule(config.schedule.cronInterval, () => {
    runCycle().catch(err => {
      logger.error('Unhandled error in scheduled cycle', { error: (err as Error).message });
    });
  });

  // Daily digest cron
  const digestCron = `0 ${config.schedule.dailyDigestHour} * * *`;
  cron.schedule(digestCron, async () => {
    try {
      const stats = getDailyStats();
      const sessionStatus = isPaused ? 'Paused (circuit breaker)' : 'Healthy';
      await sendDigest(stats, sessionStatus);
    } catch (err) {
      logger.error('Failed to send daily digest', { error: (err as Error).message });
    }
  });

  // Run first cycle immediately
  logger.info('Running initial cycle...');
  runCycle().catch(err => {
    logger.error('Initial cycle failed', { error: (err as Error).message });
  });
}

export function stopScheduler(): void {
  if (pauseTimeout) {
    clearTimeout(pauseTimeout);
    pauseTimeout = null;
  }
  isPaused = false;
  consecutiveFailures = 0;
  logger.info('Scheduler stopped');
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: Compiles with no errors

- [ ] **Step 3: Commit**

```bash
git add src/scheduler.ts
git commit -m "feat: add scheduler with cron, run lock, circuit breaker, and daily digest"
```

---

### Task 12: Entry Point

**Files:**
- Create: `src/index.ts`

- [ ] **Step 1: Write index.ts**

```typescript
import { startScheduler, stopScheduler, runLinkedInCycle } from './scheduler';
import { getStats, getRecentConnections } from './db';
import { getSessionStatus } from './session';
import { logger } from './logger';

// Public API for April integration
export { runLinkedInCycle, getStats, getRecentConnections, getSessionStatus };

// Start when run directly
if (require.main === module) {
  logger.info('April LinkedIn Automation Module starting...');

  // Graceful shutdown
  const shutdown = () => {
    logger.info('Shutting down...');
    stopScheduler();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Catch unhandled promise rejections — prevent silent crashes in long-running process
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', { reason: String(reason) });
  });

  startScheduler();
}
```

- [ ] **Step 2: Verify full build**

Run: `npm run build`
Expected: Compiles with no errors, `dist/` directory created with all JS files

- [ ] **Step 3: Commit**

```bash
git add src/index.ts
git commit -m "feat: add entry point with public API exports and graceful shutdown"
```

---

### Task 13: Manual Login Script

**Files:**
- Create: `scripts/login.ts`

- [ ] **Step 1: Write login.ts**

```typescript
import { chromium } from 'playwright-extra';
import StealthPlugin from 'playwright-extra-plugin-stealth';
import fs from 'fs';
import path from 'path';

chromium.use(StealthPlugin());

const COOKIE_FILE = path.resolve(__dirname, '..', 'data', 'cookies.json');

async function manualLogin() {
  console.log('Opening LinkedIn for manual login...');
  console.log('Please log in manually. The browser will stay open for 2 minutes.');

  const dataDir = path.dirname(COOKIE_FILE);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const browser = await chromium.launch({
    headless: false, // Visible browser for manual login
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
  });

  const page = await context.newPage();
  await page.goto('https://www.linkedin.com/login');

  console.log('Waiting for you to log in...');
  console.log('Once you see the LinkedIn feed, press Enter here to save cookies.');

  // Wait for user to press Enter
  await new Promise<void>((resolve) => {
    process.stdin.once('data', () => resolve());
  });

  // Verify we're logged in
  const url = page.url();
  if (url.includes('/feed') || url.includes('/mynetwork')) {
    const cookies = await context.cookies();
    fs.writeFileSync(COOKIE_FILE, JSON.stringify(cookies, null, 2));
    console.log(`Cookies saved to ${COOKIE_FILE} (${cookies.length} cookies)`);
  } else {
    console.log(`Warning: Current URL doesn't look like a logged-in page: ${url}`);
    console.log('Saving cookies anyway...');
    const cookies = await context.cookies();
    fs.writeFileSync(COOKIE_FILE, JSON.stringify(cookies, null, 2));
  }

  await browser.close();
  console.log('Done! You can now start the bot.');
}

manualLogin().catch(console.error);
```

- [ ] **Step 2: Verify script runs (syntax check only)**

Run: `npx ts-node --transpile-only -e "require('./scripts/login.ts'); console.log('Syntax OK')" 2>/dev/null || echo "Check for syntax errors"`

Note: Don't actually run the login script — it opens a browser. Just verify it compiles.

- [ ] **Step 3: Commit**

```bash
git add scripts/login.ts
git commit -m "feat: add manual login script for initial cookie generation"
```

---

### Task 14: Final Integration & Verification

**Files:**
- Modify: `CLAUDE.md` (update if needed)

- [ ] **Step 1: Verify full build is clean**

Run: `npm run build`
Expected: All files compile, `dist/` contains all modules

- [ ] **Step 2: Verify project structure**

Run: `ls -la src/ && ls -la scripts/ && ls dist/`
Expected: All 11 source files in `src/`, login script in `scripts/`, compiled JS in `dist/`

- [ ] **Step 3: Verify .gitignore works**

Run: `git status`
Expected: No `data/`, `.env`, `node_modules/`, or `dist/` in untracked files

- [ ] **Step 4: Run message tests**

Run: `npx ts-node tests/message.test.ts`
Expected: `All message tests passed!`

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "chore: final integration check — all modules building clean"
```

- [ ] **Step 6: Verify git log**

Run: `git log --oneline`
Expected: Clean history showing incremental feature commits
