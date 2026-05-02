// Hashing helpers shared across the announcement / document routes.
//
// - keccak256OfJson: deterministic announcement content fingerprint.
// - sha256OfBase64 : SHA-256 of a file payload (matches the brief's
//                    "compares SHA-256" requirement for documents).

import { keccak256, sha256, toBytes } from "viem";

/** Stable JSON serializer: object keys are sorted recursively. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return (
    "{" +
    keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(obj[k])).join(",") +
    "}"
  );
}

/** keccak256 of the canonical JSON form of a payload. */
export function keccak256OfJson(payload: unknown): `0x${string}` {
  return keccak256(toBytes(canonicalJson(payload)));
}

/** SHA-256 of an opaque base64-encoded blob (e.g. a PDF body uploaded via JSON). */
export function sha256OfBase64(base64: string): `0x${string}` {
  const bytes = new Uint8Array(Buffer.from(base64, "base64"));
  return sha256(bytes);
}
