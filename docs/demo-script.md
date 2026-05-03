# Demo Walkthrough — 5 to 8 minutes

This is the script for the recorded demo. It assumes the project has been
checked out fresh, with Node ≥ 20 and MetaMask installed in the browser.
Total runtime including narration: **~7 minutes**.

> **Tip while recording:** keep four terminal tabs open and labelled
> `chain` / `deploy` / `backend` / `frontend`. Switch between them with
> Ctrl+Tab so the viewer can follow.

---

## 0. Pre-flight (60 s, can be done off-camera)

In four separate terminals:

```bash
# 1. chain
cd contracts && npm install   # first time only
cd contracts && npx hardhat node

# 2. deploy + seed (after the node prints "Started HTTP and WebSocket JSON-RPC server")
cd contracts
npm run deploy:local
npm run seed:local

# 3. backend
cd backend && npm install     # first time only
cp .env.example .env          # first time only
cd backend && npm run dev

# 4. frontend
cd frontend && npx serve .    # opens http://localhost:3000
```

Open MetaMask, add the local Hardhat network if you haven't already
(`http://127.0.0.1:8545`, chainId `31337`), and import the four seeded
accounts using their private keys (see the table in [README.md](../README.md)
under *Quick Start*).

Confirm the seed printed:
```
✔ published GROUP_A announcement (id=1)
✔ published BROADCAST announcement (id=2)
✔ registered document (sha256=0xdaabf5f2…)
```

---

## 1. Landing page & backend health (30 s)

**Camera:** browser at `http://localhost:3000`.

- Open `index.html`. Read the subtitle out loud:
  > "Immutable announcements, verifiable documents, and a permission-aware AI assistant."
- Show the **Backend status** card already reports `ok` and `chainId 31337`
  before any sign-in.
- Click **Connect MetaMask** while logged in as **Account #1 (Professor)**.
- Sign the SIWE-style message in MetaMask (no gas, no transaction).
- The Auth card flips to show: address, role = **PROFESSOR**, group = **BROADCAST (no group)**, expiry timestamp.
- The Backend card now also shows **Indexed chunks: 3 (announcements=2, documents=1)** — the RAG indexer ran on backend boot.

**Narration cue:** *"Backend is up, the on-chain RAG index has 3 chunks, and SIWE auth gave me a Professor session."*

---

## 2. Professor publishes an announcement (60 s)

**Camera:** click **Professor dashboard** card → `professor.html`.

- Show the existing two announcements at the bottom.
- Fill in the **Publish announcement** form:
  - Title: `Final exam`
  - Body: `Final exam will be on May 30 at 10am in room A102.`
  - Group: `GROUP_A`  (the page will keccak256 this client-side)
  - Category: `EXAM`
  - URI: leave empty
- Click **Publish**.
- MetaMask pops up. Confirm. Status flips from blue to green:
  > **Published ✓ — tx 0x… (contentHash=0x…)**
- The feed below auto-refreshes and the new announcement appears at the
  top with its on-chain content hash.

**Narration cue:** *"The backend hashed the JSON; I signed the publish() transaction; the contract emitted AnnouncementPublished and the indexer picked it up automatically."*

---

## 3. Professor registers a document (45 s)

**Camera:** scroll to **Register document** form.

- Title: `Final exam topics`
- URI: `ipfs://Qm.../final-topics.pdf`
- Pick any file from disk (a .pdf or .txt — anything works).
- Click **Register**. Status walks through:
  > 1/3 Computing SHA-256 of `<filename>`…
  > 2/3 Submitting metadata to backend…
  > 3/3 Confirm the register() transaction in MetaMask…
- Confirm the tx. Green status:
  > **Registered ✓ — tx 0x… (sha256=0x…)**

**Narration cue:** *"The file never left my machine — only the SHA-256 hash and the title went on-chain. We'll prove this on the verify page in a minute."*

---

## 4. Switch to Student A (45 s)

**Camera:** open MetaMask → switch account to **#3 (Student A in GROUP_A)** → reload landing page.

- Click **Log out** if a stale session is shown.
- Click **Connect MetaMask** → sign.
- Auth card now shows role = **STUDENT**, group = `0xab154e21…`.
- Click **Student dashboard** → `student.html`.
- The feed shows three items: the broadcast (#2), the Group-A
  *Lab cancelled* (#1), and the *Final exam* you just published.

**Narration cue:** *"Student A is in Group A. The backend filtered the feed for me — no Group-B content reaches me."*

---

## 5. Student A asks the chatbot (45 s)

**Camera:** in the chat box on `student.html` type:
> *"Has the lab been cancelled this week?"*

- Click **Ask** (or Ctrl+Enter).
- The answer panel shows the extractive answer with citations
  `[announcement:1]` and the **Retrieved 2 chunks · extractive** meta line.

**Narration cue:** *"The retriever ran the permission filter before the LLM saw anything — citations show exactly which on-chain records the answer is grounded in."*

---

## 6. Student A acknowledges announcement #1 (45 s)

**Camera:** scroll to announcement #1 (lab cancelled).

- Click **I've read this**.
- Two MetaMask prompts in sequence:
  1. **Sign the message** *"I, 0x3C44…, acknowledge announcement #1…"*
  2. **Send the transaction** (calldata for `acknowledge(1, signature)`).
- Status flips to green: **Acknowledged ✓ — tx 0x…** and the button
  caption changes to *Acknowledged ✓*.

**Narration cue:** *"Two prompts: the signature is the legal proof the student has read it, the transaction puts that proof permanently on-chain."*

---

## 7. Switch to Student B — show group filtering (45 s)

**Camera:** MetaMask → switch to **Account #4 (Student B in GROUP_B)** → reload → log out → sign in.

- Auth card shows group = `0x625c9d84…` (GROUP_B).
- Open `student.html`. The feed now shows **only the broadcast** (#2). Announcement #1 (the lab cancellation) and the *Final exam* (also Group A) are **invisible**.
- In the chat, ask the same question: *"Has the lab been cancelled this week?"*
  - The answer panel reports **Retrieved 0 chunks** (Group-A content was filtered out before retrieval) and renders the safe sentence:
    > *"I do not have enough verified information to answer that."*

**Narration cue:** *"Same question, same backend, different student — the permission filter runs **before** the LLM, so even prompt injection couldn't leak cross-group data."*

---

## 8. Public document verification (45 s)

**Camera:** open `verify.html` (no log-in required — show the *no auth* nature by clicking through it without a wallet popup).

- Drop the **same file you registered in step 3** onto the dropzone.
- The page shows the SHA-256 it computed locally, then a green
  **✓ Verified** card with title, URI, registeredBy, registeredAt, hash.

Now the tamper test:

- Open the file in Notepad / VS Code, change a single character, save it.
- Re-drop the modified file.
- The hash is completely different (avalanche effect of SHA-256).
- The page shows **✗ Not found** with the message:
  > *"No document with this hash is registered on-chain. Either the file has been altered, or it was never registered."*

**Narration cue:** *"One byte changed and the hash is unrecognisable — that's how the system catches forgery without storing the file itself."*

---

## 9. Wrap-up (30 s)

Optional, on-camera close:

- Open a terminal, run `node backend/scripts/phase17-smoke.mjs`. Show the
  **26 / 26 PASS** result fly past in seconds (covers the 6 mandatory
  brief scenarios + the verify endpoint + a real on-chain ack tx).
- Mention the doc tree: `README.md` → `TECHNICAL.md` → `docs/architecture.md` → `docs/smoke-test-report.md` → `docs/submission-checklist.md`.

**Closing line cue:** *"Four contracts, six endpoints, one RAG pipeline, four pages — every claim in the brief, traced through code I can show you on the chain."*

---

## Backup contingencies

- **MetaMask signature popup gets dismissed:** the page just shows an error in the status line and re-enables the button. Click again.
- **Backend or node crashed:** `Ctrl+C` it, restart it, refresh the page. The session token is in `localStorage` and stays valid.
- **You re-deployed mid-demo:** the backend is bound to whatever's in `contracts/deployments/localhost.json`. Restart the backend after a redeploy so `loadContractAddresses` re-reads the file.
- **Ollama is offline (default):** the chat falls back to the **deterministic extractive answerer** automatically — the demo doesn't break.
