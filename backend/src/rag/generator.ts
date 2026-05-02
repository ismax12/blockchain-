// Two-mode answer generator:
//
//   1. Extractive (default, deterministic, no network) — concatenates the
//      retrieved chunk snippets with [type:id] citations. Safe for offline
//      demos, can never hallucinate, and is what the brief calls out as
//      acceptable when no LLM key is configured.
//
//   2. Ollama (optional) — when LLM_PROVIDER=ollama is set in .env, sends
//      the question + retrieved context to a local Ollama daemon and uses
//      its reply as the answer. If the call fails we fall back to (1)
//      so the chat endpoint never breaks.

import { config } from "../config.js";
import { logger } from "../services/logger.js";
import type { RetrievedChunk } from "./retriever.js";

export interface Generated {
  answer: string;
  citations: string[];
  usedLLM: boolean;
}

const NO_CONTEXT =
  "I do not have enough verified information to answer that.";

const SYSTEM_PROMPT =
  "You are an academic assistant. Answer the user's question using ONLY " +
  "the verified records provided below. Cite every fact with the format " +
  "[type:id]. If the records are insufficient, reply: " +
  '"I do not have enough verified information to answer that." ' +
  "Never invent dates, names, numbers, or sources.";

function citationFor(c: RetrievedChunk): string {
  return `[${c.sourceType}:${c.sourceId}]`;
}

// ─────────────────────────────────────────────────────────────────────────
// Extractive (default) generator — no LLM call, fully deterministic.
// ─────────────────────────────────────────────────────────────────────────
function extractiveAnswer(chunks: RetrievedChunk[]): string {
  const lines: string[] = [
    "Based on the verified on-chain records I have access to:",
  ];
  for (const c of chunks) {
    lines.push("");
    lines.push(`${citationFor(c)}`);
    lines.push(c.snippet);
  }
  lines.push("");
  lines.push(
    "(These answers are derived only from indexed announcements and " +
      "documents on-chain — no external sources are used.)"
  );
  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────
// Ollama-backed generator (only used when LLM_PROVIDER=ollama).
// ─────────────────────────────────────────────────────────────────────────
async function ollamaAnswer(
  question: string,
  chunks: RetrievedChunk[]
): Promise<string | null> {
  const context = chunks
    .map((c) => `${citationFor(c)}\n${c.text}`)
    .join("\n\n---\n\n");

  const prompt =
    `${SYSTEM_PROMPT}\n\n` +
    `Verified records:\n${context}\n\n` +
    `Question: ${question}\n\nAnswer:`;

  const resp = await fetch(`${config.llm.host}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.llm.model,
      prompt,
      stream: false,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!resp.ok) {
    throw new Error(`Ollama returned HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { response?: string };
  const out = (data.response ?? "").trim();
  return out.length > 0 ? out : null;
}

// ─────────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────────
export async function generate(
  question: string,
  chunks: RetrievedChunk[]
): Promise<Generated> {
  if (chunks.length === 0) {
    return { answer: NO_CONTEXT, citations: [], usedLLM: false };
  }

  const citations = chunks.map(citationFor);

  if (config.llm.provider === "ollama") {
    try {
      const out = await ollamaAnswer(question, chunks);
      if (out) {
        return { answer: out, citations, usedLLM: true };
      }
    } catch (err) {
      logger.warn(
        `generator: Ollama unavailable (${(err as Error).message}); ` +
          `using extractive fallback`
      );
    }
  }

  return {
    answer: extractiveAnswer(chunks),
    citations,
    usedLLM: false,
  };
}
