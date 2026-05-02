// Shared test fixtures: keccak256 role/group constants, a one-shot
// deployment helper for all four contracts, and a few sample inputs.

import { network } from "hardhat";
import { keccak256, toBytes } from "viem";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;
export const ZERO_ADDRESS =
  "0x0000000000000000000000000000000000000000" as const;

export const ROLES = {
  ADMIN_ROLE: keccak256(toBytes("ADMIN_ROLE")),
  PROFESSOR_ROLE: keccak256(toBytes("PROFESSOR_ROLE")),
  STUDENT_ROLE: keccak256(toBytes("STUDENT_ROLE")),
} as const;

export const GROUPS = {
  A: keccak256(toBytes("GROUP_A")),
  B: keccak256(toBytes("GROUP_B")),
  BROADCAST: ZERO_BYTES32,
} as const;

export const CATEGORY_EXAM = keccak256(toBytes("EXAM"));
export const SIGNATURE_BYTES = "0xdeadbeef" as `0x${string}`;

/** keccak256 of a UTF-8 string — used for content hashes in tests. */
export const hashOf = (s: string) => keccak256(toBytes(s));

// ---------------------------------------------------------------------------
// One-shot deployment of the four mandatory contracts
// ---------------------------------------------------------------------------

export async function deployAll() {
  const connection = await network.connect();
  const { viem } = connection;

  const wallets = await viem.getWalletClients();
  const [admin, professor, professorB, studentA, studentB, nonStudent] = wallets;

  const roleManager = await viem.deployContract("RoleManager", [
    admin.account.address,
  ]);

  const announcementLog = await viem.deployContract("AnnouncementLog", [
    roleManager.address,
  ]);

  const documentRegistry = await viem.deployContract("DocumentRegistry", [
    roleManager.address,
  ]);

  const acknowledgmentLog = await viem.deployContract("AcknowledgmentLog", [
    roleManager.address,
    announcementLog.address,
  ]);

  return {
    connection,
    wallets: { admin, professor, professorB, studentA, studentB, nonStudent },
    contracts: {
      roleManager,
      announcementLog,
      documentRegistry,
      acknowledgmentLog,
    },
  };
}

// ---------------------------------------------------------------------------
// Tiny convenience helpers for test bootstrapping
// ---------------------------------------------------------------------------

export async function makeProfessor(
  env: Awaited<ReturnType<typeof deployAll>>,
  who: { account: { address: `0x${string}` } }
) {
  await env.contracts.roleManager.write.grantProfessor([who.account.address], {
    account: env.wallets.admin.account,
  });
}

export async function enrollStudent(
  env: Awaited<ReturnType<typeof deployAll>>,
  who: { account: { address: `0x${string}` } },
  groupId: `0x${string}`
) {
  await env.contracts.roleManager.write.grantStudent(
    [who.account.address, groupId],
    { account: env.wallets.admin.account }
  );
}
