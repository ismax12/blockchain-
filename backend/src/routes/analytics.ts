// GET /api/analytics/professor — read-only analytics for the professor
// dashboard. PROFESSOR/ADMIN only; STUDENT and unauthenticated are rejected by
// the existing auth/role middleware (401 / 403). No writes, no new contract
// functions — it only reads existing view functions and event-resolved data.
//
// Honest limitation: the contracts expose no group roster / audience size, so a
// true percentage acknowledgment "rate" is not computable on-chain.
// `averageAcknowledgmentRate` is therefore the average number of
// acknowledgments per *active* (non-revoked) announcement.

import type { Express } from "express";

import { publicClient } from "../chain/client.js";
import {
  ANNOUNCEMENT_LOG_ABI,
  DOCUMENT_REGISTRY_ABI,
  ACKNOWLEDGMENT_LOG_ABI,
} from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { resolveAnnouncementPayload } from "../rag/contentResolver.js";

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

interface AckOnChain {
  announcementId: bigint;
  student: `0x${string}`;
  timestamp: bigint;
  signature: `0x${string}`;
}

export function mountAnalyticsRoutes(
  app: Express,
  addresses: ContractAddresses | null
): void {
  app.get(
    "/api/analytics/professor",
    requireAuth,
    requireRole("PROFESSOR", "ADMIN"),
    async (_req, res, next) => {
      try {
        if (!addresses) {
          res.status(503).json({ error: "Contracts not loaded" });
          return;
        }

        const total = (await publicClient.readContract({
          address: addresses.AnnouncementLog,
          abi: ANNOUNCEMENT_LOG_ABI,
          functionName: "totalAnnouncements",
        })) as bigint;

        const announcements: Array<{
          id: number;
          title: string;
          groupId: string;
          category: string;
          acknowledgments: number;
          revoked: boolean;
        }> = [];

        let revokedCount = 0;
        let activeCount = 0;
        let acksOnActive = 0;

        for (let i = 1n; i <= total; i++) {
          const a = (await publicClient.readContract({
            address: addresses.AnnouncementLog,
            abi: ANNOUNCEMENT_LOG_ABI,
            functionName: "getById",
            args: [i],
          })) as AnnouncementOnChain;

          const acks = (await publicClient.readContract({
            address: addresses.AcknowledgmentLog,
            abi: ACKNOWLEDGMENT_LOG_ABI,
            functionName: "listForAnnouncement",
            args: [i],
          })) as readonly AckOnChain[];

          // Best-effort human-readable title from the hash-verified local
          // payload; falls back to "Announcement #id".
          const payload = resolveAnnouncementPayload(a.contentHash, a.uri);
          const title =
            payload?.title && payload.title.length > 0
              ? payload.title
              : `Announcement #${a.id.toString()}`;

          if (a.revoked) {
            revokedCount++;
          } else {
            activeCount++;
            acksOnActive += acks.length;
          }

          announcements.push({
            id: Number(a.id),
            title,
            groupId: a.groupId,
            category: a.category,
            acknowledgments: acks.length,
            revoked: a.revoked,
          });
        }

        // totalDocuments — view function; fall back to 0 on any failure.
        let totalDocuments = 0;
        try {
          totalDocuments = Number(
            (await publicClient.readContract({
              address: addresses.DocumentRegistry,
              abi: DOCUMENT_REGISTRY_ABI,
              functionName: "totalDocuments",
            })) as bigint
          );
        } catch {
          /* leave 0 */
        }

        // totalAcknowledgments — prefer the on-chain counter; fall back to the
        // sum we already computed across announcements.
        let totalAcknowledgments = announcements.reduce(
          (sum, x) => sum + x.acknowledgments,
          0
        );
        try {
          totalAcknowledgments = Number(
            (await publicClient.readContract({
              address: addresses.AcknowledgmentLog,
              abi: ACKNOWLEDGMENT_LOG_ABI,
              functionName: "totalAcknowledgments",
            })) as bigint
          );
        } catch {
          /* keep summed fallback */
        }

        // Avg acknowledgments per active announcement (see file header note).
        const averageAcknowledgmentRate =
          activeCount > 0
            ? Math.round((acksOnActive / activeCount) * 100) / 100
            : 0;

        res.json({
          totalAnnouncements: Number(total),
          activeAnnouncements: activeCount,
          revokedAnnouncements: revokedCount,
          totalDocuments,
          totalAcknowledgments,
          averageAcknowledgmentRate,
          announcements,
        });
      } catch (err) {
        next(err);
      }
    }
  );
}
