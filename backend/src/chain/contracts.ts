// Resolves the four mandatory contract addresses with a clear precedence:
//   1. All four env vars set        -> use env (production / docker / overrides)
//   2. Otherwise                    -> read ../contracts/deployments/<networkName>.json
//                                      written by `npx hardhat run scripts/deploy.ts`
//   3. Neither available            -> return null (server still boots, /api/health
//                                      reports `contractsLoaded: false`)

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Address } from "viem";

import { config } from "../config.js";
import { logger } from "../services/logger.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface ContractAddresses {
  RoleManager: Address;
  AnnouncementLog: Address;
  DocumentRegistry: Address;
  AcknowledgmentLog: Address;
}

interface DeploymentFile {
  network: string;
  chainId: number;
  contracts: ContractAddresses;
}

export function loadContractAddresses(): ContractAddresses | null {
  const env = config.contracts;
  const allEnvSet =
    env.RoleManager &&
    env.AnnouncementLog &&
    env.DocumentRegistry &&
    env.AcknowledgmentLog;

  if (allEnvSet) {
    logger.info("contracts: addresses loaded from environment variables");
    return {
      RoleManager: env.RoleManager!,
      AnnouncementLog: env.AnnouncementLog!,
      DocumentRegistry: env.DocumentRegistry!,
      AcknowledgmentLog: env.AcknowledgmentLog!,
    };
  }

  // backend/dist/chain/contracts.js -> ../../../contracts/deployments
  // backend/src/chain/contracts.ts  -> ../../../contracts/deployments
  const filePath = resolve(
    __dirname,
    "..",
    "..",
    "..",
    "contracts",
    "deployments",
    `${config.networkName}.json`
  );

  if (!existsSync(filePath)) {
    logger.warn(
      `contracts: no env vars set and no deployment file at ${filePath} ` +
        `(run "npm run deploy:local" inside contracts/ first)`
    );
    return null;
  }

  const data = JSON.parse(readFileSync(filePath, "utf-8")) as DeploymentFile;
  logger.info(`contracts: addresses loaded from ${filePath}`);
  return data.contracts;
}
