// Phase 21D smoke: wallet-to-Telegram linking without changing .env.
//
// Requires a running backend with TELEGRAM_BOT_SECRET or TELEGRAM_DEMO_SECRET
// set to the same value in this process. It links a synthetic Telegram user
// to studentA, checks /api/chat, unlinks, then links the same Telegram user
// to studentB and confirms GROUP_A content is not visible.

import "dotenv/config";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  toBytes,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const BACKEND = process.env.BACKEND_URL || "http://127.0.0.1:3001";
const RPC = process.env.RPC_URL || "http://127.0.0.1:8545";
const CHAIN_ID = Number(process.env.CHAIN_ID || 31337);
const SECRET =
  usableSecret(process.env.TELEGRAM_BOT_SECRET) ||
  usableSecret(process.env.TELEGRAM_DEMO_SECRET);

const TELEGRAM_ID = "user:phase21d-smoke";
const FINAL_EXAM = "The final exam is on May 30 at 10:00 in room A102.";

const KEYS = {
  professor: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  studentA: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  studentB: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
};

const localChain = defineChain({
  id: CHAIN_ID,
  name: "local",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const publicClient = createPublicClient({
  chain: localChain,
  transport: http(RPC),
});

const results = [];
function ok(name) {
  results.push({ name, ok: true });
  console.log("  PASS " + name);
}
function fail(name, err) {
  results.push({ name, ok: false, err: err.message });
  console.log("  FAIL " + name + " -> " + err.message);
}
async function step(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (err) {
    fail(name, err);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
function usableSecret(secret) {
  if (
    !secret ||
    secret === "replace-me" ||
    secret === "replace-with-a-long-random-string" ||
    secret === "replace-me-with-a-long-random-string"
  ) {
    return "";
  }
  return secret;
}
function linkMessage(address, code) {
  return (
    "Link Telegram account to wallet " +
    address +
    " for Decentralised Academic Assistant. Code: " +
    code
  );
}
async function call(path, opts = {}) {
  const headers = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  if (opts.secret) headers["x-telegram-bot-secret"] = opts.secret;
  const r = await fetch(BACKEND + path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}
async function linkWallet(pk) {
  const account = privateKeyToAccount(pk);
  const prepare = await call("/api/telegram/link/prepare", {
    method: "POST",
    secret: SECRET,
    body: { telegramId: TELEGRAM_ID },
  });
  assert(prepare.status === 200, "prepare status " + prepare.status);
  const address = getAddress(account.address);
  const message = linkMessage(address, prepare.body.code);
  const signature = await account.signMessage({ message });
  const verify = await call("/api/telegram/link/verify", {
    method: "POST",
    body: { code: prepare.body.code, address, message, signature },
  });
  assert(verify.status === 200, "verify status " + verify.status);
  return verify.body;
}
async function siweLogin(pk) {
  const account = privateKeyToAccount(pk);
  const n = await call("/api/auth/nonce", {
    method: "POST",
    body: { address: account.address },
  });
  assert(n.status === 200, "nonce status " + n.status);
  const signature = await account.signMessage({ message: n.body.message });
  const v = await call("/api/auth/verify", {
    method: "POST",
    body: {
      address: account.address,
      signature,
      message: n.body.message,
    },
  });
  assert(v.status === 200, "verify status " + v.status);
  return { account, ...v.body };
}
async function publishFinalExam() {
  const prof = await siweLogin(KEYS.professor);
  const r = await call("/api/announcement", {
    method: "POST",
    token: prof.token,
    body: {
      title: "Final exam",
      body: FINAL_EXAM,
      groupId: keccak256(toBytes("GROUP_A")),
      category: "EXAM",
    },
  });
  assert(r.status === 200, "publish prepare status " + r.status);

  const wallet = createWalletClient({
    account: prof.account,
    chain: localChain,
    transport: http(RPC),
  });
  const data = encodeFunctionData({
    abi: r.body.tx.abi,
    functionName: r.body.tx.functionName,
    args: r.body.tx.args,
  });
  const txHash = await wallet.sendTransaction({ to: r.body.tx.to, data });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  assert(receipt.status === "success", "publish tx failed");

  const rebuild = await call("/api/rag/rebuild", {
    method: "POST",
    token: prof.token,
  });
  assert(rebuild.status === 200, "rebuild status " + rebuild.status);
}
async function linkedSession() {
  const r = await call("/api/auth/telegram-linked-session", {
    method: "POST",
    secret: SECRET,
    body: { telegramId: TELEGRAM_ID },
  });
  assert(r.status === 200, "linked-session status " + r.status);
  return r.body;
}
async function chat(token) {
  const r = await call("/api/chat", {
    method: "POST",
    token,
    body: { question: "when is the final exam?" },
  });
  assert(r.status === 200, "chat status " + r.status);
  return r.body;
}

console.log("Phase 21D smoke - Telegram wallet linking");
if (!SECRET) {
  console.log("  FAIL config -> TELEGRAM_BOT_SECRET/TELEGRAM_DEMO_SECRET is not set");
  process.exit(1);
}

let examSource = "";

await step("professor publishes GROUP_A final exam and rebuilds RAG", async () => {
  await publishFinalExam();
});

await step("link synthetic Telegram user to studentA", async () => {
  const linked = await linkWallet(KEYS.studentA);
  assert(linked.role === "STUDENT", "role " + linked.role);
  assert(linked.groupId && linked.groupId !== "0x" + "0".repeat(64), "group missing");
});

await step("studentA linked /chat can see GROUP_A final exam if present", async () => {
  const s = await linkedSession();
  const r = await chat(s.token);
  assert(r.displayAnswer === FINAL_EXAM, "answer " + JSON.stringify(r.displayAnswer));
  examSource = r.displaySources?.[0] || "";
  assert(/^\[announcement:\d+\]$/.test(examSource), "source " + examSource);
  console.log("       " + r.displayAnswer + " " + examSource);
});

await step("unlink synthetic Telegram user", async () => {
  const r = await call("/api/telegram/link/unlink", {
    method: "POST",
    secret: SECRET,
    body: { telegramId: TELEGRAM_ID },
  });
  assert(r.status === 200, "unlink status " + r.status);
  assert(r.body.removed === true, "removed false");
});

await step("link same Telegram user to studentB", async () => {
  const linked = await linkWallet(KEYS.studentB);
  assert(linked.role === "STUDENT", "role " + linked.role);
});

await step("studentB linked /chat does not see GROUP_A final exam", async () => {
  const s = await linkedSession();
  const r = await chat(s.token);
  assert(r.displayAnswer !== FINAL_EXAM, "GROUP_A final exam leaked");
  assert(!(r.displaySources || []).includes(examSource), "GROUP_A source leaked");
  assert(!JSON.stringify(r).includes(FINAL_EXAM), "May 30 answer leaked");
});

const failed = results.filter((r) => !r.ok);
console.log("\nResult: " + (results.length - failed.length) + " passed, " + failed.length + " failed");
if (failed.length) process.exit(1);
