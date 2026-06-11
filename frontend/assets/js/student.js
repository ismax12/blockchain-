// Student page logic. Loaded as type="module" so it can dynamic-import
// the viem CDN bundle for ABI-encoding inside contracts.js.

import { sendContractTx } from "./contracts.js";
import { loadExplorerConfig, txNode } from "./explorer.js";

const { api, getSession } = window.DAA_API;
const { personalSign } = window.DAA_WALLET;
const { signOut } = window.DAA_AUTH;

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000";
// Same group mapping used by the professor dashboard (keccak256 of the
// typed group name, matching contracts/scripts/seed.ts).
const GROUP_LABELS = {
  [ZERO_BYTES32]: "BROADCAST / no group",
  "0xab154e21f4a81370b5b9c1481dfde30017a9bed60260c0e4f31b4c7e3f614f73":
    "GROUP_A",
  "0x625c9d840021290168dad8bfe20311849d6d35b5ec5c49cf227cbd70b15d162a":
    "GROUP_B",
};
// Categories are stored on-chain as keccak256(name); map the known names
// back to readable labels (backend keccaks the category string on publish).
const CATEGORY_LABELS = {
  "0x85f6017c7f3635f3e21f932bfcec61f314ced22845f0e0e3813bdc644b86d415":
    "GENERAL",
  "0x5904e4487fe5a28739d308b99a2aeed384a7ae61cfb03618c19f801387e350e4":
    "EXAM",
  "0x0f82ebdfee65ccf7c7a9f3576ce1a25239610e4534fb5e828b60c3f98d097c29":
    "DOCUMENT",
  "0xf8b98ea17a9ad447c150c280134c0dde369842076d0343e222b422acc1ee30c0":
    "URGENT",
};

const $ = (id) => document.getElementById(id);

// Visual-only shortener: 0x70997970…79C8 → 0x7099…79C8. The full value is
// always preserved and surfaced via a `title` tooltip in the UI.
function shorten(hex, head = 4, tail = 4) {
  if (typeof hex !== "string") return String(hex);
  if (hex.length <= head + tail + 2) return hex;
  return hex.slice(0, head + 2) + "…" + hex.slice(-tail);
}

function formatTimestamp(unix) {
  if (!unix) return "—";
  return new Date(unix * 1000).toLocaleString();
}

// Display name for a group id (BROADCAST / GROUP_A / GROUP_B), falling back
// to a shortened hash for any unknown group.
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

// Readable category label; if it's an unknown hash, show it shortened.
function categoryName(category) {
  if (!category) return null;
  const n = String(category).toLowerCase();
  if (CATEGORY_LABELS[n]) return CATEGORY_LABELS[n];
  // Not a 32-byte hash (e.g. a plain string) → show as-is.
  if (!/^0x[0-9a-f]{64}$/.test(n)) return category;
  return shorten(category, 6, 4);
}

function formatGroupLabel(groupId) {
  const normalized = String(groupId || "").toLowerCase();
  const label = GROUP_LABELS[normalized];
  if (label === "BROADCAST / no group") return label;
  if (label) return label + " (" + normalized.slice(0, 10) + "...)";
  return groupId || "-";
}

// One <dt>/<dd> pair: shows `display`, keeps the full value as a hover tooltip.
function buildKvRow(dl, label, display, full) {
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  if (display instanceof Node) {
    dd.appendChild(display);
  } else {
    dd.textContent = display ?? "—";
    if (full && full !== display) dd.title = full;
  }
  dl.appendChild(dt);
  dl.appendChild(dd);
}

// ── Session-card renderers (badges + shortened address) ──────────────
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

// ─────────────────────────────────────────────────────────────────────
// Boot guards
// ─────────────────────────────────────────────────────────────────────

const session = getSession();
if (!session) {
  $("page-content").hidden = true;
  $("not-signed-in").hidden = false;
} else {
  $("not-signed-in").hidden = true;
  $("page-content").hidden = false;

  renderAddressInto($("addr"), session.address);
  renderRoleInto($("role"), session.role);
  renderGroupInto($("group"), session.groupId);

  if (session.role !== "STUDENT") {
    const w = $("role-warning");
    w.textContent =
      "Heads-up: your role is " +
      session.role +
      " — acknowledgments are restricted to STUDENT on-chain and will revert.";
    w.hidden = false;
  }

  // Load explorer config (chainId + optional tx base URL) before rendering
  // transaction links. Cached + non-throwing.
  loadExplorerConfig();

  initFeed();
  initChat();
}

$("logout-btn").addEventListener("click", () => {
  signOut();
  window.location.href = "index.html";
});

// ─────────────────────────────────────────────────────────────────────
// Announcement feed
// ─────────────────────────────────────────────────────────────────────

async function initFeed() {
  const list = $("feed-list");
  const statusEl = $("feed-status");

  list.replaceChildren();
  statusEl.textContent = "Loading…";

  try {
    await loadExplorerConfig();
    const data = await api("/api/announcements", { auth: true });
    statusEl.textContent =
      (data.count || 0) + " visible announcement(s).";

    if (!data.announcements || data.announcements.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No announcements visible for your group.";
      list.appendChild(li);
      return;
    }

    for (const ann of data.announcements) {
      list.appendChild(renderAnnouncement(ann));
    }
  } catch (err) {
    statusEl.className = "status error";
    statusEl.textContent = "Failed to load announcements: " + err.message;
  }
}

// Human-readable title + body. Falls back to "Content preview unavailable"
// when the off-chain content could not be resolved by the backend.
function appendAnnouncementContent(li, ann) {
  const hasTitle = typeof ann.title === "string" && ann.title.trim().length > 0;
  const hasBody = typeof ann.body === "string" && ann.body.trim().length > 0;

  if (hasTitle) {
    const t = document.createElement("p");
    t.className = "announcement-title";
    t.textContent = ann.title;
    li.appendChild(t);
  }
  if (hasBody) {
    const b = document.createElement("p");
    b.className = "announcement-body";
    b.textContent = ann.body;
    li.appendChild(b);
  }
  if (!hasTitle && !hasBody) {
    const u = document.createElement("p");
    u.className = "announcement-unavailable";
    u.textContent = "Content preview unavailable";
    li.appendChild(u);
  }
}

// Collapsible "Show technical details": the raw blockchain metadata that
// most students don't need (category hash, content hash, URI).
function buildAnnouncementDetails(ann) {
  const details = document.createElement("details");
  details.className = "technical-details";

  const summary = document.createElement("summary");
  summary.textContent = "Show technical details";
  details.appendChild(summary);

  const dl = document.createElement("dl");
  dl.className = "kv";
  buildKvRow(dl, "Category", categoryName(ann.category), ann.category);
  buildKvRow(dl, "Content hash", shorten(ann.contentHash), ann.contentHash);
  buildKvRow(dl, "URI", ann.uri, ann.uri);
  buildKvRow(dl, "Transaction", txNode(ann.transactionHash, "View transaction"));
  details.appendChild(dl);

  return details;
}

function renderAnnouncement(ann) {
  const li = document.createElement("li");
  li.className = "announcement" + (ann.revoked ? " revoked" : "");

  // ── Header: #id + group badge + category badge (+ revoked) ──────────
  const head = document.createElement("div");
  head.className = "announcement-head";

  const idEl = document.createElement("strong");
  idEl.textContent = "Announcement #" + ann.id;
  head.appendChild(idEl);

  const spacer = document.createElement("span");
  spacer.className = "head-spacer";
  head.appendChild(spacer);

  const gName = groupName(ann.groupId);
  const groupTag = document.createElement("span");
  groupTag.className = "badge " + groupBadgeClass(ann.groupId);
  groupTag.textContent = gName;
  if (gName !== "BROADCAST") groupTag.title = ann.groupId;
  head.appendChild(groupTag);

  const catName = categoryName(ann.category);
  if (catName) {
    const catTag = document.createElement("span");
    catTag.className = "badge badge-category";
    catTag.textContent = catName;
    if (ann.category && catName !== ann.category) catTag.title = ann.category;
    head.appendChild(catTag);
  }

  if (ann.revoked) {
    const revTag = document.createElement("span");
    revTag.className = "badge badge-warn";
    revTag.textContent = "REVOKED";
    head.appendChild(revTag);
  }

  li.appendChild(head);

  // ── Human-readable content ──────────────────────────────────────────
  appendAnnouncementContent(li, ann);

  // ── Short metadata (Published + Author) ─────────────────────────────
  const dl = document.createElement("dl");
  dl.className = "kv";
  buildKvRow(dl, "Published", formatTimestamp(ann.timestamp), null);
  buildKvRow(dl, "Author", shorten(ann.author), ann.author);
  li.appendChild(dl);

  // ── Acknowledge action ──────────────────────────────────────────────
  const actions = document.createElement("div");
  actions.className = "row";
  const ackBtn = document.createElement("button");
  ackBtn.type = "button";
  ackBtn.className = "primary";
  ackBtn.textContent = "I've read this";
  ackBtn.disabled = ann.revoked;

  const ackStatus = document.createElement("p");
  ackStatus.className = "status";

  ackBtn.addEventListener("click", () =>
    acknowledge(ann.id, ackBtn, ackStatus)
  );

  actions.appendChild(ackBtn);
  li.appendChild(actions);
  li.appendChild(ackStatus);

  // ── Technical details (collapsed) ───────────────────────────────────
  li.appendChild(buildAnnouncementDetails(ann));

  return li;
}

// ─────────────────────────────────────────────────────────────────────
// Acknowledgment flow
// ─────────────────────────────────────────────────────────────────────
//   1. user clicks "I've read this"
//   2. wallet personal_sign("I, <addr>, acknowledge announcement #<id> ...")
//   3. POST /api/acknowledge/:id { signature } → { tx: {to, fn, args, abi} }
//   4. wallet eth_sendTransaction with viem-encoded calldata
//   5. show tx hash on success

async function acknowledge(id, button, statusEl) {
  button.disabled = true;
  statusEl.className = "status info";
  statusEl.textContent = "1/3 Sign the acknowledgment in MetaMask…";

  let signature;
  try {
    const message =
      "I, " +
      session.address +
      ", acknowledge announcement #" +
      id +
      " in the Decentralised Academic Assistant.";
    signature = await personalSign(message, session.address);
  } catch (err) {
    fail(button, statusEl, err);
    return;
  }

  let ackResp;
  try {
    statusEl.textContent = "2/3 Submitting signature to backend…";
    ackResp = await api("/api/acknowledge/" + id, {
      method: "POST",
      auth: true,
      body: { signature },
    });
  } catch (err) {
    fail(button, statusEl, err);
    return;
  }

  let txHash;
  try {
    statusEl.textContent = "3/3 Confirm the transaction in MetaMask…";
    txHash = await sendContractTx(ackResp.tx, session.address);
  } catch (err) {
    statusEl.className = "status error";
    statusEl.textContent =
      "Could not submit transaction: " +
      err.message +
      " (the signed acknowledgment is still in /api/acknowledge response: " +
      JSON.stringify(ackResp.tx.args) +
      ")";
    button.disabled = false;
    return;
  }

  statusEl.className = "status success";
  statusEl.textContent = "Acknowledgment recorded on-chain.";
  statusEl.title = "tx " + txHash;
  button.textContent = "Acknowledged ✓";

  // Show the acknowledgment transaction hash (linked if an explorer is
  // configured, otherwise hash + local-chain note).
  const txRow = txNode(txHash);
  txRow.classList.add("tx-cell-block");
  statusEl.after(txRow);
}

function fail(button, statusEl, err) {
  statusEl.className = "status error";
  statusEl.textContent = err.message || "Acknowledge failed.";
  button.disabled = false;
}

function cleanAnswerFrom(r) {
  if (
    typeof r.displayAnswer === "string" &&
    r.displayAnswer.trim().length > 0
  ) {
    return r.displayAnswer;
  }
  return r.answer || "(no answer)";
}

function cleanSourcesFrom(r) {
  if (Array.isArray(r.displaySources)) {
    return r.displaySources;
  }
  return Array.isArray(r.citations) ? r.citations : [];
}

function appendSources(out, sources) {
  if (!sources || sources.length === 0) return;

  const p = document.createElement("p");
  p.className = "answer-sources";

  const label = document.createElement("span");
  label.textContent = sources.length === 1 ? "Source: " : "Sources: ";
  p.appendChild(label);

  sources.forEach((source, idx) => {
    if (idx > 0) p.appendChild(document.createTextNode(" "));
    const code = document.createElement("code");
    code.textContent = source;
    p.appendChild(code);
  });

  out.appendChild(p);
}

function appendTechnicalDetails(out, r) {
  const details = document.createElement("details");
  details.className = "technical-details";

  const summary = document.createElement("summary");
  summary.textContent = "Show technical details";
  details.appendChild(summary);

  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(
    {
      answer: r.answer,
      citations: r.citations,
      retrievedChunks: r.retrievedChunks,
      usedLLM: r.usedLLM,
      chunks: r.chunks,
    },
    null,
    2
  );
  details.appendChild(pre);
  out.appendChild(details);
}

// ─────────────────────────────────────────────────────────────────────
// Chat (RAG)
// ─────────────────────────────────────────────────────────────────────

function initChat() {
  const input = $("chat-input");
  const submit = $("chat-submit");
  const out = $("chat-output");

  async function ask() {
    const question = input.value.trim();
    if (!question) return;

    submit.disabled = true;
    out.replaceChildren();
    out.className = "chat-answer info";
    out.textContent = "Asking…";

    try {
      const r = await api("/api/chat", {
        method: "POST",
        auth: true,
        body: { question },
      });

      out.replaceChildren();
      out.className = "chat-answer";

      const ans = document.createElement("p");
      ans.className = "answer-text";
      ans.textContent = cleanAnswerFrom(r);
      out.appendChild(ans);

      appendSources(out, cleanSourcesFrom(r));
      appendTechnicalDetails(out, r);
    } catch (err) {
      out.replaceChildren();
      out.className = "chat-answer error";
      out.textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  }

  submit.addEventListener("click", ask);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) ask();
  });
}
