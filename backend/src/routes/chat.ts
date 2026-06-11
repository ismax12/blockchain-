// Chat-related routes.
//
// POST /api/chat        - permission-aware RAG answer (Phase 12).
// GET  /api/chat/status - exposes RAG index stats so the demo can show
//                         indexing happened even when the LLM is offline.

import type { Express } from "express";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/requireRole.js";
import { getIndexStats, rebuildIndex } from "../rag/indexer.js";
import { retrieve } from "../rag/retriever.js";
import { generate } from "../rag/generator.js";
import { formatStudentAnswer } from "../rag/answerFormatter.js";
import type { ContractAddresses } from "../chain/contracts.js";
import { logger } from "../services/logger.js";

export function mountChatRoutes(
  app: Express,
  addresses: ContractAddresses | null
): void {
  app.post("/api/chat", requireAuth, async (req, res, next) => {
    try {
      const { question } = req.body ?? {};
      if (typeof question !== "string" || question.trim().length === 0) {
        res.status(400).json({ error: "Missing or empty `question`" });
        return;
      }
      const session = req.session;
      if (!session) {
        res.status(401).json({ error: "Not authenticated" });
        return;
      }
      const chunks = await retrieve({
        question,
        role: session.role,
        groupId: session.groupId,
        topK: 5,
      });
      const { answer, citations, usedLLM } = await generate(question, chunks);
      const { displayAnswer, displaySources } = formatStudentAnswer(chunks);

      res.json({
        // Student-friendly fields (used by the web app + Telegram bot by default):
        displayAnswer,
        displaySources,
        // Existing fields preserved for debug, tests, and the older
        // extractive UI mode:
        answer,
        citations,
        retrievedChunks: chunks.length,
        chunks: chunks.map((c) => ({
          id: c.id,
          sourceType: c.sourceType,
          sourceId: c.sourceId,
          uri: c.uri,
          groupId: c.groupId,
          score: c.score,
          scoreKind: c.scoreKind,
          snippet: c.snippet,
        })),
        usedLLM,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/chat/status", requireAuth, (_req, res) => {
    res.json(getIndexStats());
  });

  // Rebuild the in-memory RAG index from on-chain state. PROFESSOR / ADMIN
  // only — students should not be able to thrash the indexer.
  app.post(
    "/api/rag/rebuild",
    requireAuth,
    requireRole("PROFESSOR", "ADMIN"),
    async (req, res, next) => {
      try {
        if (!addresses) {
          res.status(503).json({ error: "Contracts not loaded" });
          return;
        }
        logger.info(
          `rag: rebuild requested by ${req.session?.role} ${req.session?.address}`
        );
        const stats = await rebuildIndex(addresses);
        res.json({ ok: true, stats });
      } catch (err) {
        next(err);
      }
    }
  );
}
