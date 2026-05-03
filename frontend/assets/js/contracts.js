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

  try {
    const txHash = await window.ethereum.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: fromAddress,
          to: tx.to,
          data,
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
