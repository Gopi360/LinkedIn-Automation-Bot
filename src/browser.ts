import { chromium } from 'playwright-extra';
import StealthPlugin from 'playwright-extra-plugin-stealth';
import type { BrowserContext, Page, Browser } from 'playwright-core';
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
