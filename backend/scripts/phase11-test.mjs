// Phase 11 smoke test — logs in and queries the RAG status endpoints.
import { privateKeyToAccount } from "viem/accounts";

const BACKEND = "http://127.0.0.1:3001";
const STUDENT_A_PK =
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";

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
  return await (
    await fetch(`${BACKEND}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: account.address, signature, message }),
    })
  ).json();
}

const v = await login(STUDENT_A_PK);
console.log(`logged in role=${v.role}`);

const stat = await fetch(`${BACKEND}/api/chat/status`, {
  headers: { Authorization: `Bearer ${v.token}` },
}).then((r) => r.json());
console.log("\nGET /api/chat/status =");
console.log(JSON.stringify(stat, null, 2));

const chat = await fetch(`${BACKEND}/api/chat`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${v.token}`,
  },
  body: JSON.stringify({ question: "What lab events have been announced?" }),
}).then((r) => r.json());
console.log("\nPOST /api/chat =");
console.log(JSON.stringify(chat, null, 2));
