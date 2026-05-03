// Landing page initialization.
// Wires the connect / logout buttons, restores any prior session from
// localStorage, and probes /api/health (+ /api/chat/status if signed in)
// to give the user immediate feedback on the backend's state.

(function () {
  const { api, getSession, API_BASE } = window.DAA_API;
  const { signIn, signOut } = window.DAA_AUTH;

  const ZERO_BYTES32 =
    "0x0000000000000000000000000000000000000000000000000000000000000000";

  const $ = (id) => document.getElementById(id);

  function setStatus(msg, level) {
    const el = $("status");
    el.textContent = msg || "";
    el.className = "status" + (level ? " " + level : "");
  }

  function renderSession(session) {
    const disconnected = $("auth-disconnected");
    const connected = $("auth-connected");

    if (!session) {
      disconnected.hidden = false;
      connected.hidden = true;
      return;
    }

    disconnected.hidden = true;
    connected.hidden = false;

    $("addr").textContent = session.address;
    $("role").textContent = session.role;
    $("group").textContent =
      session.groupId === ZERO_BYTES32
        ? "BROADCAST (no group)"
        : session.groupId;
    $("expires").textContent = session.expiresAt;
  }

  async function refreshBackendStatus() {
    $("api-base").textContent = API_BASE;

    try {
      const h = await api("/api/health");
      $("api-health").textContent =
        h.status + " (chainId " + h.chainId + ")";
    } catch (err) {
      $("api-health").textContent = "unreachable: " + err.message;
    }

    if (getSession()) {
      try {
        const stats = await api("/api/chat/status", { auth: true });
        $("api-rag").textContent =
          stats.totalChunks +
          " (announcements=" +
          stats.byType.announcement +
          ", documents=" +
          stats.byType.document +
          ")";
      } catch (err) {
        $("api-rag").textContent = "error: " + err.message;
      }
    } else {
      $("api-rag").textContent = "sign in to view";
    }
  }

  $("connect-btn").addEventListener("click", async () => {
    setStatus("Connecting…", "info");
    $("connect-btn").disabled = true;
    try {
      const session = await signIn();
      renderSession(session);
      setStatus("Signed in as " + session.role + ".", "success");
      refreshBackendStatus();
    } catch (err) {
      setStatus(err.message, "error");
    } finally {
      $("connect-btn").disabled = false;
    }
  });

  $("logout-btn").addEventListener("click", () => {
    signOut();
    renderSession(null);
    setStatus("Signed out.", "info");
    refreshBackendStatus();
  });

  // Boot: restore any prior session from localStorage and probe the backend.
  renderSession(getSession());
  refreshBackendStatus();
})();
