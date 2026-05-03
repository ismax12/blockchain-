// POST /api/document - hash a file or accept a precomputed SHA-256 hash and
// return the contract-call args the frontend needs to call register() with
// MetaMask. The actual file content is never stored on-chain.

import type { Express } from "express";

import { publicClient } from "../chain/client.js";
import { DOCUMENT_REGISTRY_ABI } from "../chain/abi.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { sha256OfBase64 } from "../services/hash.js";

interface DocumentOnChain {
  sha256Hash: `0x${string}`;
  registeredBy: `0x${string}`;
  title: string;
  uri: string;
  registeredAt: bigint;
}

export function mountDocumentRoutes(
  app: Express,
  addresses: ContractAddresses | null
): void {
  app.post(
    "/api/document",
    requireAuth,
    requireRole("PROFESSOR"),
    async (req, res, next) => {
      try {
        if (!addresses) {
          res.status(503).json({ error: "Contracts not loaded" });
          return;
        }
        const { title, uri, sha256Hash, base64 } = req.body ?? {};
        if (typeof title !== "string" || title.length === 0) {
          res.status(400).json({ error: "Missing or empty `title`" });
          return;
        }
        if (typeof uri !== "string" || uri.length === 0) {
          res.status(400).json({ error: "Missing or empty `uri`" });
          return;
        }

        // Caller may supply either an already-computed hash or the file bytes
        // as base64 — never the raw file in JSON, never private keys.
        let hash: `0x${string}`;
        if (
          typeof sha256Hash === "string" &&
          /^0x[0-9a-fA-F]{64}$/.test(sha256Hash)
        ) {
          hash = sha256Hash as `0x${string}`;
        } else if (typeof base64 === "string" && base64.length > 0) {
          hash = sha256OfBase64(base64);
        } else {
          res.status(400).json({
            error:
              "Provide either `sha256Hash` (0x… 32-byte hex) or `base64` (file bytes)",
          });
          return;
        }

        res.json({
          sha256Hash: hash,
          title,
          uri,
          tx: {
            to: addresses.DocumentRegistry,
            functionName: "register",
            args: [hash, title, uri],
            abi: DOCUMENT_REGISTRY_ABI.filter((f) => f.name === "register"),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ─────────────────────────────────────────────
  // GET /api/document/:hash  (public — used by the verify page)
  // ─────────────────────────────────────────────
  app.get("/api/document/:hash", async (req, res, next) => {
    try {
      if (!addresses) {
        res.status(503).json({ error: "Contracts not loaded" });
        return;
      }
      const raw = String(req.params.hash);
      if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
        res
          .status(400)
          .json({ error: "hash must be 0x… 32-byte hex" });
        return;
      }
      const sha256Hash = raw as `0x${string}`;

      // getByHash reverts UnknownDocument when the hash isn't registered;
      // we treat the revert as "exists: false" (a clean negative answer is
      // more useful to the frontend than a 5xx).
      let doc: DocumentOnChain;
      try {
        doc = (await publicClient.readContract({
          address: addresses.DocumentRegistry,
          abi: DOCUMENT_REGISTRY_ABI,
          functionName: "getByHash",
          args: [sha256Hash],
        })) as unknown as DocumentOnChain;
      } catch {
        res.json({ sha256Hash, exists: false });
        return;
      }

      res.json({
        sha256Hash,
        exists: true,
        title: doc.title,
        uri: doc.uri,
        registeredBy: doc.registeredBy,
        registeredAt: Number(doc.registeredAt),
      });
    } catch (err) {
      next(err);
    }
  });
}
