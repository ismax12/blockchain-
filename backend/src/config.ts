// Centralised, typed view of process.env. Imported once at boot;
// every other module reads from `config` instead of touching process.env.

import "dotenv/config";

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    throw new TypeError(`Invalid number for ${name}: ${raw}`);
  }
  return n;
}

function str(name: string, fallback: string): string {
  const raw = process.env[name];
  return raw && raw.length > 0 ? raw : fallback;
}

function optAddress(name: string): `0x${string}` | undefined {
  const raw = process.env[name];
  if (!raw || raw.length === 0) return undefined;
  if (!raw.startsWith("0x")) {
    throw new Error(`${name} must start with 0x (got "${raw}")`);
  }
  return raw as `0x${string}`;
}

export const config = {
  port: num("PORT", 3001),
  logLevel: str("LOG_LEVEL", "info"),

  rpcUrl: str("RPC_URL", "http://127.0.0.1:8545"),
  chainId: num("CHAIN_ID", 31337),
  networkName: str("NETWORK_NAME", "localhost"),

  // Optional block-explorer base URL for transaction links, exposed to the
  // frontend via GET /api/config. Empty by default — a local Hardhat chain
  // has no public explorer, so the UI shows the tx hash + a note instead of a
  // link. Set e.g. EXPLORER_TX_BASE_URL=https://sepolia.etherscan.io/tx/ to
  // turn tx hashes into clickable "View on explorer" links.
  explorer: {
    txBaseUrl: str("EXPLORER_TX_BASE_URL", ""),
  },

  contracts: {
    RoleManager: optAddress("ROLE_MANAGER_ADDRESS"),
    AnnouncementLog: optAddress("ANNOUNCEMENT_LOG_ADDRESS"),
    DocumentRegistry: optAddress("DOCUMENT_REGISTRY_ADDRESS"),
    AcknowledgmentLog: optAddress("ACKNOWLEDGMENT_LOG_ADDRESS"),
  },

  // Optional LLM. When `provider` is empty the chat route uses a deterministic
  // extractive fallback (no network call). The brief allows Claude / OpenAI /
  // Ollama; we wire only Ollama here because the project chose local Ollama.
  llm: {
    provider: str("LLM_PROVIDER", "").toLowerCase(),     // "" | "ollama"
    host: str("OLLAMA_HOST", "http://127.0.0.1:11434"),
    model: str("OLLAMA_MODEL", "llama3.1:8b"),
  },

  // Optional vector embeddings (Phase 18 RAG upgrade). When `provider` is
  // empty, the retriever uses keyword scoring; when set to "ollama" it
  // calls `${llm.host}/api/embeddings` with `model = embedding.model`.
  // If Ollama is unreachable at runtime, we fall back to keyword automatically.
  embedding: {
    provider: str("EMBEDDING_PROVIDER", "").toLowerCase(), // "" | "ollama"
    model: str("EMBEDDING_MODEL", "nomic-embed-text"),
  },

  // Optional Telegram demo bot.
  //
  // Phase 21:   bot existed but read RAG/chain directly (parallel codepath).
  // Phase 21B:  bot now calls the same REST endpoints the web frontend does
  //             (/api/health, /api/announcements, /api/chat). Auth is a
  //             demo-only bridge: POST /api/auth/telegram-demo-session
  //             creates a normal backend session for TELEGRAM_DEMO_ADDRESS
  //             and is gated behind TELEGRAM_DEMO_MODE + a shared secret.
  //
  // - botToken    : @BotFather token. Empty → bot exits cleanly at startup.
  // - demoAddress : wallet the demo session represents (role/group come
  //                 from RoleManager).
  // - demoMode    : if false, /api/auth/telegram-demo-session returns 404.
  // - demoSecret  : shared secret the bot sends in the
  //                 x-telegram-demo-secret header.
  // - botSecret   : shared secret for linked-wallet Telegram routes.
  // - apiBase     : where the bot reaches the backend (defaults to localhost
  //                 since both processes usually run on the same machine).
  telegram: {
    botToken: str("BOT_TOKEN", ""),
    demoAddress: optAddress("TELEGRAM_DEMO_ADDRESS"),
    demoMode: str("TELEGRAM_DEMO_MODE", "false").toLowerCase() === "true",
    demoSecret: str("TELEGRAM_DEMO_SECRET", ""),
    botSecret: str(
      "TELEGRAM_BOT_SECRET",
      str("TELEGRAM_DEMO_SECRET", "replace-me")
    ),
    apiBase: str("TELEGRAM_API_BASE", "http://127.0.0.1:3001"),
    linkBaseUrl: str(
      "TELEGRAM_LINK_BASE_URL",
      "http://localhost:3000/telegram-link"
    ),
    // Phase 21C: when true, /chat replies also include retrieved chunks +
    // cosine scores. Off by default — students see only the clean answer.
    debugRag: str("TELEGRAM_DEBUG_RAG", "false").toLowerCase() === "true",
  },
} as const;
