// Shared types for the RAG indexer + (Phase 12) retriever.

export type SourceType = "announcement" | "document";

export interface IndexedChunk {
  /** Unique chunk id, e.g. "announcement:1" or "document:0xabc…". */
  id: string;
  sourceType: SourceType;
  /** The on-chain identifier that produced this chunk (announcement id or doc hash). */
  sourceId: string;
  /** Plain-text representation that the retriever will match against. */
  text: string;
  /** 0x0 means "broadcast / no group restriction" (used for documents and broadcast announcements). */
  groupId: `0x${string}`;
  uri: string;
  /** Unix seconds. */
  timestamp: number;
  metadata: Record<string, unknown>;
  /** Only meaningful for announcements; documents are not revoked. */
  revoked?: boolean;
  /** Vector embedding of `text` (Phase 18). Undefined if embeddings disabled or Ollama unreachable. */
  embedding?: number[];
}

export interface IndexStats {
  totalChunks: number;
  byType: Record<SourceType, number>;
  byGroup: Record<string, number>;
  revokedCount: number;
  lastIndexedAt: string | null;
  /** True when EMBEDDING_PROVIDER is configured (regardless of reachability). */
  embeddingsEnabled: boolean;
  /** Last known reachability of the embedder; null = not yet attempted. */
  embeddingsHealthy: boolean | null;
  /** Embedding model name (e.g. "nomic-embed-text"). */
  embeddingModel: string;
  /** Number of stored chunks that successfully obtained an embedding. */
  embeddedChunks: number;
}
