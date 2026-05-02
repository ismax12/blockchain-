// SIWE-style auth flow:
//   1. POST /api/auth/nonce  -> server issues a fresh nonce + EIP-4361 message
//   2. user signs the message with MetaMask (personal_sign)
//   3. POST /api/auth/verify -> server checks the nonce, recovers the signer,
//                               reads role/group from RoleManager, mints a session token

import { Router } from "express";
import { getAddress, isAddress, recoverMessageAddress } from "viem";

import { config } from "../config.js";
import { logger } from "../services/logger.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { issueNonce, consumeNonce } from "../services/nonceStore.js";
import { createSession, type RoleName } from "../services/session.js";
import { readRoleAndGroup } from "../services/roles.js";
import { buildSiweMessage, extractNonce } from "../services/siweMessage.js";

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

const SIWE_DOMAIN = "decentralised-academic-assistant.local";
const SIWE_STATEMENT =
  "Sign in to the Decentralised Academic Assistant. " +
  "This signature does not start a transaction or cost gas.";

export function buildAuthRouter(addresses: ContractAddresses | null) {
  const router = Router();

  // ---------------------------------------------------------------
  // POST /api/auth/nonce
  // ---------------------------------------------------------------
  router.post("/nonce", (req, res, next) => {
    try {
      const { address } = req.body ?? {};
      if (typeof address !== "string" || !isAddress(address)) {
        return res.status(400).json({ error: "Invalid or missing address" });
      }
      const checksummed = getAddress(address);
      const nonce = issueNonce(checksummed);
      const message = buildSiweMessage({
        domain: SIWE_DOMAIN,
        address: checksummed,
        uri: `http://localhost:${config.port}`,
        chainId: config.chainId,
        nonce,
        issuedAt: new Date().toISOString(),
        statement: SIWE_STATEMENT,
      });
      res.json({ nonce, message });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------
  // POST /api/auth/verify
  // ---------------------------------------------------------------
  router.post("/verify", async (req, res, next) => {
    try {
      const { address, signature, message } = req.body ?? {};
      if (
        typeof address !== "string" ||
        !isAddress(address) ||
        typeof signature !== "string" ||
        !signature.startsWith("0x") ||
        typeof message !== "string"
      ) {
        return res
          .status(400)
          .json({ error: "Missing or invalid address/signature/message" });
      }
      const claimed = getAddress(address);

      // 1. Pull nonce out of the message and burn it (one-shot).
      const nonce = extractNonce(message);
      if (!nonce) {
        return res.status(400).json({ error: "Message missing Nonce field" });
      }
      const validNonce = consumeNonce(claimed, nonce);
      if (!validNonce) {
        return res
          .status(401)
          .json({ error: "Nonce invalid, already used, or expired" });
      }

      // 2. Recover the signer and compare to the claimed address.
      let recovered: `0x${string}`;
      try {
        recovered = await recoverMessageAddress({
          message,
          signature: signature as `0x${string}`,
        });
      } catch {
        return res.status(401).json({ error: "Invalid signature" });
      }
      if (getAddress(recovered) !== claimed) {
        return res
          .status(401)
          .json({ error: "Signature does not match address" });
      }

      // 3. Read role + group from RoleManager (single source of truth).
      let role: RoleName = "UNKNOWN";
      let groupId: `0x${string}` = ZERO_BYTES32;
      if (addresses) {
        try {
          const r = await readRoleAndGroup(addresses.RoleManager, claimed);
          role = r.role;
          groupId = r.groupId;
        } catch (err) {
          logger.warn(
            `auth: RoleManager read failed for ${claimed}: ${(err as Error).message}`
          );
        }
      } else {
        logger.warn(
          "auth: contracts not loaded; verifying signature only, role=UNKNOWN"
        );
      }

      // 4. Mint a session and return it.
      const session = createSession({ address: claimed, role, groupId });
      logger.info(`auth: ${claimed} signed in as ${role}`);

      res.json({
        authenticated: true,
        address: claimed,
        role,
        groupId,
        token: session.token,
        expiresAt: new Date(session.expiresAt).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
