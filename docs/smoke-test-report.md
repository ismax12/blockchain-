# Smoke Test Report — Phase 17

**Result:** ✅ **PASS**
**Date of run:** 2026-05-04
**Reproduce in under one minute:**

```bash
# Terminal 1
cd contracts && npx hardhat node

# Terminal 2
cd contracts
npm run deploy:local
npm run seed:local

# Terminal 3
cd backend && npm run dev

# Terminal 4
cd backend && node scripts/phase17-smoke.mjs
```

---

## Headline numbers

| Stage | Result |
|---|:--:|
| Contract test suite (`npx hardhat test`) | **55 / 55** passing |
| Backend typecheck (`tsc --noEmit`) | **clean** (0 errors) |
| Deploy + seed against fresh chain | **PASS** |
| Backend boot + RAG indexer auto-rebuild | **PASS** (3 chunks: 2 announcements + 1 document) |
| End-to-end REST + auth + RAG smoke | **26 / 26** assertions passed |
| Critical bugs found | **None** |

The full smoke driver is checked in at
[`backend/scripts/phase17-smoke.mjs`](../backend/scripts/phase17-smoke.mjs)
and exits with code 0 on PASS, code 1 on any failure.

---

## What was tested live (headlessly)

### 1. Health & boot
- ✅ `GET /api/health` reports `status:"ok"`, `chainId:31337`, `contractsLoaded:true`.

### 2. SIWE authentication for four roles
- ✅ Admin (Hardhat #0) signs in, role resolves to `ADMIN`.
- ✅ Professor (Hardhat #1) signs in, role resolves to `PROFESSOR`.
- ✅ Student A (Hardhat #2) signs in, role = `STUDENT`, **groupId == `keccak256("GROUP_A")`** (verified byte-for-byte).
- ✅ Student B (Hardhat #3) signs in, role = `STUDENT`, **groupId == `keccak256("GROUP_B")`**.
- ✅ `GET /api/chat/status` reports the indexer's 3 chunks.

### 3. Announcement visibility (`GET /api/announcements`)
- ✅ Professor sees both seeded announcements (count = 2).
- ✅ Student A sees broadcast (#2) + GROUP_A (#1) → count = 2.
- ✅ Student B sees **only the broadcast** (#2) → count = 1. The GROUP_A announcement is correctly filtered out.
- ✅ Unauthenticated request → `401`.

### 4. Announcement publishing (`POST /api/announcement`)
- ✅ Professor publishes → backend returns a valid `tx` object with `functionName:"publish"` and 4 ABI-correct args, plus the `keccak256` content hash of the canonical JSON.
- ✅ Student A attempts the same call → `403 Forbidden` *(Required: ["PROFESSOR"], actual: "STUDENT")*.

### 5. Document registration (`POST /api/document`)
- ✅ Professor sends base-64-encoded bytes → backend computes SHA-256, returns the hash and a `register()` `tx` object.

### 6. Announcement verification (`GET /api/verify/:id`)
- ✅ Correct content hash matches → `exists:true, matches:true`.
- ✅ Tampered hash → `exists:true, matches:false`.
- ✅ Unknown id (999) → `exists:false`.

### 7. Document verification (`GET /api/document/:hash`)
- ✅ Seeded document hash → returns full struct (title, uri, registeredBy, registeredAt).
- ✅ Unknown hash → `200 { exists:false }` (clean negative answer, not 5xx).
- ✅ Malformed hash (`notavalidhash`) → `400 { error:"hash must be 0x… 32-byte hex" }`.

### 8. RAG with permission filter (`POST /api/chat`)
- ✅ Student A asks *"Has the lab been cancelled this week?"* → retrieved chunks include `announcement:1` (GROUP_A) — chunk is visible to this student.
- ✅ Student B asks the **same question** → `announcement:1` is **NOT** in the retrieved chunks. Permission filter ran **before** retrieval, so cross-group leakage is impossible even if the LLM were prompt-injected.
- ✅ Empty question → `400`.
- ✅ Missing Bearer token → `401`.

### 9. Acknowledgment (`POST /api/acknowledge/:id`) **including a real on-chain transaction**
- ✅ Student B (wrong group) requests an ack for GROUP_A's #1 → backend dutifully returns the `tx` data (the *chain* enforces the `WrongGroup` rule at submission time).
- ✅ **Student A acknowledges #1 — the smoke driver actually broadcasts the transaction** with `viem.walletClient.sendTransaction(...)`, waits for the receipt, gets `status:"success"`, and re-reads `AcknowledgmentLog.hasAcknowledged(1, studentA)` from chain → returns `true`. End-to-end frontend-equivalent flow proven.
- ✅ Duplicate ack request returns the `tx` data again (the chain would revert `AlreadyAcknowledged`); backend itself does not de-duplicate, matching the design (single source of truth = the chain).

---

## RAG embeddings upgrade (Phase 19) — additional smoke

Phase 19 added optional vector retrieval over Ollama embeddings without
changing the on-chain or REST contract. Re-running the full Phase 17
suite after the upgrade still shows **26 / 26 PASS**, and a dedicated
[`backend/scripts/rag-upgrade-test.mjs`](../backend/scripts/rag-upgrade-test.mjs)
covers the three operating modes:

| Mode | Boot log | `/api/chat/status` | Retriever path |
|---|---|---|---|
| `EMBEDDING_PROVIDER=` *(unset, default)* | `embeddings disabled (keyword retrieval only)` | `embeddingsEnabled:false`, `embeddedChunks:0` | keyword (Phase 12 behavior) |
| `EMBEDDING_PROVIDER=ollama` + Ollama **down** | one warning at boot, no per-call spam | `embeddingsEnabled:true`, `embeddingsHealthy:false`, `embeddedChunks:0` | keyword fallback, retriever stays responsive |
| `EMBEDDING_PROVIDER=ollama` + Ollama **up** with `nomic-embed-text` pulled | `embedded=N/N via nomic-embed-text` | `embeddingsEnabled:true`, `embeddingsHealthy:true`, `embeddedChunks:N` | cosine similarity over chunk embeddings |

Permission filter remains identical in all three modes — `studentB`
never sees the GROUP_A announcement, regardless of retrieval scheme.
This was verified live in the configured-but-unreachable case during
the upgrade smoke.

> **Note** — the third row was *not* exercised in this report because
> Ollama is not installed on the smoke-test machine. To verify locally:
> `ollama pull nomic-embed-text && ollama serve`, then
> `EMBEDDING_PROVIDER=ollama npm run dev` inside `backend/`.

---

## What was NOT tested headlessly

These belong to a manual browser walk-through (the recorded demo) and were
exercised in earlier phases / by hand:

- The **HTML/CSS pages** themselves — visual layout, drag-and-drop on the
  verify page, MetaMask popup choreography on the student/professor pages,
  responsive behavior. The underlying APIs are confirmed green; any
  remaining issue would be cosmetic.
- The **Ollama path** in the generator and the **embedder reachable**
  branch of the retriever. The smoke covered the deterministic extractive
  generator (`LLM_PROVIDER=` empty) and the keyword fallback path of the
  retriever (with `EMBEDDING_PROVIDER` both empty and set-but-unreachable).
  Both Ollama paths are `try/catch`-isolated and fall back gracefully on
  any failure, so toggling them on/off cannot break the demo.
- **Telegram bot + wallet linking** is an **implemented** bonus extension (it uses the same backend API and role/group permissions). It runs on its own path and was **not part of this Hardhat-local smoke**, which targets the demo execution network. See [docs/telegram-bot.md](telegram-bot.md).
- **Voice transcription / automatic PDF parsing / analytics dashboard / Slither audit** — the remaining +5-bonus extensions documented in [TECHNICAL.md §12](../TECHNICAL.md). They are **not implemented** and were not part of the smoke.

---

## Critical bugs found

**None.** No source files (Solidity, TypeScript, HTML, CSS) were modified
during the smoke run. The smoke driver exits with code 0.

A non-blocking deprecation warning is printed by Hardhat 3.4.3:

> *`hre.network.connect()` is deprecated and will be removed in a future version. Use `hre.network.create()` or `hre.network.getOrCreate()` instead.*

The deprecated API still works in the current Hardhat 3 release line; no
code change required for submission.

---

## Sign-off

The full stack — 4 contracts, the backend (auth, REST, RAG indexer +
retriever + generator), and a real on-chain transaction — is **green
end-to-end** on a clean Windows / Node 22 environment. The system is
ready for the recorded demo described in
[`demo-script.md`](demo-script.md).
