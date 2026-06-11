// GET /api/config — public, non-sensitive client configuration.
// Exposes only what the frontend needs to render explorer links:
//   - chainId            : the configured chain id
//   - explorerTxBaseUrl  : base URL for tx links ("" when none configured)
// No secrets, addresses, or auth material are returned.

import { Router } from "express";
import { config } from "../config.js";

export function buildConfigRouter() {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json({
      chainId: config.chainId,
      explorerTxBaseUrl: config.explorer.txBaseUrl,
    });
  });

  return router;
}
