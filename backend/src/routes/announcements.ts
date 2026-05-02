// GET  /api/announcements  - list announcements visible to the caller
// POST /api/announcement   - hash a payload and return tx args for publish()

import type { Express } from "express";
import { keccak256, toBytes } from "viem";

import { publicClient } from "../chain/client.js";
import { ANNOUNCEMENT_LOG_ABI } from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { keccak256OfJson } from "../services/hash.js";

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

interface AnnouncementJson {
  id: string;
  author: `0x${string}`;
  contentHash: `0x${string}`;
  uri: string;
  groupId: `0x${string}`;
  category: `0x${string}`;
  timestamp: number;
  revoked: boolean;
}

function serialize(a: AnnouncementOnChain): AnnouncementJson {
  return {
    id: a.id.toString(),
    author: a.author,
    contentHash: a.contentHash,
    uri: a.uri,
    groupId: a.groupId,
    category: a.category,
    timestamp: Number(a.timestamp),
    revoked: a.revoked,
  };
}

async function getById(addr: `0x${string}`, id: bigint): Promise<AnnouncementOnChain> {
  return (await publicClient.readContract({
    address: addr,
    abi: ANNOUNCEMENT_LOG_ABI,
    functionName: "getById",
    args: [id],
  })) as unknown as AnnouncementOnChain;
}

async function listForGroups(
  addr: `0x${string}`,
  groupIds: `0x${string}`[]
): Promise<AnnouncementJson[]> {
  const collected: AnnouncementOnChain[] = [];
  const seen = new Set<string>();
  for (const groupId of groupIds) {
    const ids = (await publicClient.readContract({
      address: addr,
      abi: ANNOUNCEMENT_LOG_ABI,
      functionName: "listByGroup",
      args: [groupId, 0n, 100n],
    })) as readonly bigint[];
    for (const id of ids) {
      const key = id.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push(await getById(addr, id));
    }
  }
  return collected
    .sort((a, b) => Number(b.timestamp - a.timestamp))
    .map(serialize);
}

async function listAll(addr: `0x${string}`): Promise<AnnouncementJson[]> {
  const total = (await publicClient.readContract({
    address: addr,
    abi: ANNOUNCEMENT_LOG_ABI,
    functionName: "totalAnnouncements",
  })) as bigint;
  const out: AnnouncementOnChain[] = [];
  for (let i = 1n; i <= total; i++) {
    out.push(await getById(addr, i));
  }
  return out.sort((a, b) => Number(b.timestamp - a.timestamp)).map(serialize);
}

export function mountAnnouncementsRoutes(
  app: Express,
  addresses: ContractAddresses | null
): void {
  // ─────────────────────────────────────────────
  // GET /api/announcements
  // ─────────────────────────────────────────────
  app.get("/api/announcements", requireAuth, async (req, res, next) => {
    try {
      if (!addresses) {
        res.status(503).json({ error: "Contracts not loaded" });
        return;
      }
      const session = req.session!;
      let announcements: AnnouncementJson[];
      if (session.role === "STUDENT") {
        announcements = await listForGroups(addresses.AnnouncementLog, [
          ZERO_BYTES32,        // broadcast feed
          session.groupId,     // student's group feed
        ]);
      } else {
        // ADMIN / PROFESSOR / UNKNOWN — see the full feed for the demo.
        announcements = await listAll(addresses.AnnouncementLog);
      }
      res.json({
        role: session.role,
        groupId: session.groupId,
        count: announcements.length,
        announcements,
      });
    } catch (err) {
      next(err);
    }
  });

  // ─────────────────────────────────────────────
  // POST /api/announcement   (singular, per the brief)
  // ─────────────────────────────────────────────
  app.post(
    "/api/announcement",
    requireAuth,
    requireRole("PROFESSOR"),
    async (req, res, next) => {
      try {
        if (!addresses) {
          res.status(503).json({ error: "Contracts not loaded" });
          return;
        }
        const { title, body, groupId, category, uri } = req.body ?? {};
        if (typeof title !== "string" || title.length === 0) {
          res.status(400).json({ error: "Missing or empty `title`" });
          return;
        }
        if (typeof body !== "string" || body.length === 0) {
          res.status(400).json({ error: "Missing or empty `body`" });
          return;
        }

        const groupIdNorm: `0x${string}` =
          typeof groupId === "string" && /^0x[0-9a-fA-F]{64}$/.test(groupId)
            ? (groupId as `0x${string}`)
            : ZERO_BYTES32;

        const categoryNorm: `0x${string}` =
          typeof category === "string" && /^0x[0-9a-fA-F]{64}$/.test(category)
            ? (category as `0x${string}`)
            : keccak256(
                toBytes(typeof category === "string" ? category : "GENERAL")
              );

        const session = req.session!;
        const payload = {
          title,
          body,
          authorAddress: session.address,
          groupId: groupIdNorm,
          category: categoryNorm,
          issuedAt: new Date().toISOString(),
        };
        const contentHash = keccak256OfJson(payload);
        const announcementUri =
          typeof uri === "string" && uri.length > 0
            ? uri
            : `local://announcement/${contentHash}`;

        res.json({
          contentHash,
          uri: announcementUri,
          groupId: groupIdNorm,
          category: categoryNorm,
          payload,
          tx: {
            to: addresses.AnnouncementLog,
            functionName: "publish",
            args: [contentHash, announcementUri, groupIdNorm, categoryNorm],
            abi: ANNOUNCEMENT_LOG_ABI.filter((f) => f.name === "publish"),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );
}
