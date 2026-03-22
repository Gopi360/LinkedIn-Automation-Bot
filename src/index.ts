import { startScheduler, stopScheduler, runLinkedInCycle } from './scheduler';
import { getStats, getRecentConnections } from './db';
import { getSessionStatus } from './session';
import { logger } from './logger';

// Public API for April integration
export { runLinkedInCycle, getStats, getRecentConnections, getSessionStatus };

// Start when run directly
if (require.main === module) {
  logger.info('April LinkedIn Automation Module starting...');

  const shutdown = () => {
    logger.info('Shutting down...');
    stopScheduler();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', { reason: String(reason) });
  });

  startScheduler();
}
