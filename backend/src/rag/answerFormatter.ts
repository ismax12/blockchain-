// Student-friendly answer formatter.
//
// The web frontend and the Telegram bot now display `displayAnswer` +
// `displaySources` from POST /api/chat instead of the raw extractive
// dump. The original `answer` / `citations` / `chunks` fields are still
// returned for debug + smoke tests.
//
// Rule of thumb (intentionally conservative — better to say "I don't
// know" than to show metadata as if it were a real answer):
//
//   1. If a retrieved chunk has a "Body:" line (i.e. the indexer
//      successfully resolved its off-chain payload via the local
//      contentResolver), use that body as the answer and cite the
//      single source.
//   2. Otherwise, return the standard NO_CONTEXT sentence with no
//      sources. Document-only matches and metadata-only chunks do NOT
//      surface as answers — they would feel like hallucinations to a
//      student asking a real question.
//
// This keeps answers honest and removes the wall of hex / hashes that
// students don't care about.

import type { RetrievedChunk } from "./retriever.js";

export const NO_CONTEXT_DISPLAY =
  "I do not have enough verified information to answer that.";

export interface DisplayAnswer {
  displayAnswer: string;
  displaySources: string[];
}

const BODY_LINE = /^Body:\s*(.+)$/m;

function extractBody(chunk: RetrievedChunk): string | null {
  const m = BODY_LINE.exec(chunk.text || "");
  if (!m) return null;
  const body = m[1].trim();
  return body.length > 0 ? body : null;
}

function citationFor(chunk: RetrievedChunk): string {
  return `[${chunk.sourceType}:${chunk.sourceId}]`;
}

export function formatStudentAnswer(chunks: RetrievedChunk[]): DisplayAnswer {
  if (!chunks || chunks.length === 0) {
    return { displayAnswer: NO_CONTEXT_DISPLAY, displaySources: [] };
  }
  // Chunks arrive pre-sorted by score; pick the highest-ranked announcement
  // chunk that has real body content.
  for (const chunk of chunks.filter((c) => c.sourceType === "announcement")) {
    const body = extractBody(chunk);
    if (body) {
      return {
        displayAnswer: body,
        displaySources: [citationFor(chunk)],
      };
    }
  }
  return { displayAnswer: NO_CONTEXT_DISPLAY, displaySources: [] };
}
