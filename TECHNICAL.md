# Decentralised Academic Assistant — Technical Documentation

Detailed technical specification, architecture, contracts, APIs, and operational notes. For the high-level vision, see [README.md](README.md).

---

## 0. Deliverables & Grading (matches the brief verbatim)

The brief defines six MVP deliverables (70% of the grade) and a strict grading rubric. This document is structured so each section maps 1:1 to a deliverable.

| # | Deliverable                  | Brief requirement                                                                 | Spec section |
|---|------------------------------|-----------------------------------------------------------------------------------|--------------|
| 1 | 4 Solidity contracts         | Deployed/tested, OpenZeppelin v5 `AccessControl`, documented                      | §2           |
| 2 | TypeScript test suite        | viem, 6 named scenarios + edge cases                                              | §3           |
| 3 | Express backend              | Announcements, documents, chat, verification endpoints; viem + LLM integration    | §4           |
| 4 | RAG agent                    | Indexing, retrieval, generation; permission-filtered responses                    | §5           |
| 5 | Web frontend                 | Chat UI + professor dashboard; MetaMask; on-chain signing; document verification  | §6           |
| 6 | Documentation & demo         | README + setup + diagram + **working demo OR recorded walkthrough**               | this file + [README.md](README.md) + `docs/demo.mp4` |

**Grading rubric (brief-verbatim):**

| Criterion             | Weight |
|-----------------------|--------|
| Smart Contracts       | 25%    |
| Contract Tests        | 15%    |
| Node.js Backend       | 20%    |
| AI Agent / RAG        | 15%    |
| Frontend DApp         | 10%    |
| Documentation & Demo  | 10%    |
| Code Quality          | 5%     |

Bonus extensions (+5 each, capped per brief): see §12.

---

## 1. System Overview

A three-layer system:

```
┌────────────────────────────────────────────────────────────────┐
│                  Frontend (HTML / CSS / JS)                    │
│   Student chat   |   Professor dashboard   |   Verifier UI     │
│           MetaMask  ←  wallet auth & tx signing                │
└──────────────┬───────────────────────────────┬─────────────────┘
               │ REST (JSON)                   │ EIP-1193
               ▼                               ▼
┌────────────────────────────────────────┐  ┌────────────────────┐
│         Node.js / Express API          │  │   EVM-compatible   │
│   ┌──────────────┐  ┌──────────────┐   │  │     network        │
│   │ Chain client │  │  RAG / LLM   │   │  │   (Hardhat Local)  │
│   │   (viem)     │  │   pipeline   │   │  │                    │
│   └──────┬───────┘  └──────┬───────┘   │  │   ┌────────────┐   │
│          │                 │           │  │   │ 4 Solidity │   │
│          └────────┬────────┘           │◀─┼──▶│ contracts  │   │
│                   │                    │  │   └────────────┘   │
│         ┌─────────▼─────────┐          │  └────────────────────┘
│         │  Vector store     │          │
│         │  (in-memory/ext.) │          │
│         └───────────────────┘          │
└────────────────────────────────────────┘
```

---

## 2. Smart Contract Layer

**Solidity:** `^0.8.24`
**Framework:** Hardhat v3
**Standards:** OpenZeppelin v5 (`AccessControl`)

### 2.1 Contracts

#### `RoleManager.sol`
Centralised role and group registry. All other contracts read from it.

- Roles (bytes32 constants, OpenZeppelin `_ROLE` naming convention): `ADMIN_ROLE`, `PROFESSOR_ROLE`, `STUDENT_ROLE` — each is `keccak256("<NAME>")`
- State:
  - `mapping(address => bytes32) private _groupOf;` — group ID per student (0x0 = unassigned)
- Functions:
  - `grantProfessor(address account)` — `ADMIN_ROLE` only
  - `grantStudent(address student, bytes32 groupId)` — `ADMIN_ROLE` **or** `PROFESSOR_ROLE` (atomic role grant + group assignment)
  - `setGroup(address student, bytes32 groupId)` — `ADMIN_ROLE` only (updates an already-enrolled student's group)
  - `revokeAccountRole(address account, bytes32 role)` — `ADMIN_ROLE` only (de-enrollment / correction)
  - `getRole(address account) view → bytes32` — returns the highest-privilege role; `bytes32(0)` if none
  - `getGroup(address student) view → bytes32`
  - `hasGroupAccess(address account, bytes32 groupId) view → bool` — used by `AcknowledgmentLog` to enforce per-group access; `groupId == 0x0` = broadcast
- Events: `RoleAssigned(address indexed account, bytes32 indexed role)`, `RoleUnassigned(address indexed account, bytes32 indexed role)`, `GroupAssigned(address indexed student, bytes32 indexed groupId)`
- Errors: `ZeroAddress()`, `NotAdminOrProfessor(address caller)`

#### `AnnouncementLog.sol`
Append-only feed of announcements.

- Struct:
  ```solidity
  struct Announcement {
      uint256 id;
      address author;
      bytes32 contentHash;   // keccak256 of the off-chain JSON payload
      string  uri;           // IPFS / HTTPS pointer to full content
      bytes32 groupId;       // 0x0 = broadcast to all
      uint64  timestamp;
      bool    revoked;       // soft-revoke; original hash preserved
  }
  ```
- Functions:
  - `publish(bytes32 contentHash, string uri, bytes32 groupId)` → returns `id`. Restricted to `PROFESSOR_ROLE`.
  - `revoke(uint256 id, string reason)` — author or admin only. Emits event; does not delete.
  - `verify(uint256 id, bytes32 candidateHash) view → bool`
  - `getById(uint256 id) view → Announcement`
  - `listByGroup(bytes32 groupId, uint256 offset, uint256 limit) view`
- Events: `AnnouncementPublished`, `AnnouncementRevoked`

#### `DocumentRegistry.sol`
Hash registry for arbitrary academic files (PDF, DOCX, etc.).

- Struct:
  ```solidity
  struct Document {
      bytes32 sha256Hash;
      address registeredBy;
      string  title;
      string  uri;
      uint64  registeredAt;
  }
  ```
- Functions (names match the brief literally):
  - `register(bytes32 sha256Hash, string title, string uri)` — `PROFESSOR_ROLE` only
  - `verifyDocument(bytes32 sha256Hash) view → (bool exists, address registeredBy, uint64 registeredAt)` — public
  - `getByHash(bytes32) view → Document`
- Events: `DocumentRegistered(bytes32 sha256Hash, address registeredBy, uint64 timestamp)`

#### `AcknowledgmentLog.sol`
Records student signatures over announcement IDs.

- Struct:
  ```solidity
  struct Ack {
      uint256 announcementId;
      address student;
      uint64  timestamp;
      bytes   signature;   // EIP-191 signed message of (id, student)
  }
  ```
- Functions:
  - `acknowledge(uint256 announcementId, bytes signature)` — `STUDENT` role, must belong to announcement's group; rejects duplicates
  - `hasAcknowledged(uint256 id, address student) view → bool`
  - `listForAnnouncement(uint256 id) view → Ack[]`
  - `listForStudent(address) view → uint256[]`
- Events: `Acknowledged(uint256 announcementId, address student, uint64 timestamp)` — exact signature from the brief

### 2.2 Access-control rules

| Action                            | Required role                       |
|-----------------------------------|-------------------------------------|
| Grant `PROFESSOR_ROLE`            | `ADMIN_ROLE`                        |
| Grant `STUDENT_ROLE` (+ group)    | `ADMIN_ROLE` **or** `PROFESSOR_ROLE`|
| Update student group              | `ADMIN_ROLE`                        |
| Revoke any role                   | `ADMIN_ROLE`                        |
| Publish announcement              | `PROFESSOR_ROLE`                    |
| Register document                 | `PROFESSOR_ROLE`                    |
| Acknowledge announcement          | `STUDENT_ROLE` (in group)           |
| Revoke own announcement           | author `PROFESSOR_ROLE`             |
| Force-revoke                      | `ADMIN_ROLE`                        |

### 2.3 Gas / size considerations

- Store only hashes + URIs on-chain. Never store full announcement bodies or files.
- Use `bytes32` for group IDs (not `string`).
- Pagination on every `list*` view.
- `revoke` is a flag, not a delete — preserves immutability invariant.

---

## 3. Contract Tests

**Tooling:** TypeScript + viem (Hardhat v3 runner, `node:test` or vitest). Per the brief, viem is mandatory and follows Module 11 patterns.

**The six required scenarios from the brief (literal names):**

| # | Scenario                              | Expected |
|---|---------------------------------------|----------|
| 1 | publish as professor                  | ✅       |
| 2 | publish as student                    | ❌       |
| 3 | verify correct hash                   | ✅       |
| 4 | verify tampered hash                  | ❌       |
| 5 | acknowledge as correct group          | ✅       |
| 6 | acknowledge as wrong group            | ❌       |

**Additional coverage (beyond the brief minimum):**

- Double acknowledgment rejected.
- Revoke by non-author rejected (except `ADMIN`).
- Empty / oversized inputs.
- Every state change emits the documented event with correct args.
- Pagination `offset`/`limit` boundaries on `list*` views.

Folder layout:

```
contracts/
test/
  RoleManager.test.ts
  AnnouncementLog.test.ts
  DocumentRegistry.test.ts
  AcknowledgmentLog.test.ts
  integration.test.ts
```

---

## 4. Backend (Node.js / Express)

### 4.1 Layout

```
backend/
  src/
    index.ts                 // express bootstrap
    config.ts                // env, contract addresses, RPC URL
    chain/
      client.ts              // viem publicClient + walletClient
      contracts.ts           // typed contract bindings
    routes/
      announcements.ts
      documents.ts
      chat.ts
      verify.ts
      auth.ts
    rag/
      indexer.ts             // pulls events, embeds, stores
      retriever.ts           // semantic + permission-filtered search
      generator.ts           // LLM call w/ retrieved context
    middleware/
      siwe.ts                // Sign-In-With-Ethereum session
      requireRole.ts
    services/
      ipfs.ts                // optional pinning
      hash.ts                // sha256 / keccak256 helpers
```

### 4.2 REST API

Authentication: **SIWE** (EIP-4361). Client signs a nonce; server returns a JWT-like session cookie. Every protected route checks the cookie + on-chain role via `RoleManager`.

**The six endpoints from the brief (mandatory paths and methods):**

| Method | Path                       | Actor      | Purpose                                          |
|--------|----------------------------|------------|--------------------------------------------------|
| POST   | `/api/announcement`        | Professor  | Publish announcement → hash recorded on-chain    |
| POST   | `/api/document`            | Professor  | Upload document → SHA-256 registered on-chain    |
| POST   | `/api/chat`                | Student    | RAG query → LLM response (group-filtered)        |
| GET    | `/api/announcements`       | All        | List announcements (group-filtered)              |
| POST   | `/api/acknowledge/:id`     | Student    | Sign acknowledgment on-chain                     |
| GET    | `/api/verify/:id`          | All        | Verify blockchain integrity of announcement `id` |

**Supporting endpoints (added for the SIWE flow and ops):**

| Method | Path                       | Actor      | Purpose                                          |
|--------|----------------------------|------------|--------------------------------------------------|
| POST   | `/api/auth/nonce`          | public     | Returns SIWE nonce                               |
| POST   | `/api/auth/verify`         | public     | Verifies SIWE signature, sets session cookie     |
| POST   | `/api/document/verify`     | All        | multipart/form upload → SHA-256 → on-chain check |
| GET    | `/api/health`              | public     | RPC + LLM probe                                  |
| GET    | `/api/config`              | public     | Non-secret client config: `chainId` + `explorerTxBaseUrl` |

**On-chain history & explorer links.** The announcement list and the
acknowledgment-tracker responses are enriched (best-effort) with the
`transactionHash` of the originating `publish()` / `acknowledge()` call, read
from `AnnouncementPublished` / `AcknowledgmentRecorded` event logs; if a hash
can't be recovered the UI shows "Transaction hash unavailable" rather than
breaking. The frontend turns hashes into clickable **"View on explorer"** links
only when `EXPLORER_TX_BASE_URL` is configured (exposed via `GET /api/config`);
on a local Hardhat chain — which has no public explorer — it shows the hash plus
a short note instead. No secrets are exposed by `/api/config`.

### 4.3 Chain interaction

- Library: `viem` (`createPublicClient`, `createWalletClient`, `getContract`).
- ABI generation: from Hardhat artifacts via `wagmi/cli` or hand-typed.
- Read paths use `publicClient` only.
- Write paths: prefer **client-side signing** (return calldata to the frontend) so the user pays gas with their MetaMask. Backend only relays in tests.

### 4.4 Event indexer

- On boot, replays from a configurable `START_BLOCK`.
- Uses `watchContractEvent` to follow the head.
- Persists last-processed block to a small SQLite or JSON file.
- Indexed events feed the RAG vector store and a hot cache for the announcements feed.

---

## 5. AI Agent / RAG Pipeline

### 5.1 Indexing

For each `AnnouncementPublished` event:

1. Fetch off-chain payload from `uri`.
2. Verify `keccak256(payload) == contentHash`. Reject otherwise.
3. Chunk text (≈500 tokens, 50 overlap).
4. Embed (`text-embedding-3-small` or local `nomic-embed-text` via Ollama).
5. Store vector + metadata: `{ announcementId, groupId, author, timestamp, chunkIdx }`.

Documents are indexed similarly (PDF → text via `pdf-parse`).

### 5.2 Retrieval

```ts
retrieve(question, callerAddress) → Chunk[]
```

1. Resolve caller's `groupId` and role from `RoleManager`.
2. Embed the question.
3. Vector search top-K (K=8) **with metadata filter** `groupId ∈ {0x0, callerGroup}`.
4. Re-rank by recency for time-sensitive queries (heuristic: question contains "today", "this week", "deadline", "due").

### 5.3 Generation

System prompt outline:

> You are an academic assistant that answers strictly from the provided on-chain announcements and documents. Cite each fact with `[#announcementId]`. If the context is insufficient, say so. Never invent dates, names, or numbers.

Pluggable LLM backend:

- `LLM_PROVIDER=anthropic` → Claude (`claude-sonnet-4-6` recommended; use `claude-haiku-4-5-20251001` for cost).
- `LLM_PROVIDER=openai` → OpenAI Chat API.
- `LLM_PROVIDER=ollama` → local model.

Response shape:

```json
{
  "answer": "The midterm is on May 14...",
  "citations": [{ "announcementId": 42, "uri": "ipfs://..." }],
  "retrievedChunks": 5
}
```

### 5.4 Permission enforcement

Permission is enforced **at retrieval time**, not generation time. The LLM never sees chunks the caller is not allowed to read, so prompt injection cannot leak cross-group data.

---

## 6. Frontend

Pure HTML/CSS/JS. No bundler required; served as static files by Express in production.

```
frontend/
  index.html              // landing + role detection
  student.html            // chat + feed + ack
  professor.html          // publish + upload + ack tracker
  verify.html             // drop file → on-chain check
  assets/
    css/
    js/
      wallet.js           // MetaMask connect, SIWE flow
      api.js              // fetch wrappers
      chat.js             // streaming /chat consumer
      contracts.js        // viem in-browser, contract calls
```

**Student interface components (per brief):**

- Conversational chat panel → `POST /api/chat`.
- Announcement feed (group-filtered) → `GET /api/announcements`.
- **"I've read this"** button — triggers MetaMask signature → `POST /api/acknowledge/:id`.
- Drag-and-drop document verifier — browser computes SHA-256 → `POST /api/document/verify`.

**Professor dashboard components (per brief):**

- Announcement publisher with **category, group, and content** fields.
- Document uploader (on-chain hash registration via `POST /api/document`).
- Acknowledgment tracker — table of *who read what, when*.
- **On-chain history** — links to the configured block explorer for each tx.

**Key flows:**

- **Connect**: `eth_requestAccounts` → SIWE sign → cookie set → role badge shown (role/group fetched from `RoleManager.getRole` / `getGroup`).
- **Publish (professor)**: form (category + group + content) → `POST /api/announcement` returns `{contentHash, uri}` → client calls `AnnouncementLog.publish()` via MetaMask.
- **Acknowledge (student)**: read announcement → EIP-712 sign → `POST /api/acknowledge/:id` → contract emits `Acknowledged`.
- **Verify**: file → `crypto.subtle.digest('SHA-256', ...)` → `POST /api/document/verify`.

---

## 7. Configuration

`.env` (backend):

```
RPC_URL=http://127.0.0.1:8545
CHAIN_ID=31337
ROLE_MANAGER_ADDRESS=0x...
ANNOUNCEMENT_LOG_ADDRESS=0x...
DOCUMENT_REGISTRY_ADDRESS=0x...
ACKNOWLEDGMENT_LOG_ADDRESS=0x...
START_BLOCK=0
SESSION_SECRET=...
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=...
EMBEDDING_PROVIDER=openai
OPENAI_API_KEY=...
VECTOR_STORE=memory          # memory | qdrant | chroma
IPFS_GATEWAY=https://ipfs.io
```

---

## 8. Deployment

### Local dev

```bash
# Terminal 1 — chain
cd contracts && npx hardhat node

# Terminal 2 — deploy + seed
npx hardhat run scripts/deploy.ts --network localhost
npx hardhat run scripts/seed.ts   --network localhost

# Terminal 3 — backend
cd ../backend && npm run dev

# Terminal 4 — static frontend
cd ../frontend && npx serve .
```

### Blockchain network

Final demo network: Hardhat Local, RPC `http://127.0.0.1:8545`, chainId `31337`.

---

## 9. Security Considerations

- **Replay protection on acks**: include `chainId` and contract address in the signed message (EIP-712 recommended over raw `personal_sign`).
- **Role escalation**: only `ADMIN_ROLE` can grant `PROFESSOR_ROLE`. Admin should be a multisig in production.
- **Off-chain data poisoning**: every fetch from `uri` must be hashed and compared to the on-chain `contentHash`. Reject mismatches loudly.
- **Prompt injection**: enforce permissions at retrieval; never trust the LLM to filter.
- **DoS via large URIs**: cap fetch size in the indexer (e.g. 5 MB).
- **Frontend XSS**: announcements are user input — render via `textContent`, never `innerHTML`.
- Optional: run **Slither** in CI for static analysis (+5 bonus).

---

## 10. Testing Strategy

| Layer       | Tool                          | Goal                          |
|-------------|-------------------------------|-------------------------------|
| Contracts   | Hardhat + viem + node:test    | Logic, access, events         |
| Backend     | vitest + supertest            | Routes, auth, RAG retrieval   |
| E2E         | Playwright (optional)         | Connect → publish → ack flow  |
| Security    | Slither (optional)            | Static analysis of contracts  |

Coverage target: ≥85% on contracts, ≥70% on backend.

---

## 11. Module → Deliverable Mapping

| Course module                       | Where it appears                       |
|-------------------------------------|----------------------------------------|
| M2 — Cryptographic primitives       | SHA-256 doc hashes, EIP-191 signatures |
| M5 — EVM & Solidity                 | All four contracts                     |
| M7 — Access control patterns        | `RoleManager` + OZ `AccessControl`     |
| M9 — Events & indexing              | Backend event indexer                  |
| M12 — DApp development              | Frontend + MetaMask flow               |
| M14 — Off-chain storage             | IPFS / HTTPS URIs + hash binding       |

---

## 12. Optional Extensions (+5 points each)

The course brief lists optional extensions, each worth +5 bonus points. The
final bonus scope includes the Telegram bot, Professor Analytics Dashboard, and
the Slither audit procedure. Voice transcription and automatic PDF parsing are
design-only.

### 12.1 Telegram bot interface — ✅ implemented

- Bonus interface in [`backend/src/telegram/`](../backend/src/telegram/) (bot, command handlers, API client).
- Re-uses the existing backend REST API (`/api/chat`, `/api/announcements`, etc.) — **no new backend logic**, and it enforces the **same role/group permissions** as the web app.
- **Telegram ↔ wallet linking is implemented**: a one-time signed `/link` message binds a Telegram user to their wallet ([`backend/src/routes/telegramLink.ts`](../backend/src/routes/telegramLink.ts), [`frontend/telegram-link.html`](../frontend/telegram-link.html)). A linked user then receives a normal backend session with their on-chain role/group.
- See [`docs/telegram-bot.md`](../docs/telegram-bot.md) for setup and scope.

### 12.2 Voice message transcription & analysis

- New endpoint `POST /api/chat/voice` accepting `multipart/form-data` audio (webm/ogg/mp3).
- Pipeline: audio → **Whisper API** (OpenAI's hosted Whisper, as named in the brief; `whisper.cpp` acceptable as local fallback) → transcript → existing `POST /api/chat` flow → answer.
- Optional TTS reply via ElevenLabs / OpenAI TTS, returned as a streamable audio URL.
- Frontend: a "hold to talk" mic button on `student.html` using `MediaRecorder`.
- Privacy note: audio is never persisted; only the transcript hits the RAG pipeline.

### 12.3 Automatic PDF parsing & analysis

- Backend service `services/pdf.ts` using `pdf-parse` (text) + `pdfjs-dist` (layout) + optionally `tesseract.js` for scanned PDFs (OCR fallback).
- Triggered automatically when a professor uploads a PDF in `POST /documents`:
  1. Compute SHA-256 → register on-chain.
  2. Extract text → chunk → embed → push to vector store with metadata `{ docHash, page }`.
  3. LLM-generated structured summary (key dates, deadlines, grade weights) stored alongside.
- Students can then ask: *"What's the grading scheme in the syllabus PDF?"* and get cited page-level answers.

### 12.4 Analytics dashboard (Chart.js)

- New page `analytics.html`, professor/admin only.
- Pulls aggregated data from a backend endpoint `GET /analytics/summary` that reads chain events:
  - Acknowledgment rate per announcement (bar chart).
  - Time-to-acknowledge distribution (histogram).
  - Announcements per group / per professor (stacked bar).
  - Daily activity heatmap (publishes + acks).
- All numbers traceable back to on-chain events — no off-chain "trust me" stats.
- Caches aggregations in the indexer's SQLite to avoid re-scanning the chain on every load.

### 12.5 Slither security audit (Module 13)

- Add `slither-analyzer` as a dev dependency (Python via `pipx`) and a `npm run audit:contracts` script.
- CI workflow `.github/workflows/slither.yml` runs Slither on every PR touching `contracts/`.
- Configure `slither.config.json` to fail the build on `high` severity findings; `medium` becomes a warning.
- Deliverable: a `docs/audit-report.md` summarising findings, with each issue marked *fixed*, *acknowledged*, or *false-positive* with justification.
- Pairs well with `solhint` for style and `hardhat-gas-reporter` for cost tracking.

### 12.6 Suggested implementation order

Already implemented: **Telegram bot (+ wallet linking)**. For the remaining four, this is a sensible build order — each one builds on the previous:

1. **Slither** — cheapest, hardens the core contracts before anything else is built on top.
2. **PDF parsing** — extends the existing document flow, reuses the RAG pipeline.
3. **Analytics** — pure read-side, no new write paths, low risk.
4. **Voice** — adds a new pipeline step but stays off-chain.

---

## 13. Out of Scope

- Token economics / payments.
- Cross-chain bridging.
- Mobile native apps.
- Full L2 scaling — the local Hardhat dev chain is sufficient for grading.

---

## 14. Project Layout (target)

```
decentralised-academic-assistant/
├── contracts/
│   ├── contracts/
│   ├── scripts/
│   ├── test/
│   └── hardhat.config.ts
├── backend/
│   └── src/
├── frontend/
├── docs/
│   └── architecture.png
├── README.md
└── TECHNICAL.md
```
