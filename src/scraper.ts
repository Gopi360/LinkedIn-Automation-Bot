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

  await humanDelay(3000, 5000);

  // Wait for Accept buttons or empty state
  try {
    await page.waitForSelector('button[aria-label*="Accept"][aria-label*="invitation"], [class*="no-invitations"], [class*="empty"]', {
      timeout: 15000,
    });
  } catch {
    // Fallback: check if there are any Accept buttons anyway
    const acceptBtns = await page.$$('button[aria-label*="Accept"][aria-label*="invitation"]');
    if (acceptBtns.length === 0) {
      logger.warn('No Accept buttons found — page may have changed or no pending requests');
      return [];
    }
  }

  // Extract data from Accept buttons' aria-labels and surrounding DOM
  const requests = await page.evaluate(() => {
    const acceptButtons = Array.from(document.querySelectorAll('button[aria-label*="Accept"][aria-label*="invitation"]'));
    const results: { name: string | null; headline: string | null; profileUrl: string; hasNote: boolean }[] = [];

    acceptButtons.forEach((btn: Element) => {
      // Extract name from aria-label: "Accept Ranit Biswas' invitation"
      const ariaLabel = btn.getAttribute('aria-label') || '';
      const nameMatch = ariaLabel.match(/^Accept\s+(.+?)(?:'s|'s|[\u2018\u2019]s)\s+invitation/i);
      const name = nameMatch ? nameMatch[1].trim() : null;

      // Walk up to find the card container (parent divs until we find one containing a profile link)
      let container: Element | null = btn.closest('div');
      let profileUrl = '';
      let headline: string | null = null;
      let hasNote = false;

      // Walk up the DOM to find the card-level container
      let walker: Element | null = btn as Element;
      for (let i = 0; i < 15; i++) {
        walker = walker?.parentElement || null;
        if (!walker) break;

        // Check if this container has a profile link
        const profileLink = walker.querySelector('a[href*="/in/"]');
        if (profileLink) {
          container = walker as Element;
          profileUrl = profileLink.getAttribute('href') || '';
          break;
        }
      }

      if (container) {
        // Find headline — look for paragraph text that isn't the name and isn't "Message"/"Ignore"
        const paragraphs = container.querySelectorAll('p');
        paragraphs.forEach((p: Element) => {
          const text = p.textContent?.trim() || '';
          if (
            text.length > 0 &&
            text !== name &&
            text !== 'Message' &&
            text !== 'Ignore' &&
            text !== 'Accept' &&
            !text.includes('mutual connection') &&
            !text.includes('ago') &&
            !text.startsWith('Send a message') &&
            !headline
          ) {
            // Likely the headline
            headline = text;
          }
        });

        // Check for note/message — look for "Message" link text or custom message content
        // A "has note" means the person sent a custom message WITH the invitation
        // The "Message" link on the page is for sending messages, not incoming notes
        // LinkedIn shows notes as additional text in the card if present
        const allText = container.textContent || '';
        // If there's a quoted message or "attached a note" indicator
        if (allText.includes('attached a note') || allText.includes('"')) {
          hasNote = true;
        }
      }

      if (profileUrl) {
        // Clean profile URL to just the path
        try {
          const url = new URL(profileUrl, 'https://www.linkedin.com');
          profileUrl = url.pathname;
        } catch {
          // keep as-is
        }

        results.push({ name, headline, profileUrl, hasNote });
      }
    });

    return results;
  });

  // Deduplicate by profileUrl
  const seen = new Set<string>();
  const valid = requests.filter(r => {
    if (seen.has(r.profileUrl)) return false;
    seen.add(r.profileUrl);
    return r.profileUrl.length > 0;
  });

  logger.info(`Scraped ${valid.length} pending requests`);
  return valid;
}
