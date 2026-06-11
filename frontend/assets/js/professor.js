// Professor dashboard logic. Module so it can dynamic-import contracts.js
// (which itself dynamic-imports viem from the CDN for ABI encoding +
// keccak256 of typed group/category names).

import { sendContractTx, keccakOf } from "./contracts.js";
import { loadExplorerConfig, txNode } from "./explorer.js";

const { api, getSession } = window.DAA_API;
const { signOut } = window.DAA_AUTH;

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000";
const GROUP_LABELS = {
  [ZERO_BYTES32]: "BROADCAST / no group",
  "0xab154e21f4a81370b5b9c1481dfde30017a9bed60260c0e4f31b4c7e3f614f73":
    "GROUP_A",
  "0x625c9d840021290168dad8bfe20311849d6d35b5ec5c49cf227cbd70b15d162a":
    "GROUP_B",
};
// Categories are stored on-chain as keccak256(name); map the known names
// back to readable labels (matches student.js + contracts/scripts/seed.ts).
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
// always preserved in the data and surfaced via a `title` tooltip in the UI.
function shorten(hex, head = 4, tail = 4) {
  if (typeof hex !== "string") return String(hex);
  if (hex.length <= head + tail + 2) return hex;
  return hex.slice(0, head + 2) + "…" + hex.slice(-tail);
}

function formatTimestamp(unix) {
  if (!unix) return "—";
  return new Date(unix * 1000).toLocaleString();
}

// Display name for a group id (BROADCAST / GROUP_A / GROUP_B), falling back to
// a shortened hash for any unknown group.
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
  if (!/^0x[0-9a-f]{64}$/.test(n)) return category;
  return shorten(category, 6, 4);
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

// Clean success box: a title, a few short key/value rows, and an optional
// collapsible "Show technical details" with the raw JSON (hidden by default).
function showResultBox(el, title, rows, rawObj) {
  el.replaceChildren();
  el.className = "result-box success";
  el.hidden = false;

  const heading = document.createElement("div");
  heading.className = "result-title";
  heading.textContent = "✓ " + title;
  el.appendChild(heading);

  const dl = document.createElement("dl");
  dl.className = "result-kv";
  for (const [label, display, full] of rows) {
    buildKvRow(dl, label, display, full);
  }
  el.appendChild(dl);

  if (rawObj) {
    const details = document.createElement("details");
    details.className = "technical-details";
    const summary = document.createElement("summary");
    summary.textContent = "Show technical details";
    details.appendChild(summary);
    const pre = document.createElement("pre");
    pre.textContent = JSON.stringify(rawObj, null, 2);
    details.appendChild(pre);
    el.appendChild(details);
  }
}

function formatGroupLabel(groupId) {
  const normalized = String(groupId || "").toLowerCase();
  const label = GROUP_LABELS[normalized];
  if (label === "BROADCAST / no group") return label;
  if (label) return label + " (" + normalized.slice(0, 10) + "...)";
  return groupId || "-";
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
// Boot guard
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

  if (session.role !== "PROFESSOR" && session.role !== "ADMIN") {
    const w = $("role-warning");
    w.textContent =
      "Heads-up: your role is " +
      session.role +
      " — publish() and register() are restricted to PROFESSOR_ROLE and will revert on-chain.";
    w.hidden = false;
  }

  // Load explorer config (chainId + optional tx base URL) before rendering
  // anything that shows transaction links. Cached + non-throwing.
  loadExplorerConfig();

  initFeed();
  initPublishForm();
  initDocumentForm();
  initAnalytics();
}

$("logout-btn").addEventListener("click", () => {
  signOut();
  window.location.href = "index.html";
});

// ─────────────────────────────────────────────────────────────────────
// Analytics Overview (bonus) — read-only, PROFESSOR/ADMIN only.
// GET /api/analytics/professor. Reloads independently of the feed.
// ─────────────────────────────────────────────────────────────────────

function initAnalytics() {
  $("refresh-analytics").addEventListener("click", loadAnalytics);
  loadAnalytics();
}

function statCard(label, value) {
  const card = document.createElement("div");
  card.className = "stat-card";
  const v = document.createElement("span");
  v.className = "stat-value";
  v.textContent = value;
  const l = document.createElement("span");
  l.className = "stat-label";
  l.textContent = label;
  card.appendChild(v);
  card.appendChild(l);
  return card;
}

function renderAnalytics(data) {
  // Stat cards
  const stats = $("analytics-stats");
  stats.replaceChildren();
  stats.appendChild(statCard("Total Announcements", data.totalAnnouncements ?? 0));
  stats.appendChild(statCard("Active Announcements", data.activeAnnouncements ?? 0));
  stats.appendChild(statCard("Registered Documents", data.totalDocuments ?? 0));
  stats.appendChild(statCard("Total Acknowledgments", data.totalAcknowledgments ?? 0));
  stats.appendChild(
    statCard("Avg Acks / Announcement", data.averageAcknowledgmentRate ?? 0)
  );

  // Compact table
  const wrap = $("analytics-table-wrap");
  wrap.replaceChildren();
  const rows = Array.isArray(data.announcements) ? data.announcements : [];
  if (rows.length === 0) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "No announcements published yet.";
    wrap.appendChild(empty);
    return;
  }

  const table = document.createElement("table");
  table.className = "analytics-table";
  const thead = document.createElement("thead");
  const trh = document.createElement("tr");
  for (const label of ["Announcement", "Group", "Category", "Acknowledgments", "Status"]) {
    const th = document.createElement("th");
    th.textContent = label;
    trh.appendChild(th);
  }
  thead.appendChild(trh);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (const a of rows) {
    const tr = document.createElement("tr");

    const tdTitle = document.createElement("td");
    tdTitle.textContent = a.title || ("Announcement #" + a.id);
    tr.appendChild(tdTitle);

    const tdGroup = document.createElement("td");
    const gName = groupName(a.groupId);
    const gBadge = document.createElement("span");
    gBadge.className = "badge " + groupBadgeClass(a.groupId);
    gBadge.textContent = gName;
    if (gName !== "BROADCAST" && a.groupId) gBadge.title = a.groupId;
    tdGroup.appendChild(gBadge);
    tr.appendChild(tdGroup);

    const tdCat = document.createElement("td");
    tdCat.textContent = categoryName(a.category) || "—";
    tr.appendChild(tdCat);

    const tdAck = document.createElement("td");
    tdAck.textContent = a.acknowledgments ?? 0;
    tr.appendChild(tdAck);

    const tdStatus = document.createElement("td");
    const sBadge = document.createElement("span");
    sBadge.className = "badge " + (a.revoked ? "badge-warn" : "badge-group-a");
    sBadge.textContent = a.revoked ? "REVOKED" : "ACTIVE";
    tdStatus.appendChild(sBadge);
    tr.appendChild(tdStatus);

    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
}

async function loadAnalytics() {
  const statusEl = $("analytics-status");
  statusEl.className = "hint";
  statusEl.textContent = "Loading...";
  try {
    const data = await api("/api/analytics/professor", { auth: true });
    renderAnalytics(data);
    statusEl.textContent =
      data.totalAnnouncements + " announcement(s) · " +
      data.totalDocuments + " document(s) · " +
      data.totalAcknowledgments + " acknowledgment(s).";
  } catch (err) {
    $("analytics-stats").replaceChildren();
    $("analytics-table-wrap").replaceChildren();
    statusEl.className = "status error";
    statusEl.textContent =
      "Analytics unavailable. Please make sure the backend and blockchain node are running.";
    // Keep the underlying reason available without crashing the page.
    statusEl.title = err.message || "";
  }
}

// ─────────────────────────────────────────────────────────────────────
// Read-only announcement feed
// ─────────────────────────────────────────────────────────────────────

function initFeed() {
  $("refresh-feed").addEventListener("click", loadFeed);
  loadFeed();
}

async function loadFeed() {
  const list = $("feed-list");
  const statusEl = $("feed-status");
  list.replaceChildren();
  statusEl.className = "hint";
  statusEl.textContent = "Loading…";
  try {
    await loadExplorerConfig();
    const data = await api("/api/announcements", { auth: true });
    statusEl.textContent = (data.count || 0) + " announcement(s) on-chain.";
    if (!data.announcements || data.announcements.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No announcements found.";
      list.appendChild(li);
      return;
    }
    for (const ann of data.announcements) {
      list.appendChild(renderAnnouncement(ann));
    }
  } catch (err) {
    statusEl.className = "status error";
    statusEl.textContent = "Failed to load: " + err.message;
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

// Collapsible "Show technical details": raw blockchain metadata
// (category hash, content hash, URI).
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
    const r = document.createElement("span");
    r.className = "badge badge-warn";
    r.textContent = "REVOKED";
    head.appendChild(r);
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

  // ── Tracker action ──────────────────────────────────────────────────
  const actions = document.createElement("div");
  actions.className = "row";
  const ackBtn = document.createElement("button");
  ackBtn.type = "button";
  ackBtn.className = "secondary";
  ackBtn.textContent = "View acknowledgments";
  ackBtn.addEventListener("click", () => loadAcknowledgments(ann.id));
  actions.appendChild(ackBtn);
  li.appendChild(actions);

  // ── Technical details (collapsed) ───────────────────────────────────
  li.appendChild(buildAnnouncementDetails(ann));

  return li;
}

// ─────────────────────────────────────────────────────────────────────
// Acknowledgment tracker (Phase 23A)
// ─────────────────────────────────────────────────────────────────────
//   GET /api/acknowledgments/:announcementId → { count, acknowledgments }
//   PROFESSOR/ADMIN-only on the backend; mirrored on the contract via
//   AcknowledgmentLog.listForAnnouncement(id).

async function loadAcknowledgments(announcementId) {
  const statusEl = $("ack-tracker-status");
  const outEl = $("ack-tracker-output");
  statusEl.className = "hint";
  statusEl.textContent =
    "Loading acknowledgments for announcement #" + announcementId + "…";
  outEl.replaceChildren();

  try {
    await loadExplorerConfig();
    const data = await api(
      "/api/acknowledgments/" + encodeURIComponent(announcementId),
      { auth: true }
    );
    const list = Array.isArray(data.acknowledgments) ? data.acknowledgments : [];

    if (list.length === 0) {
      statusEl.textContent =
        "Announcement #" + announcementId + " — No acknowledgments yet.";
      return;
    }

    statusEl.textContent =
      "Announcement #" +
      announcementId +
      " — " +
      list.length +
      (list.length === 1 ? " acknowledgment" : " acknowledgments");

    const table = document.createElement("table");
    table.className = "ack-table";

    const thead = document.createElement("thead");
    const trh = document.createElement("tr");
    for (const label of ["Student", "Date / Time", "Proof"]) {
      const th = document.createElement("th");
      th.textContent = label;
      trh.appendChild(th);
    }
    thead.appendChild(trh);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const ack of list) {
      const tr = document.createElement("tr");

      const tdStudent = document.createElement("td");
      tdStudent.className = "mono";
      tdStudent.textContent = shorten(ack.student);
      if (ack.student) tdStudent.title = ack.student;

      const tdTs = document.createElement("td");
      tdTs.textContent = formatTimestamp(ack.timestamp);

      const tdProof = document.createElement("td");
      const proofBadge = document.createElement("span");
      proofBadge.className = "badge badge-proof";
      proofBadge.textContent = "On-chain acknowledgment";
      tdProof.appendChild(proofBadge);
      const proofTx = txNode(ack.transactionHash, "View proof transaction");
      proofTx.classList.add("tx-cell-block");
      tdProof.appendChild(proofTx);

      tr.appendChild(tdStudent);
      tr.appendChild(tdTs);
      tr.appendChild(tdProof);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    outEl.appendChild(table);
  } catch (err) {
    statusEl.className = "status error";
    statusEl.textContent =
      "Failed to load acknowledgments: " + (err.message || "unknown error");
  }
}

// ─────────────────────────────────────────────────────────────────────
// Publish announcement
// ─────────────────────────────────────────────────────────────────────
//   1. compose request body (resolve groupId via keccak256 if it's a name)
//   2. POST /api/announcement → { tx, contentHash, uri, ... }
//   3. eth_sendTransaction with the encoded calldata
//   4. refresh feed

function initPublishForm() {
  const form = $("publish-form");
  const statusEl = $("publish-status");
  const resultEl = $("publish-result");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    statusEl.className = "status info";
    statusEl.textContent = "1/3 Resolving fields…";
    resultEl.hidden = true;
    resultEl.replaceChildren();

    try {
      const data = new FormData(form);
      const title = String(data.get("title") || "").trim();
      const body = String(data.get("body") || "").trim();
      const groupRaw = String(data.get("group") || "").trim();
      const category = String(data.get("category") || "GENERAL").trim();
      const uri = String(data.get("uri") || "").trim();

      // groupId resolution: empty → broadcast; 0x… 32-byte hex → use as-is;
      // otherwise keccak256 of the typed name (matches seed.ts).
      let groupId;
      if (groupRaw === "") {
        groupId = ZERO_BYTES32;
      } else if (/^0x[0-9a-fA-F]{64}$/.test(groupRaw)) {
        groupId = groupRaw;
      } else {
        groupId = await keccakOf(groupRaw);
      }

      const requestBody = { title, body, groupId, category };
      if (uri) requestBody.uri = uri;

      statusEl.textContent = "2/3 Hashing payload on backend…";
      const resp = await api("/api/announcement", {
        method: "POST",
        auth: true,
        body: requestBody,
      });

      statusEl.textContent = "3/3 Confirm the publish() transaction in MetaMask…";
      const txHash = await sendContractTx(resp.tx, session.address);

      // Best-effort: rebuild the RAG index so students see the new
      // content in chat immediately. Failure is non-fatal — the
      // announcement is already on-chain.
      let ragChunks = null;
      let ragError = null;
      try {
        const r = await api("/api/rag/rebuild", {
          method: "POST",
          auth: true,
        });
        if (r && r.stats) ragChunks = r.stats.totalChunks;
      } catch (err) {
        ragError = err && err.message ? err.message : "unknown";
      }

      statusEl.className = "status";
      statusEl.textContent = "";

      const rows = [
        ["Transaction", txNode(txHash)],
        ["Content hash", shorten(resp.contentHash), resp.contentHash],
      ];
      if (ragChunks != null) {
        rows.push(["RAG index rebuilt", ragChunks + " chunks", null]);
      } else if (ragError) {
        rows.push(["RAG rebuild", "failed: " + ragError, null]);
      }
      showResultBox(resultEl, "Published successfully", rows, resp.tx);

      form.reset();
      loadFeed();
    } catch (err) {
      statusEl.className = "status error";
      statusEl.textContent = err.message || "Publish failed.";
    } finally {
      submit.disabled = false;
    }
  });
}

// ─────────────────────────────────────────────────────────────────────
// Register document
// ─────────────────────────────────────────────────────────────────────

async function sha256OfFile(file) {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest("SHA-256", buf);
  const bytes = Array.from(new Uint8Array(hashBuf));
  return "0x" + bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function initDocumentForm() {
  const form = $("document-form");
  const statusEl = $("document-status");
  const resultEl = $("document-result");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    statusEl.className = "status info";
    resultEl.hidden = true;
    resultEl.replaceChildren();

    try {
      const data = new FormData(form);
      const title = String(data.get("title") || "").trim();
      const uri = String(data.get("uri") || "").trim();
      const sha256Raw = String(data.get("sha256") || "").trim();
      const file = data.get("file");

      if (!title) throw new Error("Title is required.");
      if (!uri) throw new Error("URI is required.");

      // Either compute SHA-256 from the chosen file, or accept a pasted hash.
      let sha256Hash;
      if (file && file instanceof File && file.size > 0) {
        statusEl.textContent =
          "1/3 Computing SHA-256 of " +
          file.name +
          " (" +
          file.size +
          " bytes)…";
        sha256Hash = await sha256OfFile(file);
      } else if (/^0x[0-9a-fA-F]{64}$/.test(sha256Raw)) {
        sha256Hash = sha256Raw;
      } else {
        throw new Error(
          "Pick a file or paste a SHA-256 hash (0x… 32-byte hex)."
        );
      }

      statusEl.textContent = "2/3 Submitting metadata to backend…";
      const resp = await api("/api/document", {
        method: "POST",
        auth: true,
        body: { title, uri, sha256Hash },
      });

      statusEl.textContent =
        "3/3 Confirm the register() transaction in MetaMask…";
      const txHash = await sendContractTx(resp.tx, session.address);

      statusEl.className = "status";
      statusEl.textContent = "";

      showResultBox(
        resultEl,
        "Document registered successfully",
        [
          ["Transaction", txNode(txHash)],
          ["SHA-256 hash", shorten(sha256Hash), sha256Hash],
        ],
        resp.tx
      );
      form.reset();
    } catch (err) {
      statusEl.className = "status error";
      statusEl.textContent = err.message || "Document registration failed.";
    } finally {
      submit.disabled = false;
    }
  });
}
