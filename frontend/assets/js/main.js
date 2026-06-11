// Landing page initialization.
// Wires the connect / logout buttons, restores any prior session from
// localStorage, and probes /api/health (+ /api/chat/status if signed in)
// to give the user immediate feedback on the backend's state.

(function () {
  const { api, getSession, API_BASE } = window.DAA_API;
  const { signIn, signOut } = window.DAA_AUTH;

  const ZERO_BYTES32 =
    "0x0000000000000000000000000000000000000000000000000000000000000000";
  // Same group mapping used by the professor/student dashboards (keccak256
  // of the typed group name, matching contracts/scripts/seed.ts).
  const GROUP_LABELS = {
    [ZERO_BYTES32]: "BROADCAST",
    "0xab154e21f4a81370b5b9c1481dfde30017a9bed60260c0e4f31b4c7e3f614f73":
      "GROUP_A",
    "0x625c9d840021290168dad8bfe20311849d6d35b5ec5c49cf227cbd70b15d162a":
      "GROUP_B",
  };

  const $ = (id) => document.getElementById(id);

  // ── Presentation helpers (mirror professor.js / student.js) ──────────
  function shorten(hex, head = 4, tail = 4) {
    if (typeof hex !== "string") return String(hex);
    if (hex.length <= head + tail + 2) return hex;
    return hex.slice(0, head + 2) + "…" + hex.slice(-tail);
  }

  function groupName(groupId) {
    const n = String(groupId || "").toLowerCase();
    if (!groupId || n === ZERO_BYTES32) return "BROADCAST";
    const label = GROUP_LABELS[n];
    if (label === "GROUP_A" || label === "GROUP_B") return label;
    return shorten(groupId, 6, 4);
  }

  function groupBadgeClass(groupId) {
    const n = String(groupId || "").toLowerCase();
    if (!groupId || n === ZERO_BYTES32) return "badge-broadcast";
    const label = GROUP_LABELS[n];
    if (label === "GROUP_A") return "badge-group-a";
    if (label === "GROUP_B") return "badge-group-b";
    return "badge-group";
  }

  function roleBadgeClass(role) {
    switch (role) {
      case "PROFESSOR": return "badge-role-professor";
      case "STUDENT": return "badge-role-student";
      case "ADMIN": return "badge-role-admin";
      default: return "badge-role-unknown";
    }
  }

  function renderAddressInto(dd, address) {
    dd.textContent = shorten(address, 4, 4);
    if (address) dd.title = address;
  }

  function renderRoleInto(dd, role) {
    dd.replaceChildren();
    const b = document.createElement("span");
    b.className = "badge " + roleBadgeClass(role);
    b.textContent = role || "UNKNOWN";
    dd.appendChild(b);
  }

  function renderGroupInto(dd, groupId) {
    dd.replaceChildren();
    const name = groupName(groupId);
    const b = document.createElement("span");
    b.className = "badge " + groupBadgeClass(groupId);
    b.textContent = name;
    if (name !== "BROADCAST" && groupId) b.title = groupId;
    dd.appendChild(b);
  }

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

    renderAddressInto($("addr"), session.address);
    renderRoleInto($("role"), session.role);
    renderGroupInto($("group"), session.groupId);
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
