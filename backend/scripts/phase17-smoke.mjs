// Phase 17 — full end-to-end smoke. Runs every brief-mandatory REST flow,
// the SIWE auth, the RAG retriever's permission filter, and a real on-chain
// acknowledgment transaction. Prints a PASS/FAIL table at the end.

import {
  createWalletClient,
  createPublicClient,
  defineChain,
  encodeFunctionData,
  http,
  keccak256,
  toBytes,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const BACKEND = "http://127.0.0.1:3001";
const RPC = "http://127.0.0.1:8545";
const CHAIN_ID = 31337;

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

const KEYS = {
  admin:    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  professor:"0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  studentA: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  studentB: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
};

const localChain = defineChain({
  id: CHAIN_ID,
  name: "localhost",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const publicClient = createPublicClient({ chain: localChain, transport: http(RPC) });

// ─── tiny test framework ─────────────────────────────────────────────
const results = [];
function ok(name)            { results.push({ name, status: "PASS" }); console.log("  PASS " + name); }
function fail(name, reason)  { results.push({ name, status: "FAIL", reason }); console.log("  FAIL " + name + "  → " + reason); }
async function test(name, fn) {
  try { await fn(); ok(name); }
  catch (err) { fail(name, err.message); }
}
function assert(cond, msg)   { if (!cond) throw new Error(msg); }
function assertEq(a, b, msg) { if (a !== b) throw new Error(msg + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }

// ─── api helpers ─────────────────────────────────────────────────────
async function call(path, opts = {}) {
  const headers = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  const resp = await fetch(BACKEND + path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let json = null;
  try { json = await resp.json(); } catch {}
  return { status: resp.status, body: json };
}

async function login(pk) {
  const account = privateKeyToAccount(pk);
  const n = await call("/api/auth/nonce", { method: "POST", body: { address: account.address } });
  if (n.status !== 200) throw new Error("nonce status " + n.status);
  const signature = await account.signMessage({ message: n.body.message });
  const v = await call("/api/auth/verify", {
    method: "POST",
    body: { address: account.address, signature, message: n.body.message },
  });
  if (v.status !== 200) throw new Error("verify status " + v.status);
  return { account, ...v.body };
}

// ─── BANNER ──────────────────────────────────────────────────────────
console.log("════════════════════════════════════════════════════════");
console.log(" Phase 17 smoke test — Decentralised Academic Assistant");
console.log("════════════════════════════════════════════════════════\n");

// ─── 1. health ───────────────────────────────────────────────────────
console.log("\n[1] /api/health + /api/chat/status");
let admin, professor, studentA, studentB;

await test("GET /api/health is OK + contracts loaded", async () => {
  const r = await call("/api/health");
  assertEq(r.status, 200, "status");
  assertEq(r.body.status, "ok", "rpc status");
  assertEq(r.body.contractsLoaded, true, "contractsLoaded");
});

// ─── 2. SIWE for the four roles ──────────────────────────────────────
console.log("\n[2] SIWE auth — four actors");

await test("admin signs in, role=ADMIN",        async () => { admin     = await login(KEYS.admin);     assertEq(admin.role, "ADMIN", "role"); });
await test("professor signs in, role=PROFESSOR",async () => { professor = await login(KEYS.professor); assertEq(professor.role, "PROFESSOR", "role"); });
await test("studentA signs in, role=STUDENT in GROUP_A", async () => {
  studentA = await login(KEYS.studentA);
  assertEq(studentA.role, "STUDENT", "role");
  assertEq(studentA.groupId, keccak256(toBytes("GROUP_A")), "groupId");
});
await test("studentB signs in, role=STUDENT in GROUP_B", async () => {
  studentB = await login(KEYS.studentB);
  assertEq(studentB.role, "STUDENT", "role");
  assertEq(studentB.groupId, keccak256(toBytes("GROUP_B")), "groupId");
});

await test("GET /api/chat/status reports 3 indexed chunks (after seed)", async () => {
  const r = await call("/api/chat/status", { token: studentA.token });
  assertEq(r.status, 200, "status");
  assertEq(r.body.totalChunks, 3, "totalChunks");
  assertEq(r.body.byType.announcement, 2, "announcement count");
  assertEq(r.body.byType.document, 1, "document count");
});

// ─── 3. /api/announcements visibility ────────────────────────────────
console.log("\n[3] GET /api/announcements visibility");

await test("professor sees BOTH seeded announcements", async () => {
  const r = await call("/api/announcements", { token: professor.token });
  assertEq(r.status, 200, "status");
  assertEq(r.body.count, 2, "count");
});
await test("studentA (GROUP_A) sees broadcast + GROUP_A → 2", async () => {
  const r = await call("/api/announcements", { token: studentA.token });
  assertEq(r.body.count, 2, "count");
  const ids = r.body.announcements.map(a => a.id).sort();
  assert(ids.includes("1") && ids.includes("2"), "expected ids 1+2, got " + ids.join(","));
});
await test("studentB (GROUP_B) sees broadcast only → 1 (GROUP_A filtered out)", async () => {
  const r = await call("/api/announcements", { token: studentB.token });
  assertEq(r.body.count, 1, "count");
  assertEq(r.body.announcements[0].id, "2", "should only see #2 (broadcast)");
});
await test("no auth → 401", async () => {
  const r = await call("/api/announcements");
  assertEq(r.status, 401, "status");
});

// ─── 4. /api/announcement publish (returns tx args) ──────────────────
console.log("\n[4] POST /api/announcement");

await test("professor publishes; backend returns tx args + computed hash", async () => {
  const r = await call("/api/announcement", {
    method: "POST", token: professor.token,
    body: { title: "Phase 17 demo", body: "Smoke test announcement.", category: "EXAM" },
  });
  assertEq(r.status, 200, "status");
  assert(/^0x[0-9a-fA-F]{64}$/.test(r.body.contentHash), "contentHash format");
  assertEq(r.body.tx.functionName, "publish", "fn");
  assertEq(r.body.tx.args.length, 4, "args length");
});
await test("studentA publishing → 403 Forbidden", async () => {
  const r = await call("/api/announcement", {
    method: "POST", token: studentA.token,
    body: { title: "no", body: "no" },
  });
  assertEq(r.status, 403, "status");
});

// ─── 5. /api/document register (returns tx args) ─────────────────────
console.log("\n[5] POST /api/document");

await test("professor registers a doc via base64; tx args returned", async () => {
  const fakeBytes = Buffer.from("Phase 17 demo syllabus").toString("base64");
  const r = await call("/api/document", {
    method: "POST", token: professor.token,
    body: { title: "Demo Syllabus", uri: "ipfs://Qm.../demo.pdf", base64: fakeBytes },
  });
  assertEq(r.status, 200, "status");
  assert(/^0x[0-9a-fA-F]{64}$/.test(r.body.sha256Hash), "sha256 format");
  assertEq(r.body.tx.functionName, "register", "fn");
});

// ─── 6. /api/verify/:id  ────────────────────────────────────────────
console.log("\n[6] GET /api/verify/:id");

const KNOWN_HASH_1 = "0x4fff816794df24526f6339b622ac05ea3fc9c6824d01dc2b04bf6d35809eec76";
const TAMPERED     = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

await test("verify announcement #1 with correct hash → matches:true", async () => {
  const r = await call("/api/verify/1?hash=" + KNOWN_HASH_1);
  assertEq(r.body.exists, true, "exists");
  assertEq(r.body.matches, true, "matches");
});
await test("verify announcement #1 with tampered hash → matches:false", async () => {
  const r = await call("/api/verify/1?hash=" + TAMPERED);
  assertEq(r.body.exists, true, "exists");
  assertEq(r.body.matches, false, "matches");
});
await test("verify unknown id → exists:false", async () => {
  const r = await call("/api/verify/999");
  assertEq(r.body.exists, false, "exists");
});

// ─── 7. /api/document/:hash (Phase 16) ──────────────────────────────
console.log("\n[7] GET /api/document/:hash");

const SEEDED_DOC = "0xdaabf5f2bf38eba589d23a169a6b65b460332b7194a833aada1bcee6bbad46a1";

await test("seeded document hash → exists:true with metadata", async () => {
  const r = await call("/api/document/" + SEEDED_DOC);
  assertEq(r.body.exists, true, "exists");
  assertEq(r.body.title, "CS-401 Syllabus", "title");
  assert(r.body.uri && r.body.uri.length > 0, "uri non-empty");
  assert(r.body.registeredBy && r.body.registeredBy.startsWith("0x"), "registeredBy address");
});
await test("missing document hash → exists:false (200)", async () => {
  const r = await call("/api/document/" + TAMPERED);
  assertEq(r.status, 200, "status");
  assertEq(r.body.exists, false, "exists");
});
await test("malformed hash → 400", async () => {
  const r = await call("/api/document/notavalidhash");
  assertEq(r.status, 400, "status");
});

// ─── 8. /api/chat permission filter ─────────────────────────────────
console.log("\n[8] POST /api/chat — RAG with permission filter");

await test("studentA 'lab cancelled' retrieves announcement #1 (GROUP_A)", async () => {
  const r = await call("/api/chat", {
    method: "POST", token: studentA.token,
    body: { question: "Has the lab been cancelled this week?" },
  });
  assertEq(r.status, 200, "status");
  const ids = (r.body.chunks || []).map(c => c.id);
  assert(ids.includes("announcement:1"), "expected announcement:1 in chunks, got " + ids.join(","));
});
await test("studentB 'lab cancelled' does NOT retrieve announcement #1 (GROUP_A filtered out)", async () => {
  const r = await call("/api/chat", {
    method: "POST", token: studentB.token,
    body: { question: "Has the lab been cancelled this week?" },
  });
  assertEq(r.status, 200, "status");
  const ids = (r.body.chunks || []).map(c => c.id);
  assert(!ids.includes("announcement:1"), "announcement:1 leaked to wrong group");
});
await test("chat with empty question → 400", async () => {
  const r = await call("/api/chat", {
    method: "POST", token: studentA.token, body: { question: "  " },
  });
  assertEq(r.status, 400, "status");
});
await test("chat without auth → 401", async () => {
  const r = await call("/api/chat", { method: "POST", body: { question: "x" } });
  assertEq(r.status, 401, "status");
});

// ─── 9. /api/acknowledge/:id  + REAL on-chain tx ────────────────────
console.log("\n[9] POST /api/acknowledge/:id + on-chain transaction");

await test("studentB acknowledging GROUP_A announcement #1 returns tx args (on-chain will revert)", async () => {
  const sig = await studentB.account.signMessage({ message: "ack#1" });
  const r = await call("/api/acknowledge/1", {
    method: "POST", token: studentB.token, body: { signature: sig },
  });
  // Backend returns tx data; the chain enforces WrongGroup at submission time.
  assertEq(r.status, 200, "status");
  assertEq(r.body.tx.functionName, "acknowledge", "fn");
});

await test("studentA acknowledges #1: backend tx args + REAL on-chain tx broadcast", async () => {
  const ackMsg = "I, " + studentA.account.address +
    ", acknowledge announcement #1 in the Decentralised Academic Assistant.";
  const sig = await studentA.account.signMessage({ message: ackMsg });

  const r = await call("/api/acknowledge/1", {
    method: "POST", token: studentA.token, body: { signature: sig },
  });
  assertEq(r.status, 200, "status");

  const wallet = createWalletClient({
    account: studentA.account, chain: localChain, transport: http(RPC),
  });
  const data = encodeFunctionData({
    abi: r.body.tx.abi,
    functionName: r.body.tx.functionName,
    args: r.body.tx.args,
  });
  const txHash = await wallet.sendTransaction({ to: r.body.tx.to, data });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  assertEq(receipt.status, "success", "receipt status");

  // Confirm on-chain hasAcknowledged(1, studentA) == true.
  const ackedAbi = [{
    type: "function", name: "hasAcknowledged", stateMutability: "view",
    inputs: [{ type: "uint256" }, { type: "address" }],
    outputs: [{ type: "bool" }],
  }];
  const has = await publicClient.readContract({
    address: r.body.tx.to,
    abi: ackedAbi,
    functionName: "hasAcknowledged",
    args: [1n, studentA.account.address],
  });
  assertEq(has, true, "hasAcknowledged");
});

await test("studentA second ack of #1 → backend returns tx args; on-chain would revert AlreadyAcknowledged", async () => {
  const sig = await studentA.account.signMessage({ message: "duplicate" });
  const r = await call("/api/acknowledge/1", {
    method: "POST", token: studentA.token, body: { signature: sig },
  });
  // backend itself doesn't dedupe (the chain does), so 200 is expected.
  assertEq(r.status, 200, "status");
});

// ─── 10. summary ────────────────────────────────────────────────────
const passed = results.filter(r => r.status === "PASS").length;
const failed = results.filter(r => r.status === "FAIL").length;
console.log("\n════════════════════════════════════════════════════════");
console.log(" Result:  " + passed + " passed, " + failed + " failed");
console.log("════════════════════════════════════════════════════════");
if (failed > 0) {
  console.log("\nFAILURES:");
  for (const r of results.filter(r => r.status === "FAIL")) {
    console.log("  ✗ " + r.name + "  → " + r.reason);
  }
  process.exit(1);
}
