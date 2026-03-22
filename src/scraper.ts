import type { Page } from 'playwright-core';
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

  try {
    await page.waitForSelector('.invitation-card, .mn-invitation-manager__no-invitations', {
      timeout: 15000,
    });
  } catch {
    logger.warn('No invitation cards or empty state found — page may have changed');
    return [];
  }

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
      const noteEl = card.querySelector('.invitation-card__custom-message, .invitation-card__message-text');

      return {
        name: nameEl?.textContent?.trim() || null,
        headline: headlineEl?.textContent?.trim() || null,
        profileUrl: linkEl?.getAttribute('href') || '',
        hasNote: !!noteEl,
      };
    });
  });

  const valid = requests.filter(r => r.profileUrl.length > 0);
  logger.info(`Scraped ${valid.length} pending requests`);
  return valid;
}
