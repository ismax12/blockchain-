// Permission-aware keyword retriever. No vector DB, no embeddings —
// MVP scoring by token overlap against chunk text + metadata + URI.
// Crucially, the visibility filter runs *before* scoring, so the LLM
// (Phase 12 generator) never sees chunks the caller is not allowed to read.

import type { RoleName } from "../services/session.js";
import { listIndexed } from "./indexer.js";
import type { IndexedChunk, SourceType } from "./types.js";

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as `0x${string}`;

// Tiny English stop-word list — enough to drop noise without depending on
// an NLP package.
const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "did", "do",
  "does", "for", "from", "had", "has", "have", "i", "in", "is", "it", "its",
  "me", "my", "no", "not", "of", "on", "or", "our", "so", "that", "the",
  "their", "them", "this", "those", "to", "us", "was", "we", "were", "what",
  "when", "where", "which", "who", "why", "will", "with", "you", "your",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export interface RetrieverInput {
  question: string;
  role: RoleName;
  groupId: `0x${string}`;
  topK?: number;
}

export interface RetrievedChunk {
  id: string;
  sourceType: SourceType;
  sourceId: string;
  uri: string;
  groupId: `0x${string}`;
  score: number;
  snippet: string;
  text: string;
}

// ─────────────────────────────────────────────────────────────────────────
// Permission filter — runs BEFORE scoring.
// ─────────────────────────────────────────────────────────────────────────
function isVisibleTo(
  c: IndexedChunk,
  role: RoleName,
  groupId: `0x${string}`
): boolean {
  // Revoked announcements are never surfaced.
  if (c.revoked) return false;

  // Professors and admins see every non-revoked chunk.
  if (role === "PROFESSOR" || role === "ADMIN") return true;

  // Students see broadcast chunks plus their own group's chunks.
  if (role === "STUDENT") {
    return c.groupId === ZERO_BYTES32 || c.groupId === groupId;
  }

  // UNKNOWN — only fully public (broadcast) chunks. No protected content.
  return c.groupId === ZERO_BYTES32;
}

// ─────────────────────────────────────────────────────────────────────────
// Keyword scoring
// ─────────────────────────────────────────────────────────────────────────
function scoreChunk(c: IndexedChunk, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 0;

  // Build a single haystack: text + serialized metadata + URI parts.
  // Splitting the URI on common separators surfaces filename hints
  // (e.g. "lab-cancel.json" -> "lab", "cancel", "json") so a student
  // asking "is the lab cancelled?" can find the relevant announcement
  // even though the body itself is off-chain.
  const uriParts = c.uri.split(/[/.\-_]+/);
  const haystack = [c.text, JSON.stringify(c.metadata), ...uriParts]
    .join(" ")
    .toLowerCase();

  let score = 0;
  for (const tok of queryTokens) {
    if (haystack.includes(tok)) score += 1;
  }
  return score;
}

function snippet(text: string, max = 240): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + "…";
}

// ─────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────
export function retrieve(input: RetrieverInput): RetrievedChunk[] {
  const topK = input.topK ?? 5;
  const tokens = tokenize(input.question);

  // 1. Permission-filter the index BEFORE scoring.
  const visible = listIndexed().filter((c) =>
    isVisibleTo(c, input.role, input.groupId)
  );

  // 2. Score every visible chunk.
  const scored = visible.map((c) => ({ chunk: c, score: scoreChunk(c, tokens) }));

  // 3. Drop zero-scored chunks; tie-break by recency.
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.chunk.timestamp - a.chunk.timestamp;
  });
  const positives = scored.filter((s) => s.score > 0).slice(0, topK);

  return positives.map((s) => ({
    id: s.chunk.id,
    sourceType: s.chunk.sourceType,
    sourceId: s.chunk.sourceId,
    uri: s.chunk.uri,
    groupId: s.chunk.groupId,
    score: s.score,
    snippet: snippet(s.chunk.text),
    text: s.chunk.text,
  }));
}
