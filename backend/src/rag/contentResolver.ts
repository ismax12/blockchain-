// Local resolver for off-chain announcement bodies.
//
// When a professor publishes through POST /api/announcement we persist the
// canonical-JSON payload at backend/data/announcements/<contentHash>.json.
// The indexer calls into this module while building chunks; the verifier
// recomputes keccak256(canonicalJson(payload)) and refuses to use a file
// whose hash does not match what the chain stored. So a tampered file is
// silently ignored — the indexer falls back to metadata-only.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { keccak256OfJson } from "../services/hash.js";
import { logger } from "../services/logger.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// backend/src/rag/contentResolver.ts  ->  ../../data/announcements
export const ANNOUNCEMENTS_DIR = resolve(
  __dirname,
  "..",
  "..",
  "data",
  "announcements"
);

export const LOCAL_URI_PREFIX = "local://announcement/";

export interface AnnouncementPayload {
  title?: string;
  body?: string;
  authorAddress?: string;
  groupId?: string;
  category?: string;
  issuedAt?: string;
  [extra: string]: unknown;
}

/**
 * Try to resolve the off-chain body of an announcement from the local
 * filesystem. Returns null on any failure (file missing, invalid JSON,
 * hash mismatch, non-local URI scheme).
 */
export function resolveAnnouncementPayload(
  contentHash: string,
  uri: string
): AnnouncementPayload | null {
  if (typeof uri !== "string" || !uri.startsWith(LOCAL_URI_PREFIX)) {
    return null; // ipfs:// or https:// — out of scope for the local resolver
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(contentHash)) {
    return null;
  }

  const file = join(ANNOUNCEMENTS_DIR, contentHash.toLowerCase() + ".json");
  if (!existsSync(file)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf-8"));
  } catch (err) {
    logger.warn(
      `contentResolver: invalid JSON at ${file}: ${(err as Error).message}`
    );
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const payload = parsed as AnnouncementPayload;

  const computed = keccak256OfJson(payload);
  if (computed.toLowerCase() !== contentHash.toLowerCase()) {
    logger.warn(
      `contentResolver: hash mismatch for ${contentHash} (computed ${computed}); ` +
        `ignoring local payload`
    );
    return null;
  }

  return payload;
}
