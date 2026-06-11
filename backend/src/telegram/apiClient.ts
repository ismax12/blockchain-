// REST client used by the Telegram bot.
//
// Linked mode: the bot asks the backend to mint a normal session token
// for the Telegram user's linked wallet, then calls the same REST routes
// as the web frontend. Demo mode is still available as a fallback when
// getSession() is called without a Telegram id.

import { config } from "../config.js";
import { logger } from "../services/logger.js";

export interface TelegramSession {
  token: string;
  address: `0x${string}`;
  role: string;
  groupId: `0x${string}`;
  expiresAt: number; // unix milliseconds
}

export type DemoSession = TelegramSession;

export class LinkRequiredError extends Error {
  constructor() {
    super("No wallet linked for this Telegram user. Send /link first.");
    this.name = "LinkRequiredError";
  }
}

interface CallOpts {
  method?: "GET" | "POST";
  body?: unknown;
  auth?: boolean;
  telegramId?: string;
}

let demoSession: TelegramSession | null = null;
const linkedSessions = new Map<string, TelegramSession>();
const PLACEHOLDER_SECRETS = new Set([
  "replace-me",
  "replace-with-a-long-random-string",
  "replace-me-with-a-long-random-string",
]);

function urlOf(path: string): string {
  return config.telegram.apiBase.replace(/\/$/, "") + path;
}

async function readErrorMessage(resp: Response): Promise<string> {
  try {
    const j = (await resp.json()) as { error?: string; message?: string };
    return j.error ?? j.message ?? `HTTP ${resp.status}`;
  } catch {
    return `HTTP ${resp.status}`;
  }
}

function botSecretHeaders(): Record<string, string> {
  const secret =
    usableSecret(config.telegram.botSecret) ??
    usableSecret(config.telegram.demoSecret);
  if (!secret) {
    throw new Error(
      "TELEGRAM_BOT_SECRET is not set in .env (the bot needs it for wallet linking)."
    );
  }
  return {
    "x-telegram-bot-secret": secret,
  };
}

function usableSecret(secret: string): string | null {
  if (!secret || PLACEHOLDER_SECRETS.has(secret)) return null;
  return secret;
}

async function fetchDemoSession(): Promise<TelegramSession> {
  if (!config.telegram.demoSecret) {
    throw new Error(
      "TELEGRAM_DEMO_SECRET is not set in .env (needed for demo fallback)."
    );
  }
  const resp = await fetch(urlOf("/api/auth/telegram-demo-session"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-telegram-demo-secret": config.telegram.demoSecret,
    },
  });
  if (!resp.ok) {
    throw new Error(
      "demo session refused by backend: " + (await readErrorMessage(resp))
    );
  }
  const j = (await resp.json()) as {
    token: string;
    address: `0x${string}`;
    role: string;
    groupId: `0x${string}`;
    expiresAt: string;
  };
  return {
    token: j.token,
    address: j.address,
    role: j.role,
    groupId: j.groupId,
    expiresAt: new Date(j.expiresAt).getTime(),
  };
}

async function fetchLinkedSession(
  telegramId: string
): Promise<TelegramSession> {
  const resp = await fetch(urlOf("/api/auth/telegram-linked-session"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...botSecretHeaders(),
    },
    body: JSON.stringify({ telegramId }),
  });
  if (resp.status === 404) {
    throw new LinkRequiredError();
  }
  if (!resp.ok) {
    throw new Error(
      "linked session refused by backend: " + (await readErrorMessage(resp))
    );
  }
  const j = (await resp.json()) as {
    token: string;
    address: `0x${string}`;
    role: string;
    groupId: `0x${string}`;
    expiresAt: string;
  };
  return {
    token: j.token,
    address: j.address,
    role: j.role,
    groupId: j.groupId,
    expiresAt: new Date(j.expiresAt).getTime(),
  };
}

/** Refresh-or-reuse the cached session. 60-second safety margin. */
export async function getSession(
  telegramId?: string
): Promise<TelegramSession> {
  if (!telegramId) {
    if (demoSession && demoSession.expiresAt > Date.now() + 60_000) {
      return demoSession;
    }
    logger.info("telegram: requesting demo session from backend");
    demoSession = await fetchDemoSession();
    logger.info(
      `telegram: demo session ok - ${demoSession.address} (${demoSession.role}, ` +
        `expires ${new Date(demoSession.expiresAt).toISOString()})`
    );
    return demoSession;
  }

  const cached = linkedSessions.get(telegramId);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached;
  }

  logger.info(`telegram: requesting linked session for ${telegramId}`);
  const session = await fetchLinkedSession(telegramId);
  linkedSessions.set(telegramId, session);
  logger.info(
    `telegram: linked session ok - ${telegramId} -> ${session.address} ` +
      `(${session.role}, expires ${new Date(session.expiresAt).toISOString()})`
  );
  return session;
}

async function internalPost<T>(path: string, body: unknown): Promise<T> {
  const resp = await fetch(urlOf(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...botSecretHeaders(),
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    throw new Error(`POST ${path}: ${await readErrorMessage(resp)}`);
  }
  return resp.json() as Promise<T>;
}

async function call<T>(path: string, opts: CallOpts = {}): Promise<T> {
  const { method = "GET", body, auth = false, telegramId } = opts;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (auth) {
    headers.Authorization = "Bearer " + (await getSession(telegramId)).token;
  }

  let resp = await fetch(urlOf(path), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // Auto-refresh once if our cached session got rejected.
  if (resp.status === 401 && auth) {
    if (telegramId) linkedSessions.delete(telegramId);
    else demoSession = null;
    headers.Authorization = "Bearer " + (await getSession(telegramId)).token;
    resp = await fetch(urlOf(path), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  if (!resp.ok) {
    throw new Error(`${method} ${path}: ${await readErrorMessage(resp)}`);
  }
  return resp.json() as Promise<T>;
}

export interface HealthResponse {
  status: string;
  chainId: number;
  rpcUrl: string;
  contractsLoaded: boolean;
  rpcError?: string;
}

export interface AnnouncementJson {
  id: string;
  author: string;
  contentHash: string;
  uri: string;
  groupId: string;
  category: string;
  timestamp: number;
  revoked: boolean;
}

export interface AnnouncementsResponse {
  role: string;
  groupId: string;
  count: number;
  announcements: AnnouncementJson[];
}

export interface ChatChunk {
  id: string;
  sourceType: "announcement" | "document";
  sourceId: string;
  uri: string;
  groupId: string;
  score: number;
  scoreKind?: "cosine" | "keyword";
  snippet: string;
}

export interface ChatResponse {
  displayAnswer?: string;
  displaySources?: string[];
  answer: string;
  citations: string[];
  retrievedChunks: number;
  chunks: ChatChunk[];
  usedLLM?: boolean;
}

export interface LinkPrepareResponse {
  code: string;
  telegramId: string;
  linkUrl: string;
  expiresAt: string;
}

export const apiClient = {
  getSession,
  resetSession(telegramId?: string): void {
    if (telegramId) linkedSessions.delete(telegramId);
    else demoSession = null;
  },
  health: () => call<HealthResponse>("/api/health"),
  prepareLink: (telegramId: string) =>
    internalPost<LinkPrepareResponse>("/api/telegram/link/prepare", {
      telegramId,
    }),
  unlink: async (telegramId: string) => {
    linkedSessions.delete(telegramId);
    return internalPost<{ ok: boolean; removed: boolean }>(
      "/api/telegram/link/unlink",
      { telegramId }
    );
  },
  announcements: (telegramId: string) =>
    call<AnnouncementsResponse>("/api/announcements", {
      auth: true,
      telegramId,
    }),
  chat: (question: string, telegramId: string) =>
    call<ChatResponse>("/api/chat", {
      method: "POST",
      auth: true,
      telegramId,
      body: { question },
    }),
};
