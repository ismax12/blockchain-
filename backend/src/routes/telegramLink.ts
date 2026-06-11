import { Router } from "express";
import { getAddress, isAddress, recoverMessageAddress } from "viem";

import type { ContractAddresses } from "../chain/contracts.js";
import { config } from "../config.js";
import { logger } from "../services/logger.js";
import { readRoleAndGroup } from "../services/roles.js";
import type { RoleName } from "../services/session.js";
import {
  buildTelegramLinkMessage,
  consumeLinkCode,
  createLinkCode,
  saveLinkedWallet,
  unlinkWallet,
} from "../telegram/linkStore.js";
import {
  isTelegramBotAuthorized,
  telegramSubjectFromBody,
} from "../telegram/botAuth.js";

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

async function roleFor(
  addresses: ContractAddresses | null,
  address: `0x${string}`
): Promise<{ role: RoleName; groupId: `0x${string}` }> {
  if (!addresses) return { role: "UNKNOWN", groupId: ZERO_BYTES32 };
  try {
    return await readRoleAndGroup(addresses.RoleManager, address);
  } catch (err) {
    logger.warn(
      `telegram-link: RoleManager read failed for ${address}: ${(err as Error).message}`
    );
    return { role: "UNKNOWN", groupId: ZERO_BYTES32 };
  }
}

function linkUrlFor(code: string): string {
  const base = config.telegram.linkBaseUrl;
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}code=${encodeURIComponent(code)}`;
}

export function buildTelegramLinkRouter(addresses: ContractAddresses | null) {
  const router = Router();

  router.post("/prepare", (req, res) => {
    if (!isTelegramBotAuthorized(req)) {
      res.status(401).json({ error: "Invalid or missing Telegram bot secret" });
      return;
    }
    const telegramId = telegramSubjectFromBody(req.body);
    if (!telegramId) {
      res.status(400).json({ error: "Missing telegramId/telegramUserId" });
      return;
    }

    const link = createLinkCode(telegramId);
    res.json({
      code: link.code,
      telegramId: link.telegramId,
      linkUrl: linkUrlFor(link.code),
      expiresAt: new Date(link.expiresAt).toISOString(),
    });
  });

  router.post("/verify", async (req, res, next) => {
    try {
      const { code, address, message, signature } = req.body ?? {};
      if (
        typeof code !== "string" ||
        typeof address !== "string" ||
        !isAddress(address) ||
        typeof message !== "string" ||
        typeof signature !== "string" ||
        !signature.startsWith("0x")
      ) {
        res.status(400).json({
          error: "Missing or invalid code/address/message/signature",
        });
        return;
      }

      const claimed = getAddress(address);
      const validMessages = new Set([
        buildTelegramLinkMessage(claimed, code),
        buildTelegramLinkMessage(address, code),
      ]);
      if (!validMessages.has(message)) {
        res.status(400).json({ error: "Link message does not match code" });
        return;
      }

      let recovered: `0x${string}`;
      try {
        recovered = await recoverMessageAddress({
          message,
          signature: signature as `0x${string}`,
        });
      } catch {
        res.status(401).json({ error: "Invalid signature" });
        return;
      }
      if (getAddress(recovered) !== claimed) {
        res.status(401).json({ error: "Signature does not match address" });
        return;
      }

      const linkCode = consumeLinkCode(code);
      if (!linkCode) {
        res.status(410).json({ error: "Link code expired or already used" });
        return;
      }

      const linked = saveLinkedWallet(linkCode.telegramId, claimed);
      const { role, groupId } = await roleFor(addresses, linked.walletAddress);
      logger.info(
        `telegram-link: ${linked.telegramId} linked to ${linked.walletAddress} (${role})`
      );

      res.json({
        linked: true,
        telegramId: linked.telegramId,
        address: linked.walletAddress,
        role,
        groupId,
        linkedAt: new Date(linked.linkedAt).toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/unlink", (req, res) => {
    if (!isTelegramBotAuthorized(req)) {
      res.status(401).json({ error: "Invalid or missing Telegram bot secret" });
      return;
    }
    const telegramId = telegramSubjectFromBody(req.body);
    if (!telegramId) {
      res.status(400).json({ error: "Missing telegramId/telegramUserId" });
      return;
    }
    const removed = unlinkWallet(telegramId);
    res.json({ ok: true, telegramId, removed });
  });

  return router;
}
