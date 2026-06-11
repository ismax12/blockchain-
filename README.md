# Decentralised Academic Assistant

An immutable, intelligent academic communication platform combining blockchain, AI, and a Node.js backend.

## Overview

Decentralised Academic Assistant is a coursework project for the Blockchain module. It is designed to solve a common university problem: important academic information is scattered across many channels, difficult to verify, and easy to dispute later.

The platform allows professors to publish official announcements and documents, students to acknowledge them with cryptographic signatures, and everyone to verify that important academic information has not been silently modified.

An AI assistant sits on top of the system so students can ask natural-language questions such as:

- "What is due this week?"
- "When is the next exam?"
- "Did the professor change the deadline?"
- "Show me announcements for my group."

The blockchain provides trust. The AI provides usability.

## The Problem

University communication is often fragmented across email, WhatsApp, Discord, Moodle, classroom announcements, and printed boards.

This creates several problems:

- Students miss important updates.
- Professors repeat the same information many times.
- Announcements can be edited without a clear audit trail.
- Students can claim they were never informed.
- Documents such as deadlines, regulations, or grading rules may be difficult to verify.

There is no single trusted source of truth, and there is no cryptographic proof that information was officially published or acknowledged.

## The Idea

This project builds a platform where official academic communication is:

- **Immutable** — published announcements cannot be silently edited or deleted.
- **Verifiable** — documents can be checked against their on-chain hash.
- **Acknowledged** — students sign that they have read important announcements.
- **Role-based** — students, professors, and admins have different permissions.
- **Group-scoped** — announcements can target specific student groups.
- **Accessible** — students can ask an AI assistant instead of searching through long feeds.

The goal is not to replace all university systems. The goal is to provide a trusted layer for important academic communication.

## How It Works

1. **A professor publishes an announcement**

   The announcement content is hashed. The hash, author, group, timestamp, and metadata are recorded on-chain. The full text or attached file can be stored off-chain using an HTTPS or IPFS URI.

2. **Students see only what they are allowed to see**

   Each student belongs to a group. The system checks roles and group membership before showing announcements or returning AI answers.

3. **Students acknowledge announcements**

   When a student reads an important announcement, they sign an acknowledgment using their wallet. This creates a permanent proof that the student confirmed awareness of that announcement.

4. **The AI assistant answers questions**

   The AI uses a Retrieval-Augmented Generation pipeline. It retrieves only verified and permission-filtered announcements or documents, then answers the student's question in plain language.

5. **Documents can be verified**

   A user can upload or drop a document into the verification page. The system calculates its hash and checks whether it matches a registered on-chain document.

## Who It Is For

### Students

Students get one simple interface where they can read announcements, ask questions, verify documents, and acknowledge important updates.

### Professors

Professors can publish official announcements, upload documents, track acknowledgments, and reduce repeated questions.

### Administrators

Administrators can manage roles, assign groups, audit records, and resolve disputes using blockchain evidence.

## Why Blockchain?

This project uses blockchain because the problem requires trust, auditability, and tamper resistance.

A traditional database can be modified by an administrator. A blockchain-based record cannot be silently rewritten after publication. Every important action leaves a timestamped and verifiable trace.

Blockchain is used here for:

- announcement hashes;
- document hashes;
- timestamps;
- role-based access records;
- student acknowledgments;
- audit history.

This is not a cryptocurrency project. There is no token, no payment system, and no speculation.

## Why AI?

A blockchain is useful for trust, but it is not user-friendly.

Students should not have to read raw transaction logs or search manually through every announcement. The AI assistant provides a simple natural-language interface on top of the verified data.

The AI does not replace the blockchain. It helps users understand and access the information stored or verified by the blockchain.

## Core Features

- Professor announcement publishing
- On-chain announcement hash logging
- Document hash registration and verification
- Student acknowledgment using wallet signatures
- Role management for admins, professors, and students
- Group-based announcement visibility
- On-chain history with transaction hashes and configurable block-explorer links
- AI chatbot using RAG
- Student dashboard
- Professor dashboard
- Verification page
- Node.js / Express API
- Solidity smart contracts
- Hardhat and viem tests

## Tech Stack

### Blockchain

- Solidity
- Hardhat
- OpenZeppelin AccessControl
- viem
- MetaMask

### Backend

- Node.js
- Express
- TypeScript
- REST API
- Event indexing
- Hashing utilities
- RAG pipeline

### AI

- Retrieval-Augmented Generation
- Hosted or local LLM support
- OpenAI, Claude, or Ollama-compatible setup
- Vector store for announcements and documents

### Frontend

- HTML
- CSS
- JavaScript
- MetaMask wallet connection
- Student interface
- Professor interface
- Document verification interface

## Project Structure

```text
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
├── README.md
└── TECHNICAL.md
```

## Quick Start

This is a four-process local stack: a Hardhat node, a deploy/seed step, the Express backend, and the static frontend. You will need **Node.js ≥ 20** and **MetaMask**.

```bash
# Terminal 1 — local blockchain
cd contracts
npm install
npx hardhat node

# Terminal 2 — deploy + seed (run once after the node is up)
cd contracts
npm run deploy:local
npm run seed:local

# Terminal 3 — backend (Express + viem + RAG)
cd backend
npm install
cp .env.example .env          # adjust if needed; defaults work locally
npm run dev                   # listens on http://localhost:3001

# Terminal 4 — frontend (pure HTML/JS, no bundler)
cd frontend
npx serve .                   # then open http://localhost:3000
# (alternative: just open frontend/index.html in your browser)
```

In MetaMask, add the local Hardhat network (`http://127.0.0.1:8545`, chainId `31337`) and import any of the seeded test accounts:

| Role        | Hardhat account # | Private key (test only — public knowledge) |
|-------------|------------------:|-------------------------------------------|
| Admin       | 0                 | `0xac0974…ff80` |
| Professor   | 1                 | `0x59c699…690d` |
| Student A (GROUP_A) | 2         | `0x5de411…365a` |
| Student B (GROUP_B) | 3         | `0x7c8521…07a6` |

### Block-explorer links

The dashboards display the **transaction hash** for every publish, document
registration, and acknowledgment, and expose them in the announcement and
acknowledgment-tracker history. Hardhat Local has **no public block explorer**,
so by default the UI shows the hash plus a short note ("Local Hardhat chain: no
public explorer configured."). Set `EXPLORER_TX_BASE_URL` in `backend/.env`
(served to the frontend via `GET /api/config`) to turn those hashes into
clickable **"View on explorer"** links — e.g.
`EXPLORER_TX_BASE_URL=http://localhost:4000/tx/` (Blockscout) or
`https://sepolia.etherscan.io/tx/` (a public testnet). Links are built as
`EXPLORER_TX_BASE_URL + txHash`.

## Demo Flow

A full guided 5–8 minute walkthrough lives in [docs/demo-script.md](docs/demo-script.md). At a glance:

1. **Professor** signs in with MetaMask → publishes a Group-A announcement → registers a syllabus document.
2. **Student A** (Group A) signs in → sees the announcement, asks the chatbot, and clicks *I've read this* (signs the SIWE-style message + sends `acknowledge()` via MetaMask).
3. **Student B** (Group B) signs in → the Group-A announcement is **not visible** to them and the chatbot refuses to surface it. The broadcast announcement is.
4. **Anyone** drops the syllabus PDF on the Verify page → hash matches → **✓ Verified**. Edit one byte → **✗ Not found**, demonstrating tamper-evidence.

## Status

| Brief deliverable | Status |
|---|:--:|
| 4 Solidity contracts | ✅ |
| TypeScript + viem test suite | ✅ — 55 / 55 passing |
| Express backend (6 mandatory endpoints) | ✅ |
| RAG agent (indexer + retriever + extractive generator; optional Ollama) | ✅ |
| Web frontend (landing + student + professor + verify) | ✅ |
| Documentation | ✅ — see below |

End-to-end smoke result (Phase 17): **26 / 26 PASS**, including a real on-chain `acknowledge()` transaction. Full report in [docs/smoke-test-report.md](docs/smoke-test-report.md).

Final demo network: Hardhat Local, RPC `http://127.0.0.1:8545`, chainId `31337`.

Optional bonuses — final scope:

- **Telegram assistant with MetaMask wallet verification** — a bonus interface that talks to the **same backend REST API** and enforces the **same role/group permissions** as the web app. Includes **Telegram ↔ wallet linking** (a signed `/link` message binds a Telegram user to their wallet). See [docs/telegram-bot.md](docs/telegram-bot.md).
- **Professor Analytics Dashboard** — the professor dashboard includes read-only analytics such as announcement count, document count, acknowledgments, and acknowledgment rate. Served by a PROFESSOR/ADMIN-only endpoint (`GET /api/analytics/professor`) that reads existing contract data; STUDENT and unauthenticated requests are rejected.
- **Slither smart contract audit procedure and reproduction guide** — documented in [docs/slither-audit.md](docs/slither-audit.md). Slither was not available in the local environment, so the scan was documented for reproduction but not executed locally. No findings or clean-scan result are claimed; the document provides exact installation and reproduction commands.

Optional bonuses still **not implemented** (architectural plans only, in [TECHNICAL.md §12](TECHNICAL.md)): voice transcription, automatic PDF parsing.

## Further Reading

- [TECHNICAL.md](TECHNICAL.md) — full architecture, contract APIs, REST table, RAG pipeline, deployment, security notes.
- [docs/architecture.md](docs/architecture.md) — text-art system diagram + the four contracts side-by-side.
- [docs/demo-script.md](docs/demo-script.md) — step-by-step walkthrough for the recorded demo.
- [docs/smoke-test-report.md](docs/smoke-test-report.md) — Phase 17 end-to-end test results.
- [docs/submission-checklist.md](docs/submission-checklist.md) — brief-by-brief evidence map.
- [docs/telegram-bot.md](docs/telegram-bot.md) — demo Telegram bot setup + scope.
- [docs/slither-audit.md](docs/slither-audit.md) — Slither audit procedure and reproduction guide (scan not executed locally).
