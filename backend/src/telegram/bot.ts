// Telegram bot entry point.
//
//   npm run bot:telegram
//
// The bot calls the same backend REST endpoints as the web frontend. Each
// Telegram user links a wallet with /link; after that, the backend mints a
// normal session token for the linked wallet before /announcements or /chat.

import TelegramBot, { type Message } from "node-telegram-bot-api";

import { config } from "../config.js";
import { logger } from "../services/logger.js";
import { apiClient } from "./apiClient.js";
import {
  cmdStart,
  cmdHelp,
  cmdLink,
  cmdWhoami,
  cmdUnlink,
  cmdStatus,
  cmdAnnouncements,
  cmdChat,
} from "./commands.js";

const PLACEHOLDER_SECRETS = new Set([
  "replace-me",
  "replace-with-a-long-random-string",
  "replace-me-with-a-long-random-string",
]);

function die(msg: string): never {
  console.error("\n[telegram-bot] " + msg + "\n");
  process.exit(1);
}

function usableSecret(): boolean {
  return Boolean(
    (config.telegram.botSecret &&
      !PLACEHOLDER_SECRETS.has(config.telegram.botSecret)) ||
      (config.telegram.demoSecret &&
        !PLACEHOLDER_SECRETS.has(config.telegram.demoSecret))
  );
}

function telegramSubject(msg: Message): string {
  if (msg.from?.id !== undefined) {
    return "user:" + msg.from.id.toString();
  }
  return "chat:" + msg.chat.id.toString();
}

async function main(): Promise<void> {
  if (!config.telegram.botToken) {
    die(
      "BOT_TOKEN is not set in .env. Create a bot with @BotFather on Telegram, " +
        "copy its token into backend/.env, then run `npm run bot:telegram` again."
    );
  }
  if (!usableSecret()) {
    die(
      "TELEGRAM_BOT_SECRET is not set. Pick a long random string, set it in " +
        "backend/.env, and keep the same value for the backend and bot."
    );
  }

  try {
    const h = await apiClient.health();
    logger.info(
      `telegram: backend reachable at ${config.telegram.apiBase} ` +
        `(status=${h.status}, chainId=${h.chainId}, contractsLoaded=${h.contractsLoaded})`
    );
  } catch (err) {
    die(
      `Could not reach backend at ${config.telegram.apiBase}: ${
        (err as Error).message
      }. Start the backend (\`npm run dev\`) before launching the bot.`
    );
  }

  const bot = new TelegramBot(config.telegram.botToken, { polling: true });

  bot.onText(/^\/start\b/, async (msg) => {
    await reply(bot, msg.chat.id, cmdStart());
  });

  bot.onText(/^\/help\b/, async (msg) => {
    await reply(bot, msg.chat.id, cmdHelp());
  });

  bot.onText(/^\/link\b/, async (msg) => {
    await safe(bot, msg.chat.id, () => cmdLink(telegramSubject(msg)));
  });

  bot.onText(/^\/whoami\b/, async (msg) => {
    await safe(bot, msg.chat.id, () => cmdWhoami(telegramSubject(msg)));
  });

  bot.onText(/^\/unlink\b/, async (msg) => {
    await safe(bot, msg.chat.id, () => cmdUnlink(telegramSubject(msg)));
  });

  bot.onText(/^\/status\b/, async (msg) => {
    await safe(bot, msg.chat.id, () => cmdStatus(telegramSubject(msg)));
  });

  bot.onText(/^\/announcements\b/, async (msg) => {
    await safe(bot, msg.chat.id, () => cmdAnnouncements(telegramSubject(msg)));
  });

  bot.onText(/^\/chat(?:\s+(.+))?$/s, async (msg, match) => {
    const question = (match?.[1] ?? "").trim();
    if (!question) {
      await reply(bot, msg.chat.id, "Usage: `/chat your question here`");
      return;
    }
    await safe(bot, msg.chat.id, () => cmdChat(question, telegramSubject(msg)));
  });

  bot.on("polling_error", (err) => {
    logger.warn("telegram: polling_error: " + (err as Error).message);
  });

  logger.info("telegram: bot started, polling for updates");
}

async function reply(
  bot: TelegramBot,
  chatId: number,
  text: string
): Promise<void> {
  try {
    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
  } catch (err) {
    logger.warn(
      "telegram: Markdown send failed, retrying as plain text: " +
        (err as Error).message
    );
    await bot.sendMessage(chatId, text);
  }
}

async function safe(
  bot: TelegramBot,
  chatId: number,
  fn: () => Promise<string>
): Promise<void> {
  try {
    const out = await fn();
    await reply(bot, chatId, out);
  } catch (err) {
    const m = (err as Error).message ?? "unknown error";
    logger.error("telegram: command failed: " + m);
    try {
      await bot.sendMessage(chatId, "Error: " + m);
    } catch {
      /* swallow */
    }
  }
}

await main();
