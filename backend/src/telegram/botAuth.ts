import type { Request } from "express";
import { config } from "../config.js";

const PLACEHOLDER_SECRETS = new Set([
  "replace-me",
  "replace-with-a-long-random-string",
  "replace-me-with-a-long-random-string",
]);

function usableSecret(secret: string): string | null {
  if (!secret || PLACEHOLDER_SECRETS.has(secret)) return null;
  return secret;
}

export function isTelegramBotAuthorized(req: Request): boolean {
  const provided =
    req.header("x-telegram-bot-secret") ??
    req.header("x-telegram-demo-secret") ??
    "";
  const allowed = [
    usableSecret(config.telegram.botSecret),
    usableSecret(config.telegram.demoSecret),
  ].filter((s): s is string => Boolean(s));

  return allowed.includes(provided);
}

export function telegramSubjectFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;

  if (typeof b.telegramId === "string" || typeof b.telegramId === "number") {
    const id = String(b.telegramId).trim();
    return id.length > 0 ? id : null;
  }

  if (
    typeof b.telegramUserId === "string" ||
    typeof b.telegramUserId === "number"
  ) {
    const id = String(b.telegramUserId).trim();
    return id.length > 0 ? "user:" + id : null;
  }

  if (
    typeof b.telegramChatId === "string" ||
    typeof b.telegramChatId === "number"
  ) {
    const id = String(b.telegramChatId).trim();
    return id.length > 0 ? "chat:" + id : null;
  }

  return null;
}
