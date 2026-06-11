// Pure command handlers for the Telegram bot. Each returns the text that
// bot.ts sends to Telegram. Commands call the backend REST API; permission
// filtering remains centralized in /api/announcements and /api/chat.

import { config } from "../config.js";
import {
  apiClient,
  LinkRequiredError,
  type AnnouncementJson,
  type ChatChunk,
  type TelegramSession,
} from "./apiClient.js";
import { formatGroupLabel } from "./groupLabels.js";

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

function shortHex(hex: string, head = 6, tail = 4): string {
  if (typeof hex !== "string" || hex.length <= head + tail + 2) return hex;
  return hex.slice(0, head + 2) + "..." + hex.slice(-tail);
}

function fmtTimestamp(unix: number): string {
  return new Date(unix * 1000).toISOString().replace("T", " ").slice(0, 19);
}

function linkRequiredText(): string {
  return [
    "No wallet is linked to this Telegram user yet.",
    "",
    "Send /link, open the local page, connect MetaMask, and sign the link message.",
  ].join("\n");
}

function identityLines(s: TelegramSession): string[] {
  return [
    "Wallet: `" + s.address + "`",
    "Role: *" + s.role + "*",
    "Group: " + formatGroupLabel(s.groupId),
    "Token expires: " + new Date(s.expiresAt).toISOString(),
  ];
}

function renderChunk(c: ChatChunk): string {
  return (
    "  - `" +
    c.id +
    "` (" +
    (c.scoreKind ?? "?") +
    " " +
    c.score.toFixed(3) +
    ")"
  );
}

function renderAnnouncement(a: AnnouncementJson): string {
  const groupLabel =
    a.groupId === ZERO_BYTES32
      ? "BROADCAST"
      : "GROUP " + shortHex(a.groupId, 8, 4);
  return [
    "*#" + a.id + "* - " + groupLabel + " - " + fmtTimestamp(a.timestamp),
    "hash: `" + shortHex(a.contentHash) + "`",
    "uri:  " + a.uri,
  ].join("\n");
}

function isLinkRequired(err: unknown): boolean {
  return err instanceof LinkRequiredError;
}

export function cmdStart(): string {
  return [
    "*Decentralised Academic Assistant*",
    "",
    "I call the same REST API as the web frontend.",
    "",
    "Send /link to connect your wallet to this Telegram user.",
    "Then use /whoami, /announcements, and /chat _<question>_.",
  ].join("\n");
}

export function cmdHelp(): string {
  return [
    "Available commands:",
    "",
    "/start - intro",
    "/help - this message",
    "/link - link this Telegram user to a wallet",
    "/whoami - show linked wallet, role, and group",
    "/unlink - remove the linked wallet",
    "/status - backend health plus linked identity",
    "/announcements - visible announcements",
    "/chat _<question>_ - clean RAG answer",
  ].join("\n");
}

export async function cmdLink(telegramId: string): Promise<string> {
  const link = await apiClient.prepareLink(telegramId);
  return [
    "*Link your wallet*",
    "",
    "Open this local page and sign the MetaMask message:",
    link.linkUrl,
    "",
    "Code expires: " + link.expiresAt,
  ].join("\n");
}

export async function cmdWhoami(telegramId: string): Promise<string> {
  try {
    const s = await apiClient.getSession(telegramId);
    return ["*Linked Telegram identity*", ...identityLines(s)].join("\n");
  } catch (err) {
    if (isLinkRequired(err)) return linkRequiredText();
    throw err;
  }
}

export async function cmdUnlink(telegramId: string): Promise<string> {
  const r = await apiClient.unlink(telegramId);
  return r.removed
    ? "Linked wallet removed. Send /link to connect another wallet."
    : "No linked wallet was stored for this Telegram user.";
}

export async function cmdStatus(telegramId: string): Promise<string> {
  const h = await apiClient.health();
  const lines = [
    "*Backend status*",
    "Status: " + h.status,
    "Chain id: `" + h.chainId + "`",
    "RPC: `" + h.rpcUrl + "`",
    "Contracts loaded: " + (h.contractsLoaded ? "yes" : "no"),
    h.rpcError ? "RPC error: " + h.rpcError : "",
  ].filter((l) => l !== "");

  try {
    const s = await apiClient.getSession(telegramId);
    lines.push("", "*Linked wallet*", ...identityLines(s));
  } catch (err) {
    if (isLinkRequired(err)) {
      lines.push("", "Wallet: not linked. Send /link.");
    } else {
      throw err;
    }
  }
  return lines.join("\n");
}

export async function cmdAnnouncements(telegramId: string): Promise<string> {
  try {
    const data = await apiClient.announcements(telegramId);
    if (!data.announcements || data.announcements.length === 0) {
      return "_No announcements visible to your role/group._";
    }

    const sorted = [...data.announcements].sort(
      (a, b) => b.timestamp - a.timestamp
    );
    const lines: string[] = [
      "*Announcements visible to " + data.role + "* (" + data.count + " total):",
      "",
    ];
    for (const a of sorted.slice(0, 5)) {
      lines.push(renderAnnouncement(a));
      lines.push("");
    }
    if (sorted.length > 5) {
      lines.push(
        "...and " + (sorted.length - 5) + " more (open the web app to see all)."
      );
    }
    return lines.join("\n");
  } catch (err) {
    if (isLinkRequired(err)) return linkRequiredText();
    throw err;
  }
}

export async function cmdChat(
  question: string,
  telegramId: string
): Promise<string> {
  try {
    const r = await apiClient.chat(question, telegramId);

    const answerText = r.displayAnswer ?? r.answer ?? "(no answer)";
    const sources =
      r.displaySources && r.displaySources.length > 0
        ? r.displaySources
        : r.citations ?? [];

    const lines: string[] = ["*Q:* " + question, "", answerText];

    if (sources.length > 0) {
      lines.push("");
      const label = sources.length === 1 ? "Source:" : "Sources:";
      lines.push(label + " " + sources.map((c) => "`" + c + "`").join(" "));
    }

    if (config.telegram.debugRag) {
      lines.push("");
      lines.push("_(debug - set TELEGRAM_DEBUG_RAG=false to hide)_");
      lines.push(
        "Retrieved " +
          r.retrievedChunks +
          " chunk(s)" +
          (r.usedLLM === true ? " - LLM-generated" : " - extractive")
      );
      for (const c of (r.chunks ?? []).slice(0, 5)) {
        lines.push(renderChunk(c));
      }
    }

    return lines.join("\n");
  } catch (err) {
    if (isLinkRequired(err)) return linkRequiredText();
    throw err;
  }
}
