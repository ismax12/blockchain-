// Acceptance smoke for the "real announcement title/body content" fix.
//
// Flow:
//   1. Login as professor.
//   2. POST /api/announcement (title=Final exam, body=…, group=GROUP_A).
//   3. Broadcast the publish() tx via viem (so the on-chain id appears).
//   4. POST /api/rag/rebuild.
//   5. Login as studentA → ask "when is the final exam?" → expect the new
//      announcement chunk to appear (with title/body inside).
//   6. Login as studentB → same question → expect the GROUP_A chunk to be
//      filtered out (permission filter still works).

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

const KEYS = {
  professor: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  studentA:  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  studentB:  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
};

const localChain = defineChain({
  id: CHAIN_ID,
  name: "localhost",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const publicClient = createPublicClient({ chain: localChain, transport: http(RPC) });

async function call(path, opts = {}) {
  const headers = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  const r = await fetch(BACKEND + path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}

async function login(pk) {
  const account = privateKeyToAccount(pk);
  const n = await call("/api/auth/nonce", { method: "POST", body: { address: account.address } });
  const sig = await account.signMessage({ message: n.body.message });
  const v = await call("/api/auth/verify", {
    method: "POST",
    body: { address: account.address, signature: sig, message: n.body.message },
  });
  return { account, ...v.body };
}

const results = [];
const ok = (n) => { results.push({ n, p: true }); console.log("  PASS " + n); };
const fail = (n, why) => { results.push({ n, p: false, why }); console.log("  FAIL " + n + " → " + why); };
async function step(name, fn) {
  try { await fn(); ok(name); } catch (err) { fail(name, err.message); }
}
function assertEq(a, b, msg) { if (a !== b) throw new Error(msg + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }
function assertTrue(c, msg) { if (!c) throw new Error(msg); }

console.log("════════════════════════════════════════════════════════");
console.log(" RAG content fix — acceptance smoke");
console.log("════════════════════════════════════════════════════════\n");

// 1. Publish announcement
const prof = await login(KEYS.professor);
console.log("[1/5] professor logged in (" + prof.role + ")");

let publishResp;
await step("POST /api/announcement returns tx + contentHash", async () => {
  const r = await call("/api/announcement", {
    method: "POST",
    token: prof.token,
    body: {
      title: "Final exam",
      body: "The final exam is on May 30 at 10:00 in room A102.",
      groupId: keccak256(toBytes("GROUP_A")),
      category: "EXAM",
    },
  });
  assertEq(r.status, 200, "status");
  assertTrue(/^0x[0-9a-fA-F]{64}$/.test(r.body.contentHash), "hash format");
  publishResp = r.body;
});

// 2. Broadcast tx as professor's wallet
console.log("\n[2/5] broadcasting publish() on-chain…");
let publishedId;
await step("publish() tx broadcasts and confirms", async () => {
  const wallet = createWalletClient({
    account: prof.account, chain: localChain, transport: http(RPC),
  });
  const data = encodeFunctionData({
    abi: publishResp.tx.abi,
    functionName: publishResp.tx.functionName,
    args: publishResp.tx.args,
  });
  const txHash = await wallet.sendTransaction({ to: publishResp.tx.to, data });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  assertEq(receipt.status, "success", "receipt");

  // Read totalAnnouncements to discover the new id
  const total = await publicClient.readContract({
    address: publishResp.tx.to,
    abi: [{
      type: "function", name: "totalAnnouncements", stateMutability: "view",
      inputs: [], outputs: [{ type: "uint256" }],
    }],
    functionName: "totalAnnouncements",
  });
  publishedId = total.toString();
  console.log("       new announcement id = " + publishedId);
});

// 3. Rebuild RAG
console.log("\n[3/5] rebuilding RAG index…");
let rebuildStats;
await step("POST /api/rag/rebuild returns updated stats", async () => {
  const r = await call("/api/rag/rebuild", { method: "POST", token: prof.token });
  assertEq(r.status, 200, "status");
  assertEq(r.body.ok, true, "ok flag");
  rebuildStats = r.body.stats;
  console.log("       chunks=" + rebuildStats.totalChunks + " (announcements=" + rebuildStats.byType.announcement + ", documents=" + rebuildStats.byType.document + ")");
});

await step("GET /api/chat/status reports the new chunk", async () => {
  const r = await call("/api/chat/status", { token: prof.token });
  assertEq(r.status, 200, "status");
  // 2 seeded + 1 freshly published = 3 announcements
  assertTrue(r.body.byType.announcement >= 3, "announcement count >= 3");
});

// 4. Student A asks
console.log("\n[4/5] studentA asks 'when is the final exam?'");
const a = await login(KEYS.studentA);
let aResp;
await step("studentA retrieves the new GROUP_A announcement (with title/body)", async () => {
  const r = await call("/api/chat", {
    method: "POST",
    token: a.token,
    body: { question: "when is the final exam?" },
  });
  aResp = r.body;
  assertEq(r.status, 200, "status");
  const ids = (aResp.chunks || []).map((c) => c.id);
  assertTrue(
    ids.includes("announcement:" + publishedId),
    "expected announcement:" + publishedId + " in chunks; got " + ids.join(",")
  );
  // The chunk text should contain the title/body the professor just posted.
  const newChunk = aResp.chunks.find((c) => c.id === "announcement:" + publishedId);
  const haystack = (newChunk?.snippet || "").toLowerCase();
  assertTrue(
    haystack.includes("final exam") || haystack.includes("may 30"),
    "chunk snippet must contain title/body — got: " + haystack.slice(0, 120)
  );
});

console.log("\n  — studentA answer:");
console.log(("  " + (aResp.answer || "")).split("\n").join("\n  "));
console.log("  — citations: " + JSON.stringify(aResp.citations));

// 5. Student B asks the same — must NOT see GROUP_A
console.log("\n[5/5] studentB asks the same question (must NOT see GROUP_A)");
const b = await login(KEYS.studentB);
let bResp;
await step("studentB does NOT retrieve announcement:" + publishedId + " (permission filter)", async () => {
  const r = await call("/api/chat", {
    method: "POST",
    token: b.token,
    body: { question: "when is the final exam?" },
  });
  bResp = r.body;
  assertEq(r.status, 200, "status");
  const ids = (bResp.chunks || []).map((c) => c.id);
  assertTrue(
    !ids.includes("announcement:" + publishedId),
    "GROUP_A leak to studentB! chunks=" + ids.join(",")
  );
});

console.log("\n  — studentB answer:");
console.log(("  " + (bResp.answer || "")).split("\n").join("\n  "));
console.log("  — chunks: " + (bResp.chunks || []).map((c) => c.id).join(", "));

// summary
const passed = results.filter((r) => r.p).length;
const failed = results.filter((r) => !r.p).length;
console.log("\n════════════════════════════════════════════════════════");
console.log(" Result: " + passed + " passed, " + failed + " failed");
console.log("════════════════════════════════════════════════════════");
if (failed > 0) process.exit(1);
