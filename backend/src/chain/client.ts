// viem public client wired to the configured RPC. Read-only by design;
// write paths will originate from the user's MetaMask in the frontend.

import { createPublicClient, defineChain, http } from "viem";
import { config } from "../config.js";

const localChain = defineChain({
  id: config.chainId,
  name: config.networkName,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [config.rpcUrl] } },
});

export const publicClient = createPublicClient({
  chain: localChain,
  transport: http(config.rpcUrl),
});

export interface RpcPing {
  ok: boolean;
  chainId?: number;
  error?: string;
}

/** Lightweight health check used by GET /api/health. */
export async function pingRpc(): Promise<RpcPing> {
  try {
    const id = await publicClient.getChainId();
    return { ok: true, chainId: id };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
