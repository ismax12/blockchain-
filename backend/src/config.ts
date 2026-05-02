// Centralised, typed view of process.env. Imported once at boot;
// every other module reads from `config` instead of touching process.env.

import "dotenv/config";

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid number for ${name}: ${raw}`);
  }
  return n;
}

function str(name: string, fallback: string): string {
  const raw = process.env[name];
  return raw && raw.length > 0 ? raw : fallback;
}

function optAddress(name: string): `0x${string}` | undefined {
  const raw = process.env[name];
  if (!raw || raw.length === 0) return undefined;
  if (!raw.startsWith("0x")) {
    throw new Error(`${name} must start with 0x (got "${raw}")`);
  }
  return raw as `0x${string}`;
}

export const config = {
  port: num("PORT", 3001),
  logLevel: str("LOG_LEVEL", "info"),

  rpcUrl: str("RPC_URL", "http://127.0.0.1:8545"),
  chainId: num("CHAIN_ID", 31337),
  networkName: str("NETWORK_NAME", "localhost"),

  contracts: {
    RoleManager: optAddress("ROLE_MANAGER_ADDRESS"),
    AnnouncementLog: optAddress("ANNOUNCEMENT_LOG_ADDRESS"),
    DocumentRegistry: optAddress("DOCUMENT_REGISTRY_ADDRESS"),
    AcknowledgmentLog: optAddress("ACKNOWLEDGMENT_LOG_ADDRESS"),
  },
} as const;
