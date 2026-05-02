// Per-address nonce store with TTL and one-shot consumption.
// Backed by a Map<lowercaseAddress, {nonce, expiresAt}>.
// Adequate for an MVP single-process server; swap for Redis in prod.

import { randomBytes } from "node:crypto";

interface NonceEntry {
  nonce: string;
  expiresAt: number;
}

const TTL_MS = 5 * 60 * 1000; // 5 minutes — enough time to sign in MetaMask

const store = new Map<string, NonceEntry>();

export function issueNonce(address: string): string {
  const nonce = randomBytes(16).toString("hex");
  store.set(address.toLowerCase(), {
    nonce,
    expiresAt: Date.now() + TTL_MS,
  });
  return nonce;
}

/** Validate-and-burn: returns true exactly once for a matching live nonce. */
export function consumeNonce(address: string, nonce: string): boolean {
  const key = address.toLowerCase();
  const entry = store.get(key);
  if (!entry) return false;
  if (entry.expiresAt < Date.now()) {
    store.delete(key);
    return false;
  }
  if (entry.nonce !== nonce) return false;
  store.delete(key); // one-shot — replay-safe
  return true;
}
