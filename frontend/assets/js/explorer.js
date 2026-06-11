// Explorer-link helpers, shared by the professor + student pages.
//
// Loads non-sensitive client config from GET /api/config and renders a
// transaction hash as either a clickable "View on explorer" link (when
// EXPLORER_TX_BASE_URL is configured on the backend) or the shortened hash
// plus a note that a local Hardhat chain has no public explorer.

let _cfg = null;

// Fetch + cache { chainId, explorerTxBaseUrl }. Never throws — on failure it
// falls back to "no explorer configured" so the UI still renders.
export async function loadExplorerConfig() {
  if (_cfg) return _cfg;
  try {
    _cfg = await window.DAA_API.api("/api/config");
  } catch {
    _cfg = { chainId: null, explorerTxBaseUrl: "" };
  }
  return _cfg;
}

function explorerBase() {
  const base =
    _cfg && typeof _cfg.explorerTxBaseUrl === "string"
      ? _cfg.explorerTxBaseUrl
      : "";
  return base.trim();
}

export function txExplorerUrl(txHash) {
  const base = explorerBase();
  if (!base || !txHash) return null;
  return base + txHash;
}

function shortenHash(h) {
  if (typeof h !== "string" || h.length <= 12) return h || "";
  return h.slice(0, 6) + "…" + h.slice(-4);
}

// Returns a DOM node: shortened tx hash (full value in the tooltip) followed by
// either an explorer link or a local-chain note. A missing hash degrades to a
// plain "Transaction hash unavailable" label so the UI never breaks.
export function txNode(txHash, linkLabel = "View on explorer") {
  const wrap = document.createElement("span");
  wrap.className = "tx-cell";

  if (!txHash) {
    wrap.classList.add("tx-unavailable");
    wrap.textContent = "Transaction hash unavailable";
    return wrap;
  }

  const code = document.createElement("span");
  code.className = "tx-hash";
  code.textContent = shortenHash(txHash);
  code.title = txHash;
  wrap.appendChild(code);

  const url = txExplorerUrl(txHash);
  if (url) {
    const a = document.createElement("a");
    a.className = "link tx-explorer-link";
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = linkLabel;
    wrap.appendChild(a);
  } else {
    const note = document.createElement("span");
    note.className = "tx-note";
    note.textContent = "Local Hardhat chain: no public explorer configured.";
    wrap.appendChild(note);
  }
  return wrap;
}
