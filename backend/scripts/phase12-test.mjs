// Phase 12 smoke test — exercises the four required RAG cases.
import { privateKeyToAccount } from "viem/accounts";

const BACKEND = "http://127.0.0.1:3001";

const KEYS = {
  professor: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  studentA:  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  studentB:  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
};

async function login(pk) {
  const account = privateKeyToAccount(pk);
  const { message } = await (
    await fetch(`${BACKEND}/api/auth/nonce`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: account.address }),
    })
  ).json();
  const signature = await account.signMessage({ message });
  const v = await (
    await fetch(`${BACKEND}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: account.address, signature, message }),
    })
  ).json();
  return v;
}

async function ask(token, question) {
  const r = await fetch(`${BACKEND}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ question }),
  });
  return { status: r.status, body: await r.json() };
}

function summary(label, response) {
  console.log(`\n── ${label}  status=${response.status}  retrieved=${response.body.retrievedChunks ?? 0}`);
  if (response.body.citations) {
    console.log("citations:", response.body.citations);
  }
  if (response.body.chunks) {
    for (const c of response.body.chunks) {
      console.log(`  - ${c.id} score=${c.score} group=${c.groupId.slice(0, 12)}…`);
    }
  }
  if (response.body.answer) {
    console.log("answer:", response.body.answer.slice(0, 200).replace(/\n/g, " | "));
  } else if (response.body.error) {
    console.log("error:", response.body.error);
  }
}

// 1. Professor asks "syllabus" — should retrieve the document.
const prof = await login(KEYS.professor);
summary(
  "professor: 'syllabus'",
  await ask(prof.token, "What syllabus has been published?")
);

// 2. studentA asks about the lab cancellation — should get the GROUP_A announcement.
const a = await login(KEYS.studentA);
summary(
  "studentA: 'lab cancelled?'",
  await ask(a.token, "Has the lab been cancelled this week?")
);

// 3. studentB asks the same question — must NOT get the GROUP_A announcement.
const b = await login(KEYS.studentB);
summary(
  "studentB: 'lab cancelled?' (must NOT see GROUP_A)",
  await ask(b.token, "Has the lab been cancelled this week?")
);

// 4. No auth — must be 401.
summary(
  "no auth (must be 401)",
  await ask(null, "Has the lab been cancelled?")
);

// Bonus: studentB asking about the broadcast should still work.
summary(
  "studentB: 'welcome semester' (broadcast visible)",
  await ask(b.token, "When does the semester start?")
);

// Bonus: empty question → 400.
summary(
  "empty question (must be 400)",
  await ask(a.token, "   ")
);
