// Loads the most recent deployment from contracts/deployments/<networkName>.json
// and populates the chain with realistic demo data:
//   - 1 professor
//   - 2 students in different groups
//   - 1 group-specific announcement
//   - 1 broadcast announcement
//   - 1 registered document

import { network } from "hardhat";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256, sha256, toBytes } from "viem";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEPLOYMENTS_DIR = join(__dirname, "..", "deployments");

const GROUP_A = keccak256(toBytes("GROUP_A"));
const GROUP_B = keccak256(toBytes("GROUP_B"));
const BROADCAST =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;
const CATEGORY_GENERAL = keccak256(toBytes("GENERAL"));
const CATEGORY_EXAM = keccak256(toBytes("EXAM"));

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

  // Bind to the already-deployed contracts.
  const roleManager = await viem.getContractAt(
    "RoleManager",
    deployment.contracts.RoleManager
  );
  const announcementLog = await viem.getContractAt(
    "AnnouncementLog",
    deployment.contracts.AnnouncementLog
  );
  const documentRegistry = await viem.getContractAt(
    "DocumentRegistry",
    deployment.contracts.DocumentRegistry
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

  // 3. Professor publishes a Group-A-only announcement.
  const groupAnnouncement = {
    title: "Lab cancelled this Friday",
    body: "Friday's networking lab is cancelled; the makeup session is the following Wednesday.",
  };
  const groupContentHash = keccak256(toBytes(JSON.stringify(groupAnnouncement)));
  const groupUri = "ipfs://Qm.../lab-cancel.json";
  await announcementLog.write.publish(
    [groupContentHash, groupUri, GROUP_A, CATEGORY_GENERAL],
    { account: professor.account }
  );
  console.log(` ✔ published GROUP_A announcement (id=1)`);

  // 4. Professor publishes a broadcast announcement.
  const broadcastAnnouncement = {
    title: "Welcome to the semester",
    body: "Office hours start next Monday. Course outline attached.",
  };
  const broadcastContentHash = keccak256(
    toBytes(JSON.stringify(broadcastAnnouncement))
  );
  const broadcastUri = "ipfs://Qm.../welcome.json";
  await announcementLog.write.publish(
    [broadcastContentHash, broadcastUri, BROADCAST, CATEGORY_GENERAL],
    { account: professor.account }
  );
  console.log(` ✔ published BROADCAST announcement (id=2)`);

  // 5. Professor registers a document (SHA-256 of a fake syllabus payload).
  const syllabusBytes = toBytes(
    "CS-401 Syllabus v1\nMidterm: week 7\nFinal: week 14"
  );
  const documentHash = sha256(syllabusBytes);
  await documentRegistry.write.register(
    [documentHash, "CS-401 Syllabus", "ipfs://Qm.../syllabus.pdf"],
    { account: professor.account }
  );
  console.log(` ✔ registered document       (sha256=${documentHash})`);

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
  console.log(` BROADCAST = ${BROADCAST}`);
  console.log("");
  console.log(` announcement #1 → GROUP_A   contentHash=${groupContentHash}`);
  console.log(` announcement #2 → BROADCAST contentHash=${broadcastContentHash}`);
  console.log(` document        → sha256   =${documentHash}`);
  console.log("─────────────────────────────────────────────");
}

await main();
