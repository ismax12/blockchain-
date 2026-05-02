// Express bootstrap. Loads config -> resolves contract addresses ->
// mounts /api/health -> listens. Subsequent phases (auth, REST endpoints,
// RAG) will mount more routers here without touching this file's structure.

import express from "express";
import cors from "cors";

import { config } from "./config.js";
import { logger } from "./services/logger.js";
import { loadContractAddresses } from "./chain/contracts.js";
import { buildHealthRouter } from "./routes/health.js";
import { buildAuthRouter } from "./routes/auth.js";
import { mountAnnouncementsRoutes } from "./routes/announcements.js";
import { mountDocumentRoutes } from "./routes/documents.js";
import { mountVerifyRoutes } from "./routes/verify.js";
import { mountAcknowledgmentRoutes } from "./routes/acknowledgments.js";
import { mountChatRoutes } from "./routes/chat.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { rebuildIndex } from "./rag/indexer.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const addresses = loadContractAddresses();

app.use("/api/health", buildHealthRouter(addresses));
app.use("/api/auth", buildAuthRouter(addresses));

mountAnnouncementsRoutes(app, addresses);
mountDocumentRoutes(app, addresses);
mountVerifyRoutes(app, addresses);
mountAcknowledgmentRoutes(app, addresses);
mountChatRoutes(app);

app.use(notFound);
app.use(errorHandler);

app.listen(config.port, () => {
  logger.info(`backend listening on http://localhost:${config.port}`);
  logger.info(`-> RPC ${config.rpcUrl} (chainId ${config.chainId})`);
  if (addresses) {
    logger.info(`-> contracts: ${Object.keys(addresses).join(", ")}`);
    // Best-effort RAG index rebuild on boot. We don't await — we want the
    // server to be responsive immediately, and a cold RPC shouldn't block it.
    void rebuildIndex(addresses).catch((err) => {
      logger.warn(`indexer: initial rebuild failed: ${(err as Error).message}`);
    });
  } else {
    logger.warn("-> contracts: not loaded (will run, /api/health reports false)");
  }
});
