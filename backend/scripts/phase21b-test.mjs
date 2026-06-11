// Phase 21B smoke — exercises the same REST path the Telegram bot now uses.
//
// Steps:
//   1. Professor logs in via SIWE, publishes a GROUP_A "Final exam" announcement,
//      broadcasts the publish() tx via viem, calls /api/rag/rebuild.
//   2. Bot's perspective (studentA): POST /api/auth/telegram-demo-session,
//      then /api/announcements + /api/chat with the bearer token. Confirms
//      the answer surfaces the published title/body and cites announcement:#.
//   3. Caller flips TELEGRAM_DEMO_ADDRESS → studentB by re-fetching a fresh
//      session (the backend would need to be restarted with a new env to make
//      the demo-session endpoint return studentB; for this smoke we simulate
//      that by directly using the existing /api/auth SIWE flow as studentB
//      and confirming the same /api/chat question does NOT leak the GROUP_A
//      announcement). This exactly mirrors what the prof will see if they
//      restart the bot with TELEGRAM_DEMO_ADDRESS=studentB.

import {
  createPublicClient,
  createWalletClient,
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
const SECRET = "phase21b-test-secret";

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

const results = [];
const ok = (n) => { results.push({ n, p: true });  console.log("  PASS " + n); };
const fail = (n, why) => { results.push({ n, p: false, why }); console.log("  FAIL " + n + " → " + why); };
async function step(name, fn) {
  try { await fn(); ok(name); } catch (err) { fail(name, err.message); }
}
function assertEq(a, b, msg) { if (a !== b) throw new Error(msg + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }
function assertTrue(c, msg) { if (!c) throw new Error(msg); }

async function call(path, opts = {}) {
  const headers = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  if (opts.demoSecret) headers["x-telegram-demo-secret"] = opts.demoSecret;
  const r = await fetch(BACKEND + path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, body: json };
}

async function siweLogin(pk) {
  const account = privateKeyToAccount(pk);
  const n = await call("/api/auth/nonce", { method: "POST", body: { address: account.address } });
  const sig = await account.signMessage({ message: n.body.message });
  const v = await call("/api/auth/verify", {
    method: "POST",
    body: { address: account.address, signature: sig, message: n.body.message },
  });
  return { account, ...v.body };
}

console.log("════════════════════════════════════════════════════════");
console.log(" Phase 21B smoke — Telegram bot uses the same REST API");
console.log("════════════════════════════════════════════════════════\n");

// 1. Demo-session endpoint gating
console.log("[1/4] /api/auth/telegram-demo-session gating");
await step("missing secret → 401", async () => {
  const r = await call("/api/auth/telegram-demo-session", { method: "POST" });
  assertEq(r.status, 401, "status");
});
await step("wrong secret → 401", async () => {
  const r = await call("/api/auth/telegram-demo-session", {
    method: "POST",
    demoSecret: "wrong",
  });
  assertEq(r.status, 401, "status");
});
let demoToken;
let demoIdentity;
await step("correct secret → 200 with token", async () => {
  const r = await call("/api/auth/telegram-demo-session", {
    method: "POST",
    demoSecret: SECRET,
  });
  assertEq(r.status, 200, "status");
  assertTrue(typeof r.body.token === "string" && r.body.token.length > 32, "token format");
  assertEq(r.body.role, "STUDENT", "role");
  assertEq(
    r.body.address.toLowerCase(),
    "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC".toLowerCase(),
    "address"
  );
  demoToken = r.body.token;
  demoIdentity = r.body;
  console.log("       token = " + demoToken.slice(0, 16) + "…  role=" + r.body.role);
});

// 2. Professor publishes "Final exam" via the same REST + viem broadcast,
//    triggers a rag rebuild.
console.log("\n[2/4] professor publishes GROUP_A 'Final exam'");
const prof = await siweLogin(KEYS.professor);
let publishedId;
await step("professor publishes via REST + on-chain tx + rebuild", async () => {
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
  assertEq(r.status, 200, "publish prepare");

  const wallet = createWalletClient({
    account: prof.account, chain: localChain, transport: http(RPC),
  });
  const data = encodeFunctionData({
    abi: r.body.tx.abi,
    functionName: r.body.tx.functionName,
    args: r.body.tx.args,
  });
  const txHash = await wallet.sendTransaction({ to: r.body.tx.to, data });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  assertEq(receipt.status, "success", "receipt");

  const total = await publicClient.readContract({
    address: r.body.tx.to,
    abi: [{ type: "function", name: "totalAnnouncements", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }],
    functionName: "totalAnnouncements",
  });
  publishedId = total.toString();

  const rebuild = await call("/api/rag/rebuild", { method: "POST", token: prof.token });
  assertEq(rebuild.status, 200, "rebuild status");
  assertEq(rebuild.body.ok, true, "rebuild ok");
  console.log("       new announcement id = " + publishedId);
});

// 3. Bot-as-studentA via demo session: hit /api/announcements + /api/chat
console.log("\n[3/4] Bot (demo session = studentA) hits REST endpoints");
await step("GET /api/announcements with demo token includes the new announcement", async () => {
  const r = await call("/api/announcements", { token: demoToken });
  assertEq(r.status, 200, "status");
  const ids = r.body.announcements.map((a) => a.id);
  assertTrue(ids.includes(publishedId), "expected announcement id " + publishedId + " in " + ids.join(","));
});
await step("POST /api/chat with demo token answers from the new announcement", async () => {
  const r = await call("/api/chat", {
    method: "POST",
    token: demoToken,
    body: { question: "when is the final exam?" },
  });
  assertEq(r.status, 200, "status");
  const ids = (r.body.chunks || []).map((c) => c.id);
  assertTrue(
    ids.includes("announcement:" + publishedId),
    "expected announcement:" + publishedId + " in chunks: " + ids.join(",")
  );
  const newChunk = r.body.chunks.find((c) => c.id === "announcement:" + publishedId);
  const haystack = (newChunk?.snippet || "").toLowerCase();
  assertTrue(
    haystack.includes("final exam") || haystack.includes("may 30"),
    "snippet must contain title/body"
  );
  console.log("       answer: " + r.body.answer.split("\n")[0]);
  console.log("       citations: " + JSON.stringify(r.body.citations));
});

// 4. studentB role-restriction check via SIWE login (mimics restarting the
//    bot with TELEGRAM_DEMO_ADDRESS=studentB and re-minting a session).
console.log("\n[4/4] studentB simulation — must NOT see GROUP_A");
const b = await siweLogin(KEYS.studentB);
await step("studentB chat — GROUP_A 'Final exam' is NOT retrieved", async () => {
  const r = await call("/api/chat", {
    method: "POST",
    token: b.token,
    body: { question: "when is the final exam?" },
  });
  assertEq(r.status, 200, "status");
  const ids = (r.body.chunks || []).map((c) => c.id);
  assertTrue(
    !ids.includes("announcement:" + publishedId),
    "GROUP_A leaked to studentB! chunks=" + ids.join(",")
  );
});

const passed = results.filter((r) => r.p).length;
const failed = results.filter((r) => !r.p).length;
console.log("\n════════════════════════════════════════════════════════");
console.log(" Result: " + passed + " passed, " + failed + " failed");
console.log("════════════════════════════════════════════════════════");
if (failed > 0) process.exit(1);
