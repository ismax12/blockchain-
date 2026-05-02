// POST /api/acknowledge/:id - accept a wallet signature from an authenticated
// student and return the contract-call args to send to AcknowledgmentLog.
// The actual transaction is submitted by the frontend via MetaMask.

import type { Express } from "express";

import { ACKNOWLEDGMENT_LOG_ABI } from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";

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
}
