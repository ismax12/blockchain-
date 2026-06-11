// Vector embeddings via Ollama, with graceful degradation.
//
// Public surface:
//   - isEmbeddingsConfigured()           : boolean (env says we should try)
//   - isEmbeddingsHealthy()              : boolean | null (last known live state)
//   - getEmbeddingModelName()            : string for status reporting
//   - embedQuery(text)  -> Promise<number[] | null>
//   - embedDocument(text) -> Promise<number[] | null>
//   - cosineSimilarity(a, b) -> number
//
// Both embed* helpers return null on any failure (network, 5xx, malformed
// response). The caller is expected to fall back to keyword scoring.

import { config } from "../config.js";
import { logger } from "../services/logger.js";

const HEALTH_RECHECK_MS = 60_000;

let _healthy: boolean | null = null;
let _lastFailureAt = 0;

export function isEmbeddingsConfigured(): boolean {
  return config.embedding.provider === "ollama";
}

export function isEmbeddingsHealthy(): boolean | null {
  return _healthy;
}

export function getEmbeddingModelName(): string {
  return config.embedding.model;
}

/**
 * Wrap nomic-embed-text's prefix convention (cf. nomic-embed-text README).
 * Other models don't need a prefix; we leave the input untouched for them.
 */
function applyModelPrefix(text: string, kind: "query" | "document"): string {
  if (config.embedding.model.startsWith("nomic-embed-text")) {
    return kind === "query"
      ? `search_query: ${text}`
      : `search_document: ${text}`;
  }
  return text;
}

async function embedRaw(text: string): Promise<number[] | null> {
  if (!isEmbeddingsConfigured()) return null;

  // Recently failed? Skip retrying for HEALTH_RECHECK_MS to avoid spamming
  // a known-down Ollama on every chat call.
  if (_healthy === false && Date.now() - _lastFailureAt < HEALTH_RECHECK_MS) {
    return null;
  }

  try {
    const resp = await fetch(`${config.llm.host}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.embedding.model,
        prompt: text,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) {
      throw new Error(`Ollama /api/embeddings returned HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as { embedding?: number[] };
    if (!Array.isArray(data.embedding) || data.embedding.length === 0) {
      throw new Error("Ollama returned an empty embedding");
    }
    if (_healthy !== true) {
      logger.info(
        `embeddings: Ollama at ${config.llm.host} reachable; using model ` +
          `${config.embedding.model}`
      );
    }
    _healthy = true;
    return data.embedding;
  } catch (err) {
    if (_healthy !== false) {
      logger.warn(
        `embeddings: Ollama unreachable (${(err as Error).message}); ` +
          `retriever will fall back to keyword scoring`
      );
    }
    _healthy = false;
    _lastFailureAt = Date.now();
    return null;
  }
}

export function embedQuery(text: string): Promise<number[] | null> {
  return embedRaw(applyModelPrefix(text, "query"));
}

export function embedDocument(text: string): Promise<number[] | null> {
  return embedRaw(applyModelPrefix(text, "document"));
}

/**
 * Cosine similarity in [-1, 1]; for normalized embeddings this is the
 * dot product. We fall back to the dot/(||a||·||b||) form so we don't
 * depend on the embedder's normalization.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
