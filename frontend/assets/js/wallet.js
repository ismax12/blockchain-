// Thin wrapper around window.ethereum.
// Throws explicit errors for: MetaMask missing, user rejection, signing failure.

(function () {
  function requireEthereum() {
    if (typeof window.ethereum === "undefined") {
      throw new Error(
        "MetaMask not detected. Install it from https://metamask.io and reload this page."
      );
    }
    return window.ethereum;
  }

  async function connectWallet() {
    const ethereum = requireEthereum();
    let accounts;
    try {
      accounts = await ethereum.request({ method: "eth_requestAccounts" });
    } catch (err) {
      if (err && err.code === 4001) {
        throw new Error("Connection rejected in MetaMask.");
      }
      throw new Error((err && err.message) || "MetaMask connection failed.");
    }
    if (!accounts || accounts.length === 0) {
      throw new Error("MetaMask returned no accounts.");
    }
    return accounts[0];
  }

  async function personalSign(message, address) {
    const ethereum = requireEthereum();
    try {
      return await ethereum.request({
        method: "personal_sign",
        params: [message, address],
      });
    } catch (err) {
      if (err && err.code === 4001) {
        throw new Error("Signature rejected in MetaMask.");
      }
      throw new Error((err && err.message) || "Signing failed.");
    }
  }

  window.DAA_WALLET = { connectWallet, personalSign };
})();
