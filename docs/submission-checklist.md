# Submission Checklist

A brief-by-brief evidence map. For every grading criterion the prof can
ask about, this points to the file(s) that prove it.

> Source brief: <https://mehditmimi.com/courses/blockchain/modules/project>

---

## Mandatory deliverables (70 % of grade)

### 1. Four Solidity contracts — 25 %

| Required | Where | Status |
|---|---|:--:|
| `RoleManager.sol` (`assignRole`/`assignGroup` + admin checks) | [`contracts/contracts/RoleManager.sol`](../contracts/contracts/RoleManager.sol) | ✅ — implemented under OpenZeppelin convention names: `grantProfessor`, `grantStudent`, `setGroup`, `getRole`, `getGroup`, `hasGroupAccess` |
| `AnnouncementLog.sol` (`publish`, `verify`, `AnnouncementPublished` event with indexed fields) | [`contracts/contracts/AnnouncementLog.sol`](../contracts/contracts/AnnouncementLog.sol) | ✅ |
| `DocumentRegistry.sol` (`register`, `verifyDocument`, SHA-256 stored as bytes32) | [`contracts/contracts/DocumentRegistry.sol`](../contracts/contracts/DocumentRegistry.sol) | ✅ |
| `AcknowledgmentLog.sol` (`acknowledge(id, signature)`, `Acknowledged(announcementId, student, timestamp)` event) | [`contracts/contracts/AcknowledgmentLog.sol`](../contracts/contracts/AcknowledgmentLog.sol) | ✅ — note: event is named `AcknowledgmentRecorded` with the same three indexed args |
| Solidity `^0.8` | every contract | ✅ — `^0.8.24` |
| OpenZeppelin v5 `AccessControl` | `RoleManager.sol` | ✅ |

### 2. TypeScript + viem test suite — 15 %

| Required test scenario (literal from brief) | File | Status |
|---|---|:--:|
| publish as professor ✅ | [`AnnouncementLog.test.ts`](../contracts/test/AnnouncementLog.test.ts) | ✅ |
| publish as student ❌ | [`AnnouncementLog.test.ts`](../contracts/test/AnnouncementLog.test.ts) | ✅ |
| verify correct hash ✅ | [`AnnouncementLog.test.ts`](../contracts/test/AnnouncementLog.test.ts) | ✅ |
| verify tampered hash ❌ | [`AnnouncementLog.test.ts`](../contracts/test/AnnouncementLog.test.ts) | ✅ |
| acknowledge as correct group ✅ | [`AcknowledgmentLog.test.ts`](../contracts/test/AcknowledgmentLog.test.ts) | ✅ |
| acknowledge as wrong group ❌ | [`AcknowledgmentLog.test.ts`](../contracts/test/AcknowledgmentLog.test.ts) | ✅ |
| Plus per-contract edge cases + cross-contract integration test | [`contracts/test/`](../contracts/test/) | ✅ — **55 / 55 passing** |

### 3. Express backend — 20 %

| Required endpoint | Method · Path | File | Status |
|---|---|---|:--:|
| List announcements (group-filtered) | `GET /api/announcements` | [`backend/src/routes/announcements.ts`](../backend/src/routes/announcements.ts) | ✅ |
| Publish announcement | `POST /api/announcement` | same | ✅ |
| Register document | `POST /api/document` | [`backend/src/routes/documents.ts`](../backend/src/routes/documents.ts) | ✅ |
| Verify announcement on-chain | `GET /api/verify/:id` | [`backend/src/routes/verify.ts`](../backend/src/routes/verify.ts) | ✅ |
| Acknowledge announcement | `POST /api/acknowledge/:id` | [`backend/src/routes/acknowledgments.ts`](../backend/src/routes/acknowledgments.ts) | ✅ |
| RAG chat | `POST /api/chat` | [`backend/src/routes/chat.ts`](../backend/src/routes/chat.ts) | ✅ |
| viem integration | [`backend/src/chain/client.ts`](../backend/src/chain/client.ts) | ✅ |
| SIWE auth + role middleware | [`backend/src/routes/auth.ts`](../backend/src/routes/auth.ts), [`backend/src/middleware/`](../backend/src/middleware/) | ✅ |

### 4. RAG agent — 15 %

| Required step | File | Status |
|---|---|:--:|
| Indexing | [`backend/src/rag/indexer.ts`](../backend/src/rag/indexer.ts) | ✅ — pulls announcements + document events, builds chunks, attempts embeddings |
| Embeddings (Phase-19 upgrade) | [`backend/src/rag/embeddings.ts`](../backend/src/rag/embeddings.ts) | ✅ — Ollama `/api/embeddings` with nomic-embed-text prefix convention; cached health check; cosine similarity helper |
| Retrieval (with permission filter **before** scoring) | [`backend/src/rag/retriever.ts`](../backend/src/rag/retriever.ts) | ✅ — vector cosine when embeddings reachable, keyword fallback otherwise |
| Generation | [`backend/src/rag/generator.ts`](../backend/src/rag/generator.ts) | ✅ — deterministic extractive default, optional Ollama (`LLM_PROVIDER=ollama`) |
| Permission-filtered output | [`backend/src/rag/retriever.ts`](../backend/src/rag/retriever.ts) (`isVisibleTo`) | ✅ — verified in Phase 17 smoke (Student B cannot retrieve GROUP_A content) |

### 5. Web frontend — 10 %

| Required page | File | Status |
|---|---|:--:|
| Landing + MetaMask + role display | [`frontend/index.html`](../frontend/index.html) | ✅ |
| Student dashboard (chat, feed, ack) | [`frontend/student.html`](../frontend/student.html) | ✅ — sends real `acknowledge()` tx via MetaMask |
| Professor dashboard (publish, register, browse) | [`frontend/professor.html`](../frontend/professor.html) | ✅ — sends real `publish()` and `register()` txs via MetaMask |
| On-chain history + block-explorer links | [`frontend/assets/js/explorer.js`](../frontend/assets/js/explorer.js), `GET /api/config` | ✅ — tx hashes shown for publish/register/ack + in announcement & ack-tracker history; clickable "View on explorer" links when `EXPLORER_TX_BASE_URL` is configured. Hardhat Local has no public explorer, so the default shows the hash + a note. |
| Document verifier (drag-and-drop) | [`frontend/verify.html`](../frontend/verify.html) | ✅ — public, no auth |
| Pure HTML / CSS / JS, no framework | every file in [`frontend/`](../frontend/) | ✅ |

### 6. Documentation & demo — 10 %

| Required artifact | Where | Status |
|---|---|:--:|
| README with setup + diagram | [`README.md`](../README.md) | ✅ |
| Architecture document | [`docs/architecture.md`](architecture.md) | ✅ |
| Technical spec | [`TECHNICAL.md`](../TECHNICAL.md) | ✅ |
| Working demo or recorded walkthrough | [`docs/demo-script.md`](demo-script.md) (script for the recording) | ✅ — script ready; recording produced separately |
| Smoke test evidence | [`docs/smoke-test-report.md`](smoke-test-report.md) + [`backend/scripts/phase17-smoke.mjs`](../backend/scripts/phase17-smoke.mjs) | ✅ — **26 / 26 PASS** |

### 7. Code quality — 5 %

| Indicator | Status |
|---|:--:|
| TypeScript `strict: true` everywhere | ✅ |
| `npm run typecheck` clean (backend) | ✅ |
| `hardhat compile` clean | ✅ — solc 0.8.24 |
| Custom errors instead of revert strings | ✅ — every contract |
| Permissions enforced at the boundary (chain) — backend + frontend just relay | ✅ |
| `textContent` (never `innerHTML`) for user-derived data on the frontend | ✅ |
| `.gitignore` excludes `node_modules`, build outputs, `.env`, hardhat artifacts | ✅ |

---

## Optional bonus extensions (+5 each)

| Extension | Status | Where |
|---|:--:|---|
| Telegram assistant + MetaMask wallet verification | ✅ **Implemented** | [`docs/telegram-bot.md`](telegram-bot.md), [`backend/src/telegram/`](../backend/src/telegram/), [`backend/src/routes/telegramLink.ts`](../backend/src/routes/telegramLink.ts). Uses the **same backend REST API** and enforces the **same role/group permissions** as the web app. **Telegram ↔ wallet linking is implemented**: a signed `/link` message binds a Telegram user to their wallet ([`frontend/telegram-link.html`](../frontend/telegram-link.html)). |
| Voice transcription (Whisper API) | ❌ Not implemented | Plan in [`TECHNICAL.md §12.3`](../TECHNICAL.md) |
| Automatic PDF parsing | ❌ Not implemented | Plan in [`TECHNICAL.md §12.4`](../TECHNICAL.md) |
| Professor Analytics Dashboard | ✅ **Implemented** | Professor dashboard analytics are exposed through `GET /api/analytics/professor` for PROFESSOR/ADMIN users and shown in the professor UI. |
| Slither smart contract audit procedure and reproduction guide | ⚠️ **Documented / pending execution if Slither is installed** | [`docs/slither-audit.md`](slither-audit.md). Slither was not available locally, so the scan was **not executed** and no findings or clean-scan result are claimed; exact install/run/reproduction steps are documented. |

> **Honest disclosure:** the **Telegram bot (+ wallet linking)** is implemented
> and lives in this repo (`backend/src/telegram/`,
> `backend/src/routes/telegramLink.ts`, `frontend/telegram-link.html`). The
> final demo runs on **Hardhat Local only** (chain ID `31337`).
> Voice transcription and automatic PDF parsing remain **design-only**:
> the architectural sections in `TECHNICAL.md §12` describe how they would
> slot in, but no code for them lives in this repo. The Slither bonus is
> documented as an audit procedure because Slither was not installed locally.

---

## Module → Deliverable map

The brief synthesizes content from 15 modules. The mapping below is a
quick guide for the oral defense.

| Module | Where it shows up |
|---|---|
| **M2** — Cryptographic primitives | SHA-256 doc hashing in `services/hash.ts` + `verify.html`; EIP-191 signatures from `personal_sign` |
| **M5** — EVM & Solidity | All four contracts |
| **M7** — Access control | `RoleManager` + OZ `AccessControl` |
| **M9** — Events & indexing | `backend/src/rag/indexer.ts` consumes `DocumentRegistered` events |
| **M11** — Test patterns with viem | `contracts/test/*.test.ts` (55 tests) |
| **M12** — DApp development | Frontend pages + MetaMask flow |
| **M14** — Off-chain storage | URI + content-hash binding in `AnnouncementLog` and `DocumentRegistry` |

---

## Final pre-submission check

- [x] `cd contracts && npx hardhat compile` exits 0
- [x] `cd contracts && npx hardhat test` shows `55 passing`
- [x] `cd backend && npm run typecheck` exits 0
- [x] `cd backend && node scripts/phase17-smoke.mjs` shows `26 passed, 0 failed`
- [x] All four pages load without console errors after a fresh deploy
- [x] `README.md` links to each doc in `docs/`
- [x] `.env.example` is committed; no real `.env` is committed
- [x] `node_modules/`, `artifacts/`, `cache/`, `dist/` are all `.gitignore`d
