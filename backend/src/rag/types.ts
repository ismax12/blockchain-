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
}

export interface IndexStats {
  totalChunks: number;
  byType: Record<SourceType, number>;
  byGroup: Record<string, number>;
  revokedCount: number;
  lastIndexedAt: string | null;
}
