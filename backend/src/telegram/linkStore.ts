import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { getAddress, isAddress, type Address } from "viem";

const LINK_TTL_MS = 10 * 60 * 1000;
const LINKS_FILE = join(process.cwd(), "data", "telegram-links.json");

export interface LinkCode {
  code: string;
  telegramId: string;
  createdAt: number;
  expiresAt: number;
}

export interface LinkedWallet {
  telegramId: string;
  walletAddress: Address;
  linkedAt: number;
}

interface PersistedLinks {
  links?: Record<string, { walletAddress: Address; linkedAt: number }>;
}

const pendingCodes = new Map<string, LinkCode>();
const linkedWallets = new Map<string, LinkedWallet>();

function normalizeTelegramId(telegramId: string | number): string {
  const id = String(telegramId).trim();
  if (!id) {
    throw new Error("Missing Telegram id");
  }
  return id;
}

function loadLinks(): void {
  if (!existsSync(LINKS_FILE)) return;
  try {
    const parsed = JSON.parse(readFileSync(LINKS_FILE, "utf8")) as PersistedLinks;
    for (const [telegramId, link] of Object.entries(parsed.links ?? {})) {
      if (isAddress(link.walletAddress)) {
        linkedWallets.set(telegramId, {
          telegramId,
          walletAddress: getAddress(link.walletAddress),
          linkedAt: link.linkedAt,
        });
      }
    }
  } catch {
    // Ignore a bad local cache; users can relink with /link.
  }
}

function persistLinks(): void {
  const links: PersistedLinks["links"] = {};
  for (const [telegramId, link] of linkedWallets.entries()) {
    links[telegramId] = {
      walletAddress: link.walletAddress,
      linkedAt: link.linkedAt,
    };
  }
  mkdirSync(dirname(LINKS_FILE), { recursive: true });
  writeFileSync(LINKS_FILE, JSON.stringify({ links }, null, 2));
}

function pruneExpiredCodes(): void {
  const now = Date.now();
  for (const [code, rec] of pendingCodes.entries()) {
    if (rec.expiresAt <= now) pendingCodes.delete(code);
  }
}

export function buildTelegramLinkMessage(
  address: string,
  code: string
): string {
  return (
    "Link Telegram account to wallet " +
    address +
    " for Decentralised Academic Assistant. Code: " +
    code
  );
}

export function createLinkCode(telegramId: string | number): LinkCode {
  pruneExpiredCodes();
  const id = normalizeTelegramId(telegramId);
  const rec: LinkCode = {
    code: randomBytes(16).toString("hex"),
    telegramId: id,
    createdAt: Date.now(),
    expiresAt: Date.now() + LINK_TTL_MS,
  };
  pendingCodes.set(rec.code, rec);
  return rec;
}

export function consumeLinkCode(code: string): LinkCode | null {
  pruneExpiredCodes();
  const rec = pendingCodes.get(code);
  if (!rec) return null;
  pendingCodes.delete(code);
  return rec;
}

export function saveLinkedWallet(
  telegramId: string | number,
  walletAddress: string
): LinkedWallet {
  if (!isAddress(walletAddress)) {
    throw new Error("Invalid wallet address");
  }
  const id = normalizeTelegramId(telegramId);
  const link: LinkedWallet = {
    telegramId: id,
    walletAddress: getAddress(walletAddress),
    linkedAt: Date.now(),
  };
  linkedWallets.set(id, link);
  persistLinks();
  return link;
}

export function getLinkedWallet(
  telegramId: string | number
): LinkedWallet | null {
  return linkedWallets.get(normalizeTelegramId(telegramId)) ?? null;
}

export function unlinkWallet(telegramId: string | number): boolean {
  const removed = linkedWallets.delete(normalizeTelegramId(telegramId));
  if (removed) persistLinks();
  return removed;
}

loadLinks();
