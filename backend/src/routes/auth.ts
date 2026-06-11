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
import { getLinkedWallet } from "../telegram/linkStore.js";
import {
  isTelegramBotAuthorized,
  telegramSubjectFromBody,
} from "../telegram/botAuth.js";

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

  // ---------------------------------------------------------------
  // POST /api/auth/telegram-demo-session
  // ---------------------------------------------------------------
  // Demo-only bridge: mints a normal backend session for
  // TELEGRAM_DEMO_ADDRESS so the Telegram bot can call the same REST
  // endpoints the web frontend does. Gated behind TELEGRAM_DEMO_MODE
  // and a shared secret so it cannot be reached on a production-ish
  // deployment by accident.
  router.post("/telegram-demo-session", async (req, res, next) => {
    try {
      if (!config.telegram.demoMode) {
        // Pretend the route doesn't exist when demo mode is off.
        res.status(404).json({ error: "Not found" });
        return;
      }
      const provided = req.header("x-telegram-demo-secret");
      if (
        !config.telegram.demoSecret ||
        config.telegram.demoSecret === "replace-me-with-a-long-random-string" ||
        provided !== config.telegram.demoSecret
      ) {
        res.status(401).json({ error: "Invalid or missing demo secret" });
        return;
      }
      const demoAddress = config.telegram.demoAddress;
      if (!demoAddress) {
        res.status(503).json({
          error: "TELEGRAM_DEMO_ADDRESS is not configured on the backend",
        });
        return;
      }

      let role: RoleName = "UNKNOWN";
      let groupId: `0x${string}` = ZERO_BYTES32;
      if (addresses) {
        try {
          const r = await readRoleAndGroup(addresses.RoleManager, demoAddress);
          role = r.role;
          groupId = r.groupId;
        } catch (err) {
          logger.warn(
            `auth: telegram-demo-session role read failed for ${demoAddress}: ${(err as Error).message}`
          );
        }
      } else {
        logger.warn(
          "auth: telegram-demo-session called but contracts are not loaded"
        );
      }

      const session = createSession({ address: demoAddress, role, groupId });
      logger.info(
        `auth: telegram-demo-session minted for ${demoAddress} (${role})`
      );

      res.json({
        authenticated: true,
        address: demoAddress,
        role,
        groupId,
        token: session.token,
        expiresAt: new Date(session.expiresAt).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------
  // POST /api/auth/telegram-linked-session
  // ---------------------------------------------------------------
  // Internal bridge for the Telegram bot after a user has linked a
  // wallet with /link. It mints the same normal backend session token
  // as SIWE, using RoleManager as the source of truth for role/group.
  router.post("/telegram-linked-session", async (req, res, next) => {
    try {
      if (!isTelegramBotAuthorized(req)) {
        res.status(401).json({ error: "Invalid or missing Telegram bot secret" });
        return;
      }

      const telegramId = telegramSubjectFromBody(req.body);
      if (!telegramId) {
        res.status(400).json({ error: "Missing telegramId/telegramUserId" });
        return;
      }

      const linked = getLinkedWallet(telegramId);
      if (!linked) {
        res.status(404).json({
          error: "No wallet linked for this Telegram user. Send /link first.",
        });
        return;
      }

      let role: RoleName = "UNKNOWN";
      let groupId: `0x${string}` = ZERO_BYTES32;
      if (addresses) {
        try {
          const r = await readRoleAndGroup(
            addresses.RoleManager,
            linked.walletAddress
          );
          role = r.role;
          groupId = r.groupId;
        } catch (err) {
          logger.warn(
            `auth: telegram-linked-session role read failed for ${linked.walletAddress}: ${(err as Error).message}`
          );
        }
      } else {
        logger.warn(
          "auth: telegram-linked-session called but contracts are not loaded"
        );
      }

      const session = createSession({
        address: linked.walletAddress,
        role,
        groupId,
      });
      logger.info(
        `auth: telegram-linked-session minted for ${telegramId} -> ${linked.walletAddress} (${role})`
      );

      res.json({
        authenticated: true,
        telegramId,
        address: linked.walletAddress,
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
