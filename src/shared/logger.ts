import { prisma } from './db';
type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

const colors: Record<LogLevel, string> = {
  INFO:  '\x1b[36m',  // cyan
  WARN:  '\x1b[33m',  // yellow
  ERROR: '\x1b[31m',  // red
  DEBUG: '\x1b[90m',  // gray
};
const reset = '\x1b[0m';

function log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const ts = new Date().toISOString();
  const color = colors[level] ?? '';
  const metaStr = meta ? ' ' + JSON.stringify(meta) : '';
  console.log(`${color}[${ts}] [${level}]${reset} ${message}${metaStr}`);
}

export const logger = {
  info:  (msg: string, meta?: Record<string, unknown>) => log('INFO',  msg, meta),
  warn:  (msg: string, meta?: Record<string, unknown>) => log('WARN',  msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => log('ERROR', msg, meta),
  debug: (msg: string, meta?: Record<string, unknown>) => log('DEBUG', msg, meta),
};
