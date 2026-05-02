// Deploys the four mandatory contracts in dependency order, prints every
// address, and saves them to contracts/deployments/<networkName>.json so
// the seed script (and the backend later) can pick them up automatically.

import { network } from "hardhat";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEPLOYMENTS_DIR = join(__dirname, "..", "deployments");

async function main() {
  const connection = await network.connect();
  const { viem, networkName } = connection;

  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  console.log("─────────────────────────────────────────────");
  console.log(" Decentralised Academic Assistant — deploy");
  console.log("─────────────────────────────────────────────");
  console.log(` Network : ${networkName}`);
  console.log(` ChainId : ${chainId}`);
  console.log(` Deployer: ${deployer.account.address}`);
  console.log("");

  // 1. RoleManager
  const roleManager = await viem.deployContract("RoleManager", [
    deployer.account.address,
  ]);
  console.log(` ✔ RoleManager       deployed at ${roleManager.address}`);

  // 2. AnnouncementLog (depends on RoleManager)
  const announcementLog = await viem.deployContract("AnnouncementLog", [
    roleManager.address,
  ]);
  console.log(` ✔ AnnouncementLog   deployed at ${announcementLog.address}`);

  // 3. DocumentRegistry (depends on RoleManager)
  const documentRegistry = await viem.deployContract("DocumentRegistry", [
    roleManager.address,
  ]);
  console.log(` ✔ DocumentRegistry  deployed at ${documentRegistry.address}`);

  // 4. AcknowledgmentLog (depends on both above)
  const acknowledgmentLog = await viem.deployContract("AcknowledgmentLog", [
    roleManager.address,
    announcementLog.address,
  ]);
  console.log(` ✔ AcknowledgmentLog deployed at ${acknowledgmentLog.address}`);

  // Persist addresses for downstream scripts (seed, backend).
  mkdirSync(DEPLOYMENTS_DIR, { recursive: true });
  const out = {
    network: networkName,
    chainId,
    deployer: deployer.account.address,
    contracts: {
      RoleManager: roleManager.address,
      AnnouncementLog: announcementLog.address,
      DocumentRegistry: documentRegistry.address,
      AcknowledgmentLog: acknowledgmentLog.address,
    },
    deployedAt: new Date().toISOString(),
  };
  const outPath = join(DEPLOYMENTS_DIR, `${networkName}.json`);
  writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n", "utf-8");

  console.log("");
  console.log(` Saved → ${outPath}`);
  console.log("─────────────────────────────────────────────");
}

await main();
