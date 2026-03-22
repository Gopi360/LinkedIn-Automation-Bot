import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import fs from 'fs';
import path from 'path';

chromium.use(StealthPlugin());

const COOKIE_FILE = path.resolve(__dirname, '..', 'data', 'cookies.json');

async function manualLogin() {
  console.log('Opening LinkedIn for manual login...');
  console.log('Please log in manually. The browser will stay open.');

  const dataDir = path.dirname(COOKIE_FILE);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const browser = await chromium.launch({
    headless: false,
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

  await new Promise<void>((resolve) => {
    process.stdin.once('data', () => resolve());
  });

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
