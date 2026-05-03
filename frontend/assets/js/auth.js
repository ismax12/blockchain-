// Sign-In-With-Ethereum flow against the backend:
//   1. POST /api/auth/nonce  { address }   -> { nonce, message }
//   2. wallet personal_sign(message, address) -> signature
//   3. POST /api/auth/verify { address, signature, message }
//                                -> { token, role, groupId, expiresAt, ... }

(function () {
  async function signIn() {
    const { connectWallet, personalSign } = window.DAA_WALLET;
    const { api, setSession } = window.DAA_API;

    const address = await connectWallet();

    const nonceResp = await api("/api/auth/nonce", {
      method: "POST",
      body: { address },
    });
    if (!nonceResp || !nonceResp.message) {
      throw new Error("Backend did not return a SIWE message.");
    }

    const signature = await personalSign(nonceResp.message, address);

    const verifyResp = await api("/api/auth/verify", {
      method: "POST",
      body: { address, signature, message: nonceResp.message },
    });
    if (!verifyResp || !verifyResp.token) {
      throw new Error("Backend did not issue a session token.");
    }

    setSession(verifyResp);
    return verifyResp;
  }

  function signOut() {
    window.DAA_API.clearSession();
  }

  window.DAA_AUTH = { signIn, signOut };
})();
