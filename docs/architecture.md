# Architecture

This document gives a one-page technical view of how the system is wired
together. For exhaustive contract APIs and REST tables, see
[../TECHNICAL.md](../TECHNICAL.md).

---

## System diagram

```
┌──────────────────────────────────────────────────────────────────────┐
│                       Frontend  (HTML / CSS / JS)                    │
│   index.html         student.html        professor.html   verify.html│
│  (SIWE + nav)   (chat / feed / ack)   (publish / register) (file→hash│
│                                                            on-chain) │
│                              MetaMask                                │
│                ┌──── eth_requestAccounts ───┐                        │
│                │     personal_sign          │                        │
│                │     eth_sendTransaction    │                        │
└────────────────┼────────────────────────────┴────────────────────────┘
                 │ REST + Bearer<token>                  │ EIP-1193
                 ▼                                       ▼
┌────────────────────────────────────────┐    ┌──────────────────────┐
│       Backend  (Node.js / Express)     │    │  EVM-compatible      │
│                                        │    │  network             │
│  routes/                               │    │  Hardhat Local       │
│                                        │    │  (chainId 31337)     │
│   ├ auth          (SIWE: nonce+verify) │    │                      │
│   ├ announcements (GET list, POST new) │    │ ┌──────────────────┐ │
│   ├ documents     (POST register, GET) │◀──▶│ │ RoleManager      │ │
│   ├ verify        (announcement hash)  │    │ │ AnnouncementLog  │ │
│   ├ acknowledgments                    │    │ │ DocumentRegistry │ │
│   ├ chat          (RAG)                │    │ │ AcknowledgmentLog│ │
│   └ health                             │    │ └──────────────────┘ │
│                                        │    │                      │
│  rag/                                  │    │  Solidity ^0.8.24    │
│   ├ indexer    (rebuilds from chain)   │    │  OZ AccessControl v5 │
│   ├ embeddings (Ollama, optional)      │    │                      │
│   ├ retriever  (perm-filter→cosine|kw) │    │                      │
│   ├ generator  (extractive | Ollama)   │    │                      │
│   └ store      (in-memory chunks)      │    │                      │
│                                        │    │                      │
│  chain/                                │    │                      │
│   ├ client      (viem publicClient)    │    │                      │
│   ├ contracts   (address resolver)     │    │                      │
│   └ abi         (4 minimal fragments)  │    │                      │
└────────────────────────────────────────┘    └──────────────────────┘
                 ▲                                       ▲
                 └────── viem.readContract / events ─────┘
```

## End-to-end request flow

```
[user] ─click─▶ [frontend]
            ├─ MetaMask.connect      → 0xUSER…
            ├─ POST /api/auth/nonce  → { nonce, message (EIP-4361) }
            ├─ MetaMask.personal_sign(message)
            └─ POST /api/auth/verify → { token, role, groupId, expiresAt }
                                             │
   ┌─────────────────────────────────────────┘
   ▼
[frontend] ──Authorization: Bearer <token>──▶ [backend]
            ├─ GET /api/announcements        ──▶ RoleManager.hasGroupAccess
            │                                  + AnnouncementLog.listByGroup
            ├─ POST /api/announcement        ──▶ keccak256(JSON)
            │                                  ──▶ tx args for publish()
            ├─ POST /api/document            ──▶ sha256(file bytes)
            │                                  ──▶ tx args for register()
            ├─ POST /api/acknowledge/:id     ──▶ tx args for acknowledge()
            ├─ POST /api/chat                ──▶ retriever (perm-filter)
            │                                  ──▶ generator (extractive|Ollama)
            └─ GET /api/verify/:id, /api/document/:hash, /api/health
                                             │
            ┌────────────────────────────────┘
            ▼
[frontend] ─MetaMask.eth_sendTransaction(tx) ──▶ [chain]
                                                  emits events
                                                       │
                                                       ▼
[backend rag/indexer] ──polls + reads chain──▶ in-memory chunks
                                          (used by /api/chat retriever)
```

Three things are worth flagging because they are the project's
load-bearing design choices:

1. **The backend never holds private keys and never broadcasts
   transactions.** Write endpoints return ABI-encoded `tx args`; MetaMask
   on the user's machine signs and pays gas. The contracts (not the
   backend) are the source of truth for who is allowed to do what.
2. **Permission filtering happens in the retriever, not the LLM.**
   The chat pipeline drops chunks the caller cannot see *before* any
   embedding lookup or prompt is built, so prompt injection cannot leak
   cross-group data even with the embedding upgrade.
3. **Off-chain bodies are pinned by their hash on-chain.** Announcement
   bodies and documents live at a `uri` (IPFS / HTTPS); the chain stores
   only their `keccak256` (announcements) or `sha256` (documents). The
   verify page recomputes the hash client-side and compares.

---

## The four contracts side-by-side

All four are deployed in a fixed dependency order by `contracts/scripts/deploy.ts`:
**RoleManager → AnnouncementLog → DocumentRegistry → AcknowledgmentLog**.

### `RoleManager.sol`

> Central registry for roles and student groups. The other three contracts
> read from it via `hasRole` and `hasGroupAccess`.

- Roles (`bytes32` constants, OpenZeppelin convention): `ADMIN_ROLE`, `PROFESSOR_ROLE`, `STUDENT_ROLE`.
- Public API: `grantProfessor`, `grantStudent` *(admin **or** professor — atomic role + group assignment)*, `setGroup`, `revokeAccountRole`, `getRole`, `getGroup`, `hasGroupAccess`.
- Events: `RoleAssigned`, `RoleUnassigned`, `GroupAssigned`.
- Inherits OpenZeppelin v5 `AccessControl`; `ADMIN_ROLE` is wired as the manager of every other role via `_setRoleAdmin` so all admin checks go through one slot.

### `AnnouncementLog.sol`

> Append-only ledger of professor announcements; supports group targeting,
> categories, soft-revoke (immutability is preserved), and content-hash
> verification.

- Struct: `Announcement { id, author, contentHash, uri, groupId, category, timestamp, revoked }`.
- Public API: `publish` (PROFESSOR_ROLE only, returns id), `revoke` (author only, soft-flag), `verify(id, candidateHash)`, `getById`, `listByGroup(offset, limit)`, `countByGroup`, `totalAnnouncements`.
- Events with **indexed** fields: `AnnouncementPublished(id, author, groupId, ...)`, `AnnouncementRevoked(id, by, ...)`.
- Errors: `NotProfessor`, `NotAuthor`, `UnknownAnnouncement`, `AlreadyRevoked`, `EmptyHash`, `EmptyUri`.
- Holds an `immutable RoleManager` reference; constructor binds it permanently.

### `DocumentRegistry.sol`

> Hash registry for academic files (PDFs, syllabi, etc.). Stores **only**
> the hash + metadata + URI — the actual file lives off-chain.

- Struct: `Document { sha256Hash, registeredBy, title, uri, registeredAt }`.
- Public API: `register` (PROFESSOR_ROLE only), `verify(hash) → (exists, by, at)`, `verifyDocument(hash) → bool` *(brief-compatible wrapper)*, `getByHash`, `totalDocuments`.
- Event: `DocumentRegistered(sha256Hash, registeredBy, title, uri, registeredAt)` — `sha256Hash` and `registeredBy` are indexed for cheap event-driven discovery (used by the indexer).
- Errors: `NotProfessor`, `EmptyHash`, `EmptyTitle`, `DuplicateDocument`, `UnknownDocument`.
- The contract does *not* compute SHA-256 itself (Solidity has the precompile at `0x02` but it would be wasteful) — the browser computes the hash via `crypto.subtle.digest("SHA-256", ...)` and submits it as `bytes32`.

### `AcknowledgmentLog.sol`

> Permanent, non-repudiable proof that a student has read an announcement.

- Struct: `Ack { announcementId, student, timestamp, signature }`.
- Public API: `acknowledge(id, signature)` (STUDENT_ROLE in the announcement's group; signature is stored as proof but **not** validated on-chain), `hasAcknowledged(id, student)`, `listForAnnouncement`, `listForStudent`, `totalAcknowledgments`.
- Event: `AcknowledgmentRecorded(announcementId, student, timestamp)` — both ids indexed.
- Errors: `NotStudent`, `UnknownAnnouncement`, `AlreadyAcknowledged`, `WrongGroup`, `EmptySignature`.
- Holds **two** `immutable` references (RoleManager *and* AnnouncementLog); reads `getById(id).groupId` from `AnnouncementLog` to enforce per-group ack rules via `RoleManager.hasGroupAccess`.

### Cross-contract role-check pattern

```
                ┌───────────────────────┐
                │      RoleManager      │
                └─────────┬─────────────┘
                          ▲
                          │ hasRole(PROFESSOR_ROLE, msg.sender)
                          │ hasGroupAccess(msg.sender, groupId)
   ┌──────────────────────┼────────────────────────────────────┐
   │                      │                                    │
   ▼                      ▼                                    ▼
AnnouncementLog       DocumentRegistry                  AcknowledgmentLog
  publish()             register()                       acknowledge()
                                                              │
                                              getById(id).groupId
                                                              │
                                                              ▼
                                                       AnnouncementLog
```

A single source of truth (RoleManager) is queried by every other
contract and by the backend. Changing role/group rules is a one-contract
edit; the rest of the system follows.

---

## Where each piece lives in the repo

| Layer        | Path                                       |
|--------------|--------------------------------------------|
| Contracts    | `contracts/contracts/*.sol`                |
| Tests        | `contracts/test/*.test.ts`                 |
| Deploy/seed  | `contracts/scripts/{deploy,seed}.ts`       |
| Backend API  | `backend/src/routes/*.ts`                  |
| Backend RAG  | `backend/src/rag/*.ts`                     |
| Backend chain| `backend/src/chain/{client,contracts,abi}.ts` |
| Telegram bot | `backend/src/telegram/{bot,commands,demoIdentity}.ts` (demo) |
| Frontend     | `frontend/{index,student,professor,verify}.html` + `frontend/assets/{js,css}/*` |
| Smoke tests  | `backend/scripts/phase17-smoke.mjs`        |

## RAG retrieval pipeline (with Phase-19 embeddings upgrade)

```
                ┌─────────────────────────┐
   question ──▶ │ retriever.retrieve()    │
                └──┬──────────────────────┘
                   │ 1. permission filter (revoked, role, group)
                   ▼
                ┌─────────────────────────┐
                │  visible chunks (set V) │
                └──┬──────────────────────┘
                   │ 2. is EMBEDDING_PROVIDER set AND can we embed the question?
                   │
              ┌────▼────┐                        ┌──────────┐
              │  YES    │                        │   NO     │
              └────┬────┘                        └────┬─────┘
                   │                                  │
                   │ for each c ∈ V:                  │ for each c ∈ V:
                   │   if c.embedding:                │   keywordScore(c, tokens)
                   │     cosineSimilarity(qEmb, c)    │
                   │   else:                          │
                   │     keywordFallback(c)·0.5       │
                   │                                  │
                   ▼                                  ▼
            sort by score, drop<threshold,   sort by score, drop=0,
            top-K, tie-break recency         top-K, tie-break recency
                   │                                  │
                   └────────────────┬─────────────────┘
                                    ▼
                         ┌───────────────────┐
                         │  generator()      │
                         │   - extractive    │
                         │   - or Ollama LLM │
                         └─────────┬─────────┘
                                   ▼
                          { answer, citations[] }
```

**Cosine threshold:** `0.3` (chunks below are treated as irrelevant).
**Keyword fallback dampening:** `×0.5` so cosine-matched chunks always
outrank keyword-rescued ones in the mixed case.

**Embeddings provider:** Ollama via `POST ${OLLAMA_HOST}/api/embeddings`
with `model = ${EMBEDDING_MODEL}` (default `nomic-embed-text`). Query
text is prefixed with `search_query:` and chunk text with
`search_document:` per the nomic-embed-text convention. Network failures
are cached for 60 s so a down Ollama doesn't get hammered.
