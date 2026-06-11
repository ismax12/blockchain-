// Permission-aware retriever.
//   - Permission filter (revoked + role/group) ALWAYS runs first; chunks
//     the caller cannot see never enter the scoring pool.
//   - When embeddings are configured AND the question can be embedded,
//     visible chunks are ranked by cosine similarity. Visible chunks
//     without an embedding fall back to a normalized keyword score
//     (dampened by 0.5 so cosine matches outrank keyword fallbacks).
//   - When embeddings are unavailable (env unset, Ollama down, or the
//     question embed fails), the whole pool falls back to keyword
//     scoring — exactly the Phase 12 behavior.

import type { RoleName } from "../services/session.js";
import { listIndexed } from "./indexer.js";
import type { IndexedChunk, SourceType } from "./types.js";
import {
  embedQuery,
  cosineSimilarity,
  isEmbeddingsConfigured,
} from "./embeddings.js";

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as `0x${string}`;

const COSINE_THRESHOLD = 0.3;       // below this we treat the chunk as irrelevant
const KEYWORD_THRESHOLD = 0;        // any positive token hit counts
const KEYWORD_FALLBACK_DAMP = 0.5;  // when mixed with cosine, dampen keyword score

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
  /** Which scoring scheme produced this score. */
  scoreKind: "cosine" | "keyword";
  snippet: string;
  text: string;
}

// ─────────────────────────────────────────────────────────────────────
// Permission filter — runs BEFORE scoring.
// ─────────────────────────────────────────────────────────────────────
function isVisibleTo(
  c: IndexedChunk,
  role: RoleName,
  groupId: `0x${string}`
): boolean {
  if (c.revoked) return false;
  if (role === "PROFESSOR" || role === "ADMIN") return true;
  if (role === "STUDENT") {
    return c.groupId === ZERO_BYTES32 || c.groupId === groupId;
  }
  return c.groupId === ZERO_BYTES32; // UNKNOWN — only fully public
}

// ─────────────────────────────────────────────────────────────────────
// Keyword scoring (kept from Phase 12 — used as fallback)
// ─────────────────────────────────────────────────────────────────────
function keywordScore(c: IndexedChunk, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 0;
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

function toResult(
  c: IndexedChunk,
  score: number,
  scoreKind: "cosine" | "keyword"
): RetrievedChunk {
  return {
    id: c.id,
    sourceType: c.sourceType,
    sourceId: c.sourceId,
    uri: c.uri,
    groupId: c.groupId,
    score,
    scoreKind,
    snippet: snippet(c.text),
    text: c.text,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────
export async function retrieve(
  input: RetrieverInput
): Promise<RetrievedChunk[]> {
  const topK = input.topK ?? 5;
  const tokens = tokenize(input.question);
  const visible = listIndexed().filter((c) =>
    isVisibleTo(c, input.role, input.groupId)
  );
  if (visible.length === 0) return [];

  // ---- 1. Vector path ---------------------------------------------------
  if (isEmbeddingsConfigured()) {
    const qEmb = await embedQuery(input.question);
    if (qEmb && qEmb.length > 0) {
      const scored = visible.map((c) => {
        if (c.embedding && c.embedding.length === qEmb.length) {
          const cos = cosineSimilarity(qEmb, c.embedding);
          return { c, score: cos, kind: "cosine" as const };
        }
        // Visible chunk that never got embedded (Ollama was down at index time)
        // — rescue it with a dampened keyword score so it can still surface.
        const kw = keywordScore(c, tokens);
        const norm = tokens.length === 0 ? 0 : kw / tokens.length;
        return {
          c,
          score: norm * KEYWORD_FALLBACK_DAMP,
          kind: "keyword" as const,
        };
      });

      const kept = scored
        .filter((s) =>
          s.kind === "cosine"
            ? s.score >= COSINE_THRESHOLD
            : s.score > 0
        )
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return b.c.timestamp - a.c.timestamp;
        })
        .slice(0, topK);

      return kept.map((s) => toResult(s.c, s.score, s.kind));
    }
  }

  // ---- 2. Pure keyword fallback (Phase 12 behavior) --------------------
  const scored = visible.map((c) => ({
    c,
    score: keywordScore(c, tokens),
  }));
  const positives = scored
    .filter((s) => s.score > KEYWORD_THRESHOLD)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.c.timestamp - a.c.timestamp;
    })
    .slice(0, topK);

  return positives.map((s) => toResult(s.c, s.score, "keyword"));
}
