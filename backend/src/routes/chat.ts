// Chat-related routes.
//
// POST /api/chat        - permission-aware RAG answer (Phase 12).
// GET  /api/chat/status - exposes RAG index stats so the demo can show
//                         indexing happened even when the LLM is offline.

import type { Express } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getIndexStats } from "../rag/indexer.js";
import { retrieve } from "../rag/retriever.js";
import { generate } from "../rag/generator.js";

export function mountChatRoutes(app: Express): void {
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
      const chunks = retrieve({
        question,
        role: session.role,
        groupId: session.groupId,
        topK: 5,
      });
      const { answer, citations, usedLLM } = await generate(question, chunks);

      res.json({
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
}
