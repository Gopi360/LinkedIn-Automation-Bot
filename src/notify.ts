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
