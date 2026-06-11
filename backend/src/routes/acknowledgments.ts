// POST /api/acknowledge/:id - accept a wallet signature from an authenticated
// student and return the contract-call args to send to AcknowledgmentLog.
// The actual transaction is submitted by the frontend via MetaMask.
//
// GET  /api/acknowledgments/:announcementId - PROFESSOR/ADMIN read-only view
// of who has acknowledged a given announcement (Phase 23A tracker UI).

import type { Express } from "express";

import { publicClient } from "../chain/client.js";
import { ACKNOWLEDGMENT_LOG_ABI } from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";

interface AckOnChain {
  announcementId: bigint;
  student: `0x${string}`;
  timestamp: bigint;
  signature: `0x${string}`;
}

export function mountAcknowledgmentRoutes(
  app: Express,
  addresses: ContractAddresses | null
): void {
  app.post(
    "/api/acknowledge/:id",
    requireAuth,
    requireRole("STUDENT"),
    async (req, res, next) => {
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

        const { signature } = req.body ?? {};
        if (
          typeof signature !== "string" ||
          !/^0x[0-9a-fA-F]+$/.test(signature) ||
          signature.length < 4
        ) {
          res.status(400).json({
            error: "Missing or invalid `signature` (expected 0x-prefixed hex)",
          });
          return;
        }

        res.json({
          announcementId: id.toString(),
          student: req.session!.address,
          tx: {
            to: addresses.AcknowledgmentLog,
            functionName: "acknowledge",
            // uint256 args are stringified to keep the response JSON-safe;
            // the frontend converts via BigInt() before calling the contract.
            args: [id.toString(), signature],
            abi: ACKNOWLEDGMENT_LOG_ABI.filter((f) => f.name === "acknowledge"),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------------------------------------------------------
  // GET /api/acknowledgments/:announcementId  (PROFESSOR / ADMIN)
  // Read-only tracker for the professor dashboard: returns the list
  // of {student, timestamp} pairs that have on-chain-acknowledged a
  // given announcement. Maps directly onto the contract's
  // AcknowledgmentLog.listForAnnouncement(id) view function.
  // ---------------------------------------------------------------
  app.get(
    "/api/acknowledgments/:announcementId",
    requireAuth,
    requireRole("PROFESSOR", "ADMIN"),
    async (req, res, next) => {
      try {
        if (!addresses) {
          res.status(503).json({ error: "Contracts not loaded" });
          return;
        }

        let id: bigint;
        try {
          id = BigInt(String(req.params.announcementId));
        } catch {
          res
            .status(400)
            .json({ error: "announcementId must be a positive integer" });
          return;
        }
        if (id <= 0n) {
          res
            .status(400)
            .json({ error: "announcementId must be a positive integer" });
          return;
        }

        const acks = (await publicClient.readContract({
          address: addresses.AcknowledgmentLog,
          abi: ACKNOWLEDGMENT_LOG_ABI,
          functionName: "listForAnnouncement",
          args: [id],
        })) as readonly AckOnChain[];

        // Best-effort: recover the acknowledge() tx hash per student from the
        // AcknowledgmentRecorded event log (a student can ack an announcement
        // at most once, so student -> tx is unique). Failures degrade to no
        // hash rather than breaking the tracker.
        const txByStudent = new Map<string, string>();
        try {
          const events = await publicClient.getContractEvents({
            address: addresses.AcknowledgmentLog,
            abi: ACKNOWLEDGMENT_LOG_ABI,
            eventName: "AcknowledgmentRecorded",
            args: { announcementId: id },
            fromBlock: 0n,
            toBlock: "latest",
          });
          for (const e of events) {
            const student = (e as { args?: { student?: `0x${string}` } }).args
              ?.student;
            if (student && e.transactionHash) {
              txByStudent.set(student.toLowerCase(), e.transactionHash);
            }
          }
        } catch {
          /* leave txByStudent empty → rows omit transactionHash */
        }

        res.json({
          announcementId: id.toString(),
          count: acks.length,
          acknowledgments: acks.map((a) => ({
            student: a.student,
            timestamp: Number(a.timestamp),
            transactionHash: txByStudent.get(a.student.toLowerCase()) ?? null,
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );
}
