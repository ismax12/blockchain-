// Sends contract calls via MetaMask. The backend hands us
//   { to, functionName, args, abi: [<single-fn fragment>] }
// from POST /api/announcement, /api/document, /api/acknowledge/:id.
// We only need ABI-encoding; viem is loaded lazily from esm.sh so the
// page still renders when offline (just the transaction step fails).

let _viemPromise = null;
async function loadViem() {
  if (!_viemPromise) {
    _viemPromise = import("https://esm.sh/viem@2.48.7");
  }
  return _viemPromise;
}

// Stay comfortably below Hardhat 3's per-tx gas cap of 2^24 (16,777,216).
const GAS_CEILING = 16000000n;
// Used only when the node can't give an estimate; ample for acknowledge(),
// publish(), and register() on these contracts.
const GAS_FALLBACK = 500000n;

// Returns a 0x-hex gas limit for the call. Prefers the node's own
// eth_estimateGas (accurate) + 25% headroom, clamped under the cap; falls
// back to a fixed safe value if estimation is unavailable. Never returns the
// oversized MetaMask default.
async function resolveGasLimit(from, to, data) {
  try {
    const estHex = await window.ethereum.request({
      method: "eth_estimateGas",
      params: [{ from, to, data }],
    });
    let gas = (BigInt(estHex) * 125n) / 100n; // +25% buffer
    if (gas > GAS_CEILING) gas = GAS_CEILING;
    if (gas <= 0n) gas = GAS_FALLBACK;
    return "0x" + gas.toString(16);
  } catch {
    return "0x" + GAS_FALLBACK.toString(16);
  }
}

export async function sendContractTx(tx, fromAddress) {
  if (typeof window.ethereum === "undefined") {
    throw new Error("MetaMask is not available.");
  }
  if (!tx || !tx.to || !tx.functionName || !tx.abi) {
    throw new Error("Backend did not return valid transaction data.");
  }

  let viem;
  try {
    viem = await loadViem();
  } catch (err) {
    throw new Error(
      "Could not load viem from CDN (offline?). Ack signature was captured " +
        "by the backend; you can still publish the transaction manually."
    );
  }

  const data = viem.encodeFunctionData({
    abi: tx.abi,
    functionName: tx.functionName,
    args: tx.args,
  });

  // Resolve a sane gas limit ourselves. Without an explicit `gas`, MetaMask
  // falls back to a huge default (21,000,000 = 0x1406f40) on local chains,
  // which exceeds Hardhat 3's per-transaction gas cap (16,777,216 = 2^24)
  // and gets rejected before execution. We ask the node for a real estimate,
  // add headroom, and clamp it well under that cap; if estimation fails we
  // use a conservative manual limit. (acknowledge/publish/register all fit.)
  const gas = await resolveGasLimit(fromAddress, tx.to, data);

  try {
    const txHash = await window.ethereum.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: fromAddress,
          to: tx.to,
          data,
          gas,
        },
      ],
    });
    return txHash;
  } catch (err) {
    if (err && err.code === 4001) {
      throw new Error("Transaction rejected in MetaMask.");
    }
    throw new Error((err && err.message) || "Transaction failed.");
  }
}

// keccak256(utf8 bytes of `text`) — used by the professor form to turn a
// human-readable group/category name into the bytes32 the contracts expect.
export async function keccakOf(text) {
  const viem = await loadViem();
  return viem.keccak256(viem.toBytes(text));
}
