// One-shot end-to-end test of POST /api/auth/verify against three roles:
// the deployer (admin), the seeded professor, and seeded student A.
// Run with:  node scripts/verify-test.mjs

import { privateKeyToAccount } from "viem/accounts";

const BACKEND = "http://127.0.0.1:3001";

// Hardhat deterministic accounts (same ones the deploy + seed scripts use).
const ACCOUNTS = [
  { label: "admin    ", pk: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" },
  { label: "professor", pk: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" },
  { label: "studentA ", pk: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" },
];

for (const a of ACCOUNTS) {
  const account = privateKeyToAccount(a.pk);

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
  console.log(
    `${a.label}  ${account.address}  status=${verifyResp.status}  role=${v.role}  groupId=${v.groupId?.slice(0, 10)}...`
  );
}
