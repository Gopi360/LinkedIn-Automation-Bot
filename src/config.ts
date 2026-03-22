import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export interface Config {
  linkedin: {
    email: string;
    password: string;
  };
  telegram: {
    botToken: string;
    chatId: string;
  };
  limits: {
    maxAcceptsPerRun: number;
    maxAcceptsPerDay: number;
    humanDelayMin: number;
    humanDelayMax: number;
  };
  schedule: {
    cronInterval: string;
    dailyDigestHour: number;
  };
  dryRun: boolean;
  paths: {
    cookieFile: string;
    dbFile: string;
    logFile: string;
  };
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

const dataDir = path.resolve(__dirname, '..', 'data');

export const config: Config = {
  linkedin: {
    email: requireEnv('LINKEDIN_EMAIL'),
    password: requireEnv('LINKEDIN_PASSWORD'),
  },
  telegram: {
    botToken: requireEnv('TELEGRAM_BOT_TOKEN'),
    chatId: requireEnv('TELEGRAM_CHAT_ID'),
  },
  limits: {
    maxAcceptsPerRun: parseInt(optionalEnv('MAX_ACCEPTS_PER_RUN', '10'), 10),
    maxAcceptsPerDay: parseInt(optionalEnv('MAX_ACCEPTS_PER_DAY', '50'), 10),
    humanDelayMin: parseInt(optionalEnv('HUMAN_DELAY_MIN', '2000'), 10),
    humanDelayMax: parseInt(optionalEnv('HUMAN_DELAY_MAX', '6000'), 10),
  },
  schedule: {
    cronInterval: optionalEnv('CRON_INTERVAL', '*/15 * * * *'),
    dailyDigestHour: parseInt(optionalEnv('DAILY_DIGEST_HOUR', '21'), 10),
  },
  dryRun: optionalEnv('DRY_RUN', 'false') === 'true',
  paths: {
    cookieFile: path.join(dataDir, 'cookies.json'),
    dbFile: path.join(dataDir, 'connections.db'),
    logFile: path.join(dataDir, 'bot.log'),
  },
};
