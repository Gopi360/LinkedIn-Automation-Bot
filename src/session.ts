import fs from 'fs';
import type { BrowserContext, Page } from 'playwright-core';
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
  if (url.includes('checkpoint') || url.includes('challenge')) {
    return true;
  }
  const captcha = await page.$('iframe[src*="captcha"], #captcha, .captcha');
  return !!captcha;
}

async function attemptAutoLogin(page: Page, context: BrowserContext): Promise<boolean> {
  try {
    logger.info('Attempting auto re-login');
    await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await humanDelay(1000, 2000);

    if (page.url().includes('/feed')) {
      await saveCookies(context);
      return true;
    }

    const emailInput = await page.$('#username');
    if (!emailInput) throw new Error('Email input not found');
    await emailInput.click();
    await humanDelay(300, 600);
    await page.keyboard.type(config.linkedin.email, { delay: 50 + Math.random() * 100 });
    await humanDelay(500, 1000);

    const passInput = await page.$('#password');
    if (!passInput) throw new Error('Password input not found');
    await passInput.click();
    await humanDelay(300, 600);
    await page.keyboard.type(config.linkedin.password, { delay: 50 + Math.random() * 100 });
    await humanDelay(500, 1000);

    const signInBtn = await page.$('button[type="submit"]');
    if (!signInBtn) throw new Error('Sign in button not found');
    await signInBtn.click();

    await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await humanDelay(2000, 4000);

    if (await detectChallenge(page)) {
      logger.warn('CAPTCHA or security challenge detected during login');
      return false;
    }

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
  const cookiesLoaded = await loadCookies(context);
  if (cookiesLoaded) {
    const valid = await isSessionValid(page);
    if (valid) return 'healthy';
  }

  const backoff = [30000, 60000];
  for (let attempt = 0; attempt < 2; attempt++) {
    const success = await attemptAutoLogin(page, context);
    if (success) return 'recovered';

    if (await detectChallenge(page)) {
      await sendAlert('Auto-login failed — CAPTCHA or security challenge detected. Manual login needed.');
      return 'blocked';
    }

    if (attempt < 1) {
      logger.warn(`Auto-login attempt ${attempt + 1} failed, retrying in ${backoff[attempt]}ms`);
      await new Promise(r => setTimeout(r, backoff[attempt]));
    }
  }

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
