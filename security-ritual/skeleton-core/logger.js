// skeleton-core/logger.js — centralised logger; all system events flow here.
// Ring buffer + console mirror. One accessor: getLogs().

const RING_SIZE = 200;
const _buf = [];

function _write(level, msg, data) {
  const entry = { ts: new Date().toISOString(), level, msg, data: data ?? null };
  _buf.push(entry);
  if (_buf.length > RING_SIZE) _buf.shift();
  const line = `[${entry.ts}][${level.toUpperCase()}] ${msg}`;
  if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info:   (msg, data) => _write('info',   msg, data),
  warn:   (msg, data) => _write('warn',   msg, data),
  spirit: (msg, data) => _write('spirit', msg, data),
  getLogs: () => _buf.slice(),
};
