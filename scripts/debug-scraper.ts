import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import fs from 'fs';
import path from 'path';

chromium.use(StealthPlugin());

const COOKIE_FILE = path.resolve(__dirname, '..', 'data', 'cookies.json');

async function debug() {
  const browser = await chromium.launch({
    headless: false,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
  });

  if (fs.existsSync(COOKIE_FILE)) {
    const cookies = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf-8'));
    await context.addCookies(cookies);
  }

  const page = await context.newPage();
  await page.goto('https://www.linkedin.com/mynetwork/invitation-manager/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });

  await new Promise(r => setTimeout(r, 5000));

  // Take screenshot
  await page.screenshot({ path: path.resolve(__dirname, '..', 'data', 'invitation-page.png'), fullPage: true });
  console.log('Screenshot saved to data/invitation-page.png');

  // Dump the page HTML structure for invitation cards
  const html = await page.content();
  fs.writeFileSync(path.resolve(__dirname, '..', 'data', 'invitation-page.html'), html);
  console.log('HTML saved to data/invitation-page.html');

  // Try to find any card-like elements
  const selectors = [
    '.invitation-card',
    '[data-testid*="invitation"]',
    '[class*="invitation"]',
    '[class*="invite"]',
    'li[class*="invitation"]',
    '.mn-invitation-manager',
    '[class*="mn-invitation"]',
  ];

  for (const sel of selectors) {
    const count = await page.$$eval(sel, els => els.length).catch(() => 0);
    if (count > 0) console.log(`Found ${count} elements with selector: ${sel}`);
  }

  await browser.close();
}

debug().catch(console.error);
