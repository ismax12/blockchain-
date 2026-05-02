// GET /api/health — quick liveness probe used by the frontend & ops.
// Reports the configured RPC, the chainId reported by the RPC (if reachable),
// and whether the four contract addresses were resolved at boot.

import { Router } from "express";
import { config } from "../config.js";
import { pingRpc } from "../chain/client.js";
import type { ContractAddresses } from "../chain/contracts.js";

export function buildHealthRouter(addresses: ContractAddresses | null) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const rpc = await pingRpc();
      res.json({
        status: rpc.ok ? "ok" : "degraded",
        chainId: rpc.chainId ?? config.chainId,
        rpcUrl: config.rpcUrl,
        contractsLoaded: addresses !== null,
        ...(rpc.ok ? {} : { rpcError: rpc.error }),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
