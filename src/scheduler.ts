import cron, { type ScheduledTask } from 'node-cron';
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
let cycleCronTask: ScheduledTask | null = null;
let digestCronTask: ScheduledTask | null = null;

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
      sessionStatus = await ensureSession(page, context);
      if (sessionStatus === 'expired' || sessionStatus === 'blocked') {
        logger.error('Session not available, aborting cycle', { status: sessionStatus });
        cycleResult.errors.push(`Session ${sessionStatus}`);
        return cycleResult;
      }

      const requests = await scrapePendingRequests(page);
      if (requests.length === 0) {
        logger.info('No pending requests, cycle complete');
        return cycleResult;
      }

      const result = await processRequests(page, requests);
      cycleResult.acceptedCount = result.acceptedCount;
      cycleResult.messagesSent = result.messagesSent;
      cycleResult.errors = result.errors;

      consecutiveFailures = 0;
    } finally {
      await closeBrowser();
    }
  } catch (err) {
    const errorMsg = (err as Error).message;
    logger.error('Cycle failed with unhandled error', { error: errorMsg });
    cycleResult.errors.push(errorMsg);
    consecutiveFailures++;

    if (consecutiveFailures >= 3) {
      isPaused = true;
      const pauseDuration = 60 * 60 * 1000;
      logger.error('Circuit breaker triggered — pausing for 1 hour');
      await sendAlert('3 consecutive cycle failures. Bot paused for 1 hour.');
      pauseTimeout = setTimeout(() => {
        isPaused = false;
        consecutiveFailures = 0;
        logger.info('Circuit breaker reset — resuming cycles');
      }, pauseDuration);
    }
  } finally {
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
  return runCycle();
}

export async function startScheduler(): Promise<void> {
  await initDb();

  logger.info('Starting LinkedIn automation scheduler', {
    interval: config.schedule.cronInterval,
    dryRun: config.dryRun,
    maxPerRun: config.limits.maxAcceptsPerRun,
    maxPerDay: config.limits.maxAcceptsPerDay,
  });

  if (config.dryRun) {
    logger.warn('DRY RUN MODE — no actions will be taken');
  }

  cycleCronTask = cron.schedule(config.schedule.cronInterval, () => {
    runCycle().catch(err => {
      logger.error('Unhandled error in scheduled cycle', { error: (err as Error).message });
    });
  });

  const digestCron = `0 ${config.schedule.dailyDigestHour} * * *`;
  digestCronTask = cron.schedule(digestCron, async () => {
    try {
      const stats = getDailyStats();
      const sessionStatus = isPaused ? 'Paused (circuit breaker)' : 'Healthy';
      await sendDigest(stats, sessionStatus);
    } catch (err) {
      logger.error('Failed to send daily digest', { error: (err as Error).message });
    }
  });

  logger.info('Running initial cycle...');
  runCycle().catch(err => {
    logger.error('Initial cycle failed', { error: (err as Error).message });
  });
}

export function stopScheduler(): void {
  if (cycleCronTask) {
    cycleCronTask.stop();
    cycleCronTask = null;
  }
  if (digestCronTask) {
    digestCronTask.stop();
    digestCronTask = null;
  }
  if (pauseTimeout) {
    clearTimeout(pauseTimeout);
    pauseTimeout = null;
  }
  isPaused = false;
  consecutiveFailures = 0;
  logger.info('Scheduler stopped');
}
