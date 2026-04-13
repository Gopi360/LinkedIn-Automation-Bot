import type { Page } from 'playwright-core';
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
  try {
    const btn = await page.$('button[aria-label*="Accept"][aria-label*="invitation"]');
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
    try {
      await new Promise(r => setTimeout(r, 3000));
      const btn = await page.$('button[aria-label*="Accept"][aria-label*="invitation"]');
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
  // Check dry-run before any navigation or typing — don't touch LinkedIn at all
  if (config.dryRun) {
    logger.info('DRY RUN: Would send DM', { profileUrl, message: message.substring(0, 50) });
    return true;
  }

  try {
    const profilePath = profileUrl.startsWith('http') ? new URL(profileUrl).pathname : profileUrl;

    await page.goto(`https://www.linkedin.com${profilePath}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await humanDelay(2000, 3000);

    // Find the Message element — LinkedIn may render it as <button> or <a>
    // Try button first (aria-label), then fall back to anchor with "Message" href
    await page.waitForSelector('button[aria-label*="Message"], a:has-text("Message")', { timeout: 10000 }).catch(() => null);

    // Strategy 1: <button> with aria-label containing "Message"
    let messageClicked = false;
    const msgBtns = await page.$$('button[aria-label*="Message"]');
    for (const btn of msgBtns) {
      if (await btn.isVisible()) {
        await btn.scrollIntoViewIfNeeded();
        await humanDelay(500, 1000);
        await btn.click();
        messageClicked = true;
        break;
      }
    }

    // Strategy 2: <a> tag with text "Message" — extract href and navigate directly
    // (clicking the anchor fails because LinkedIn overlays intercept pointer events)
    if (!messageClicked) {
      const msgLinks = await page.$$('a');
      for (const link of msgLinks) {
        const text = await link.textContent().catch(() => '');
        if (text && text.trim() === 'Message' && await link.isVisible()) {
          const href = await link.getAttribute('href');
          if (href) {
            const composeUrl = href.startsWith('http') ? href : `https://www.linkedin.com${href}`;
            logger.info('Navigating to compose URL', { profileUrl });
            await page.goto(composeUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
            messageClicked = true;
          }
          break;
        }
      }
    }

    if (!messageClicked) {
      logger.warn('No visible Message button or link on profile', { profileUrl });
      return false;
    }

    await humanDelay(2000, 3000);

    // Wait for compose box — could be an overlay or the /messaging/compose/ page
    const composeBox = await page.waitForSelector('div[role="textbox"][contenteditable="true"]', { timeout: 15000 }).catch(() => null);
    if (!composeBox) {
      logger.warn('Message compose box not found', { profileUrl });
      return false;
    }
    await composeBox.click();
    await humanDelay(300, 600);
    await page.keyboard.type(message, { delay: 30 + Math.random() * 50 });
    await humanDelay(500, 1000);

    // Find Send button — try aria-label first, then scan by text content
    let sendBtn = await page.$('button[aria-label="Send"]');
    if (!sendBtn) {
      const allBtns = await page.$$('button');
      for (const b of allBtns) {
        const text = await b.textContent().catch(() => '');
        if (text && text.trim() === 'Send') {
          sendBtn = b;
          break;
        }
      }
    }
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
    return false;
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

  // Filter to only unprocessed requests first, so we don't have index mismatch
  // between the scraped list and the DOM order when skipping already-processed ones
  const unprocessed = requests.filter(req => {
    if (isAlreadyProcessed(req.profileUrl)) {
      logger.info('Already processed, skipping', { profileUrl: req.profileUrl });
      return false;
    }
    return true;
  });

  // PHASE 1: Accept requests on the invitation-manager page
  // NOTE: We accept in DOM order. The first N unprocessed requests correspond to
  // the first N accept buttons because we filtered out already-processed ones above
  // and LinkedIn shows them in the same order we scraped them.
  const accepted: AcceptedRequest[] = [];
  let processed = 0;

  for (const req of unprocessed) {
    if (processed >= maxThisRun) break;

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
