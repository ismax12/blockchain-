// RAG indexer — pulls announcement + document data from the deployed
// contracts and turns each one into a single text chunk in the in-memory
// store. Phase 12 will add embeddings, retrieval and LLM generation.
//
// What we index *today* (Phase 11):
//   - Announcements: metadata only (id, author, group, category, hash, uri,
//     timestamp, revoked). The off-chain body is reachable via `uri`, but
//     we do not fetch it yet — this avoids any network dependency at boot
//     and keeps the indexer deterministic for the demo.
//   - Documents: title + uri + hash, discovered via the
//     DocumentRegistered events emitted by DocumentRegistry.

import type { Address } from "viem";

import { publicClient } from "../chain/client.js";
import {
  ANNOUNCEMENT_LOG_ABI,
  DOCUMENT_REGISTRY_ABI,
} from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { logger } from "../services/logger.js";

import * as store from "./store.js";
import { embedDocument } from "./embeddings.js";
import {
  resolveAnnouncementPayload,
  type AnnouncementPayload,
} from "./contentResolver.js";
import type { IndexedChunk, IndexStats } from "./types.js";

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as `0x${string}`;

interface AnnouncementOnChain {
  id: bigint;
  author: `0x${string}`;
  contentHash: `0x${string}`;
  uri: string;
  groupId: `0x${string}`;
  category: `0x${string}`;
  timestamp: bigint;
  revoked: boolean;
}

interface DocumentOnChain {
  sha256Hash: `0x${string}`;
  registeredBy: `0x${string}`;
  title: string;
  uri: string;
  registeredAt: bigint;
}

// ─────────────────────────────────────────────────────────────────────────
// Text rendering
// ─────────────────────────────────────────────────────────────────────────

function announcementText(
  a: AnnouncementOnChain,
  payload?: AnnouncementPayload | null
): string {
  const groupLabel =
    a.groupId === ZERO_BYTES32 ? "BROADCAST" : a.groupId.slice(0, 12) + "…";
  const status = a.revoked ? " [REVOKED]" : "";
  const lines: string[] = [];
  // Real off-chain content first — this is what the LLM / keyword scorer
  // actually wants to read. Metadata follows for traceability.
  if (payload) {
    if (typeof payload.title === "string" && payload.title.length > 0) {
      lines.push(`Title: ${payload.title}`);
    }
    if (typeof payload.body === "string" && payload.body.length > 0) {
      lines.push(`Body: ${payload.body}`);
    }
    if (lines.length > 0) lines.push("");
  }
  lines.push(
    `Announcement #${a.id.toString()}${status}`,
    `Group: ${groupLabel}`,
    `Author: ${a.author}`,
    `Category: ${a.category}`,
    `Content hash: ${a.contentHash}`,
    `URI: ${a.uri}`,
    `Published at: ${new Date(Number(a.timestamp) * 1000).toISOString()}`
  );
  return lines.join("\n");
}

function documentText(d: DocumentOnChain): string {
  return [
    `Document: ${d.title}`,
    `URI: ${d.uri}`,
    `SHA-256: ${d.sha256Hash}`,
    `Registered by: ${d.registeredBy}`,
    `Registered at: ${new Date(
      Number(d.registeredAt) * 1000
    ).toISOString()}`,
  ].join("\n");
}

// ─────────────────────────────────────────────────────────────────────────
// Single-item indexing
// ─────────────────────────────────────────────────────────────────────────

export async function indexAnnouncement(
  announcementLog: Address,
  id: bigint
): Promise<IndexedChunk | null> {
  let ann: AnnouncementOnChain;
  try {
    ann = (await publicClient.readContract({
      address: announcementLog,
      abi: ANNOUNCEMENT_LOG_ABI,
      functionName: "getById",
      args: [id],
    })) as unknown as AnnouncementOnChain;
  } catch (err) {
    logger.debug(
      `indexer: skip announcement #${id} (${(err as Error).message})`
    );
    return null;
  }

  // Try to resolve the off-chain body locally; the resolver verifies the
  // file's keccak256 against the on-chain contentHash and ignores tampered
  // files. If resolution returns null we fall back to metadata-only text.
  const payload = resolveAnnouncementPayload(ann.contentHash, ann.uri);

  const chunk: IndexedChunk = {
    id: `announcement:${id.toString()}`,
    sourceType: "announcement",
    sourceId: id.toString(),
    text: announcementText(ann, payload),
    groupId: ann.groupId,
    uri: ann.uri,
    timestamp: Number(ann.timestamp),
    revoked: ann.revoked,
    metadata: {
      contentHash: ann.contentHash,
      author: ann.author,
      category: ann.category,
      ...(payload?.title ? { title: payload.title } : {}),
      hasBody: payload?.body ? true : false,
    },
  };
  // Best-effort embedding; null when EMBEDDING_PROVIDER is unset or Ollama is down.
  const emb = await embedDocument(chunk.text);
  if (emb) chunk.embedding = emb;
  store.add(chunk);
  return chunk;
}

export async function indexDocument(
  documentRegistry: Address,
  sha256Hash: `0x${string}`
): Promise<IndexedChunk | null> {
  let doc: DocumentOnChain;
  try {
    doc = (await publicClient.readContract({
      address: documentRegistry,
      abi: DOCUMENT_REGISTRY_ABI,
      functionName: "getByHash",
      args: [sha256Hash],
    })) as unknown as DocumentOnChain;
  } catch (err) {
    logger.debug(
      `indexer: skip document ${sha256Hash} (${(err as Error).message})`
    );
    return null;
  }

  const chunk: IndexedChunk = {
    id: `document:${sha256Hash}`,
    sourceType: "document",
    sourceId: sha256Hash,
    text: documentText(doc),
    // Documents are not group-scoped — anyone with the hash can verify.
    groupId: ZERO_BYTES32,
    uri: doc.uri,
    timestamp: Number(doc.registeredAt),
    metadata: {
      title: doc.title,
      registeredBy: doc.registeredBy,
      sha256Hash: doc.sha256Hash,
    },
  };
  const emb = await embedDocument(chunk.text);
  if (emb) chunk.embedding = emb;
  store.add(chunk);
  return chunk;
}

// ─────────────────────────────────────────────────────────────────────────
// Bulk rebuild
// ─────────────────────────────────────────────────────────────────────────

export async function rebuildIndex(
  addresses: ContractAddresses
): Promise<IndexStats> {
  store.clear();

  // 1. Announcements — enumerate via the totalAnnouncements counter.
  let annTotal = 0n;
  try {
    annTotal = (await publicClient.readContract({
      address: addresses.AnnouncementLog,
      abi: ANNOUNCEMENT_LOG_ABI,
      functionName: "totalAnnouncements",
    })) as bigint;
  } catch (err) {
    logger.warn(
      `indexer: AnnouncementLog read failed: ${(err as Error).message}`
    );
  }
  for (let id = 1n; id <= annTotal; id++) {
    await indexAnnouncement(addresses.AnnouncementLog, id);
  }

  // 2. Documents — discover via DocumentRegistered events.
  try {
    const events = await publicClient.getContractEvents({
      address: addresses.DocumentRegistry,
      abi: DOCUMENT_REGISTRY_ABI,
      eventName: "DocumentRegistered",
      fromBlock: 0n,
      toBlock: "latest",
    });
    for (const e of events) {
      const hash = e.args.sha256Hash;
      if (hash) {
        await indexDocument(addresses.DocumentRegistry, hash);
      }
    }
  } catch (err) {
    logger.warn(
      `indexer: DocumentRegistry events read failed: ${(err as Error).message}`
    );
  }

  store.markIndexed();
  const s = store.stats();
  const embStatus = s.embeddingsEnabled
    ? `embedded=${s.embeddedChunks}/${s.totalChunks} via ${s.embeddingModel}`
    : "embeddings disabled (keyword retrieval only)";
  logger.info(
    `indexer: indexed ${s.totalChunks} chunks ` +
      `(announcements=${s.byType.announcement}, documents=${s.byType.document}, revoked=${s.revokedCount}; ${embStatus})`
  );
  return s;
}

// ─────────────────────────────────────────────────────────────────────────
// Convenience accessors used by the chat status route + Phase 12 retriever
// ─────────────────────────────────────────────────────────────────────────

export function getIndexStats(): IndexStats {
  return store.stats();
}

export function clearIndex(): void {
  store.clear();
}

export function listIndexed(): IndexedChunk[] {
  return store.getAll();
}
