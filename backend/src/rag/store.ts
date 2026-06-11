// In-memory store for indexed chunks. Pure data layer — no chain reads,
// no embeddings yet. Phase 12 will plug a retriever on top.

import type { IndexedChunk, IndexStats, SourceType } from "./types.js";
import {
  isEmbeddingsConfigured,
  isEmbeddingsHealthy,
  getEmbeddingModelName,
} from "./embeddings.js";

const chunks = new Map<string, IndexedChunk>();
let lastIndexedAt: string | null = null;

export function add(chunk: IndexedChunk): void {
  chunks.set(chunk.id, chunk);
}

export function getById(id: string): IndexedChunk | undefined {
  return chunks.get(id);
}

export function getAll(): IndexedChunk[] {
  return Array.from(chunks.values());
}

export function size(): number {
  return chunks.size;
}

export function clear(): void {
  chunks.clear();
  lastIndexedAt = null;
}

export function markIndexed(): void {
  lastIndexedAt = new Date().toISOString();
}

export function filter(
  predicate: (c: IndexedChunk) => boolean
): IndexedChunk[] {
  return getAll().filter(predicate);
}

export function stats(): IndexStats {
  const byType: Record<SourceType, number> = { announcement: 0, document: 0 };
  const byGroup: Record<string, number> = {};
  let revokedCount = 0;
  let embeddedChunks = 0;
  for (const c of chunks.values()) {
    byType[c.sourceType]++;
    byGroup[c.groupId] = (byGroup[c.groupId] ?? 0) + 1;
    if (c.revoked) revokedCount++;
    if (c.embedding && c.embedding.length > 0) embeddedChunks++;
  }
  return {
    totalChunks: chunks.size,
    byType,
    byGroup,
    revokedCount,
    lastIndexedAt,
    embeddingsEnabled: isEmbeddingsConfigured(),
    embeddingsHealthy: isEmbeddingsHealthy(),
    embeddingModel: getEmbeddingModelName(),
    embeddedChunks,
  };
}
