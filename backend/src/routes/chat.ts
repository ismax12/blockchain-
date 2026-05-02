// POST /api/chat - mandatory placeholder for the brief.
// The full RAG pipeline (indexer + retriever + Ollama generator) lands in
// Phase 11 and Phase 12; this endpoint just exists with the right shape so
// the frontend can wire its chat UI now and the brief's mandatory route is
// covered today.

import type { Express } from "express";
import { requireAuth } from "../middleware/auth.js";

export function mountChatRoutes(app: Express): void {
  app.post("/api/chat", requireAuth, (req, res) => {
    const { question } = req.body ?? {};
    res.status(501).json({
      error: "Not implemented",
      message:
        "RAG pipeline not implemented yet. This endpoint is reserved for Phase 11/12.",
      receivedQuestion: typeof question === "string" ? question : undefined,
    });
  });
}
