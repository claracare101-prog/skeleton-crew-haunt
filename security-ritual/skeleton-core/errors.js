// skeleton-core/errors.js — error types and safe capture helper.
import { logger } from './logger.js';

export class HauntError extends Error {
  constructor(message, code, context) {
    super(message);
    this.name = 'HauntError';
    this.code = code || 'HAUNT_ERR';
    this.context = context || {};
  }
}

// captureError: log the error, return a safe user-facing message.
export function captureError(err, context) {
  const ctx = context || 'unknown';
  const code = err.code || err.name || 'HAUNT_ERR';
  logger.warn(`captureError [${ctx}] ${code}: ${err.message}`);
  return `A spirit slipped loose (${code}). Nothing was harmed; the ritual can continue.`;
}
