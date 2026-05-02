// GET /api/verify/:id - public verification endpoint for an announcement.
// Optional ?hash=0x... query param compares a candidate hash against the
// on-chain hash via AnnouncementLog.verify(id, candidateHash).

import type { Express } from "express";

import { publicClient } from "../chain/client.js";
import { ANNOUNCEMENT_LOG_ABI } from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";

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

function serialize(a: AnnouncementOnChain) {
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

export function mountVerifyRoutes(
  app: Express,
  addresses: ContractAddresses | null
): void {
  app.get("/api/verify/:id", async (req, res, next) => {
    try {
      if (!addresses) {
        res.status(503).json({ error: "Contracts not loaded" });
        return;
      }

      let id: bigint;
      try {
        id = BigInt(String(req.params.id));
      } catch {
        res.status(400).json({ error: "id must be a positive integer" });
        return;
      }
      if (id <= 0n) {
        res.status(400).json({ error: "id must be a positive integer" });
        return;
      }

      const candidateRaw = req.query.hash;
      const candidateHash =
        typeof candidateRaw === "string" &&
        /^0x[0-9a-fA-F]{64}$/.test(candidateRaw)
          ? (candidateRaw as `0x${string}`)
          : null;

      // Fetch the announcement first; UnknownAnnouncement → exists:false.
      let ann: AnnouncementOnChain | null = null;
      try {
        ann = (await publicClient.readContract({
          address: addresses.AnnouncementLog,
          abi: ANNOUNCEMENT_LOG_ABI,
          functionName: "getById",
          args: [id],
        })) as unknown as AnnouncementOnChain;
      } catch {
        res.json({
          exists: false,
          matches: null,
          announcement: null,
        });
        return;
      }

      let matches: boolean | null = null;
      if (candidateHash) {
        matches = (await publicClient.readContract({
          address: addresses.AnnouncementLog,
          abi: ANNOUNCEMENT_LOG_ABI,
          functionName: "verify",
          args: [id, candidateHash],
        })) as boolean;
      }

      res.json({
        exists: true,
        matches,
        announcement: serialize(ann),
      });
    } catch (err) {
      next(err);
    }
  });
}
