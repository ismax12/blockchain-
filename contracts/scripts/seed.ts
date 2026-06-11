// Loads the most recent deployment from contracts/deployments/<networkName>.json
// and seeds ONLY the demo identities and permissions required by the brief:
//   - admin (already holds ADMIN_ROLE from deploy)
//   - 1 professor (PROFESSOR_ROLE)
//   - studentA enrolled in GROUP_A
//   - studentB enrolled in GROUP_B
//
// No announcements or documents are published here. The professor publishes
// announcements from the dashboard during the demo, so a freshly seeded chain
// starts with empty student feeds.

import { network } from "hardhat";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256, toBytes } from "viem";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEPLOYMENTS_DIR = join(__dirname, "..", "deployments");

const GROUP_A = keccak256(toBytes("GROUP_A"));
const GROUP_B = keccak256(toBytes("GROUP_B"));

async function main() {
  const connection = await network.connect();
  const { viem, networkName } = connection;

  // Load deployed addresses from the JSON written by deploy.ts.
  const deploymentPath = join(DEPLOYMENTS_DIR, `${networkName}.json`);
  const deployment = JSON.parse(readFileSync(deploymentPath, "utf-8")) as {
    network: string;
    chainId: number;
    deployer: `0x${string}`;
    contracts: {
      RoleManager: `0x${string}`;
      AnnouncementLog: `0x${string}`;
      DocumentRegistry: `0x${string}`;
      AcknowledgmentLog: `0x${string}`;
    };
  };

  const wallets = await viem.getWalletClients();
  const [admin, professor, studentA, studentB] = wallets;

  // Bind to the already-deployed RoleManager (the only contract the seed
  // touches now — roles and groups only).
  const roleManager = await viem.getContractAt(
    "RoleManager",
    deployment.contracts.RoleManager
  );

  console.log("─────────────────────────────────────────────");
  console.log(" Decentralised Academic Assistant — seed");
  console.log("─────────────────────────────────────────────");
  console.log(` Network: ${networkName}`);
  console.log("");

  // 1. Admin grants PROFESSOR_ROLE.
  await roleManager.write.grantProfessor([professor.account.address], {
    account: admin.account,
  });
  console.log(` ✔ granted PROFESSOR_ROLE → ${professor.account.address}`);

  // 2. Professor enrolls two students in different groups.
  await roleManager.write.grantStudent(
    [studentA.account.address, GROUP_A],
    { account: professor.account }
  );
  console.log(
    ` ✔ enrolled studentA          → ${studentA.account.address}  (GROUP_A)`
  );
  await roleManager.write.grantStudent(
    [studentB.account.address, GROUP_B],
    { account: professor.account }
  );
  console.log(
    ` ✔ enrolled studentB          → ${studentB.account.address}  (GROUP_B)`
  );

  // ─────────────────────────────────────────────
  // Demo summary
  // ─────────────────────────────────────────────
  console.log("");
  console.log(" Demo summary");
  console.log(" ────────────");
  console.log(` admin    : ${admin.account.address}`);
  console.log(` professor: ${professor.account.address}`);
  console.log(` studentA : ${studentA.account.address}  (group GROUP_A)`);
  console.log(` studentB : ${studentB.account.address}  (group GROUP_B)`);
  console.log("");
  console.log(` GROUP_A   = ${GROUP_A}`);
  console.log(` GROUP_B   = ${GROUP_B}`);
  console.log("");
  console.log(" No announcements or documents seeded — publish from the");
  console.log(" professor dashboard during the demo.");
  console.log("─────────────────────────────────────────────");
}

await main();
