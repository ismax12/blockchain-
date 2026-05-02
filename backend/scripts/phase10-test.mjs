// Phase 10 smoke test — exercises every mandatory REST endpoint end-to-end.
// Logs in as professor + student via SIWE, then walks through all six routes.
// Run with:  node scripts/phase10-test.mjs

import { privateKeyToAccount } from "viem/accounts";

const BACKEND = "http://127.0.0.1:3001";

const PROFESSOR_PK =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const STUDENT_A_PK =
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";

async function loginAs(privateKey) {
  const account = privateKeyToAccount(privateKey);

  const nonceResp = await fetch(`${BACKEND}/api/auth/nonce`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address }),
  });
  const { message } = await nonceResp.json();
  const signature = await account.signMessage({ message });

  const verifyResp = await fetch(`${BACKEND}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address, signature, message }),
  });
  const v = await verifyResp.json();
  return { account, token: v.token, role: v.role, groupId: v.groupId };
}

function show(label, body) {
  console.log(`\n── ${label}`);
  console.log(JSON.stringify(body, null, 2));
}

const prof = await loginAs(PROFESSOR_PK);
console.log(`professor logged in   role=${prof.role}  addr=${prof.account.address}`);

// 1. GET /api/announcements (as professor → see all)
{
  const r = await fetch(`${BACKEND}/api/announcements`, {
    headers: { Authorization: `Bearer ${prof.token}` },
  });
  show("GET /api/announcements (professor)", await r.json());
}

// 2. POST /api/announcement (professor publishes)
{
  const r = await fetch(`${BACKEND}/api/announcement`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${prof.token}`,
    },
    body: JSON.stringify({
      title: "Phase 10 demo announcement",
      body: "Hello from the Phase 10 smoke test.",
      category: "GENERAL",
    }),
  });
  show("POST /api/announcement (professor)", await r.json());
}

// 3. POST /api/document (professor registers a doc, base64 path)
{
  const fakeFile = Buffer.from("CS-401 Phase 10 demo syllabus").toString(
    "base64"
  );
  const r = await fetch(`${BACKEND}/api/document`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${prof.token}`,
    },
    body: JSON.stringify({
      title: "CS-401 Phase 10 syllabus",
      uri: "ipfs://Qm.../syllabus.pdf",
      base64: fakeFile,
    }),
  });
  show("POST /api/document (professor, base64 → sha256)", await r.json());
}

// 4. GET /api/verify/:id  (use seeded announcement #1, with both correct + bad hash)
const correctHash =
  "0x4fff816794df24526f6339b622ac05ea3fc9c6824d01dc2b04bf6d35809eec76";
const badHash =
  "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
{
  const r1 = await fetch(`${BACKEND}/api/verify/1?hash=${correctHash}`);
  show("GET /api/verify/1?hash=<correct>", await r1.json());
  const r2 = await fetch(`${BACKEND}/api/verify/1?hash=${badHash}`);
  show("GET /api/verify/1?hash=<tampered>", await r2.json());
}

// 5. POST /api/acknowledge/:id  (login as studentA, sign, hit endpoint)
const studentA = await loginAs(STUDENT_A_PK);
console.log(
  `\nstudentA logged in    role=${studentA.role}  group=${studentA.groupId.slice(0, 10)}...`
);
{
  // Build the EIP-191 signature the student would send to acknowledge announcement #1.
  const ackMessage = `I acknowledge announcement #1`;
  const ackSig = await studentA.account.signMessage({ message: ackMessage });
  const r = await fetch(`${BACKEND}/api/acknowledge/1`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${studentA.token}`,
    },
    body: JSON.stringify({ signature: ackSig }),
  });
  show("POST /api/acknowledge/1 (studentA)", await r.json());
}

// 6. POST /api/chat  (placeholder, must exist)
{
  const r = await fetch(`${BACKEND}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${studentA.token}`,
    },
    body: JSON.stringify({ question: "What is due this week?" }),
  });
  show(`POST /api/chat (status=${r.status})`, await r.json());
}

// Bonus: confirm role gating — student trying to publish must be 403.
{
  const r = await fetch(`${BACKEND}/api/announcement`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${studentA.token}`,
    },
    body: JSON.stringify({ title: "nope", body: "nope" }),
  });
  show(`POST /api/announcement as student (status=${r.status})`, await r.json());
}
