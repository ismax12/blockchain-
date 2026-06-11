// RAG embeddings upgrade smoke. Login as studentA + studentB, hit
// /api/chat/status (new fields), then /api/chat to confirm:
//   - retrieval still works (fallback to keyword if no embeddings)
//   - studentB cannot retrieve a GROUP_A chunk (permission filter)

import { privateKeyToAccount } from "viem/accounts";

const BACKEND = "http://127.0.0.1:3001";
const KEYS = {
  studentA: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  studentB: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
};

async function login(pk) {
  const account = privateKeyToAccount(pk);
  const n = await fetch(BACKEND + "/api/auth/nonce", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address }),
  }).then((r) => r.json());
  const sig = await account.signMessage({ message: n.message });
  return await fetch(BACKEND + "/api/auth/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address, signature: sig, message: n.message }),
  }).then((r) => r.json());
}

async function ask(token, question) {
  const r = await fetch(BACKEND + "/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ question }),
  });
  return r.json();
}

const a = await login(KEYS.studentA);
const b = await login(KEYS.studentB);

const stat = await fetch(BACKEND + "/api/chat/status", {
  headers: { Authorization: "Bearer " + a.token },
}).then((r) => r.json());
console.log("STATUS:", JSON.stringify(stat, null, 2));

const aResp = await ask(a.token, "Has the lab been cancelled this week?");
console.log("\nstudentA  retrieved=" + aResp.retrievedChunks + ", chunks=", aResp.chunks?.map((c) => c.id + "@" + c.score.toFixed(3) + "/" + c.scoreKind));

const bResp = await ask(b.token, "Has the lab been cancelled this week?");
console.log("studentB  retrieved=" + bResp.retrievedChunks + ", chunks=", bResp.chunks?.map((c) => c.id + "@" + c.score.toFixed(3) + "/" + c.scoreKind));

// permission filter check
const leak = (bResp.chunks || []).some((c) => c.id === "announcement:1");
console.log("\nGROUP_A leak to studentB? " + (leak ? "YES — BUG" : "NO ✓"));
