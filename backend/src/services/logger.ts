// Tiny level-aware console logger. We avoid pino/winston for now to keep
// dependencies minimal — this is a school project, not a SaaS.

import { config } from "../config.js";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;
type Level = keyof typeof LEVELS;

const minLevel: Level = (config.logLevel as Level) in LEVELS
  ? (config.logLevel as Level)
  : "info";

function emit(level: Level, msg: string, meta?: unknown): void {
  if (LEVELS[level] < LEVELS[minLevel]) return;
  const ts = new Date().toISOString();
  const tag = level.toUpperCase().padEnd(5);
  const line = `[${ts}] ${tag} ${msg}`;
  if (meta !== undefined) {
    console.log(line, meta);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (m: string, meta?: unknown) => emit("debug", m, meta),
  info:  (m: string, meta?: unknown) => emit("info",  m, meta),
  warn:  (m: string, meta?: unknown) => emit("warn",  m, meta),
  error: (m: string, meta?: unknown) => emit("error", m, meta),
};
