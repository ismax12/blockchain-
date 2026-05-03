// Professor dashboard logic. Module so it can dynamic-import contracts.js
// (which itself dynamic-imports viem from the CDN for ABI encoding +
// keccak256 of typed group/category names).

import { sendContractTx, keccakOf } from "./contracts.js";

const { api, getSession } = window.DAA_API;
const { signOut } = window.DAA_AUTH;

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

const $ = (id) => document.getElementById(id);

function shorten(hex, head = 6, tail = 4) {
  if (typeof hex !== "string") return String(hex);
  if (hex.length <= head + tail + 2) return hex;
  return hex.slice(0, head + 2) + "…" + hex.slice(-tail);
}

function formatTimestamp(unix) {
  if (!unix) return "—";
  return new Date(unix * 1000).toLocaleString();
}

function appendKv(dl, label, value) {
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value ?? "—";
  dl.appendChild(dt);
  dl.appendChild(dd);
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

  $("addr").textContent = session.address;
  $("role").textContent = session.role;
  $("group").textContent =
    session.groupId === ZERO_BYTES32 ? "BROADCAST (no group)" : session.groupId;

  if (session.role !== "PROFESSOR" && session.role !== "ADMIN") {
    const w = $("role-warning");
    w.textContent =
      "Heads-up: your role is " +
      session.role +
      " — publish() and register() are restricted to PROFESSOR_ROLE and will revert on-chain.";
    w.hidden = false;
  }

  initFeed();
  initPublishForm();
  initDocumentForm();
}

$("logout-btn").addEventListener("click", () => {
  signOut();
  window.location.href = "index.html";
});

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
    const data = await api("/api/announcements", { auth: true });
    statusEl.textContent = (data.count || 0) + " announcement(s) on-chain.";
    if (!data.announcements || data.announcements.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Nothing published yet.";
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

function renderAnnouncement(ann) {
  const li = document.createElement("li");
  li.className = "announcement" + (ann.revoked ? " revoked" : "");

  const head = document.createElement("div");
  head.className = "announcement-head";

  const title = document.createElement("strong");
  title.textContent = "Announcement #" + ann.id;
  head.appendChild(title);

  const groupTag = document.createElement("span");
  groupTag.className = "tag";
  groupTag.textContent =
    ann.groupId === ZERO_BYTES32 ? "BROADCAST" : "GROUP " + shorten(ann.groupId);
  head.appendChild(groupTag);

  if (ann.revoked) {
    const r = document.createElement("span");
    r.className = "tag warn";
    r.textContent = "REVOKED";
    head.appendChild(r);
  }
  li.appendChild(head);

  const dl = document.createElement("dl");
  dl.className = "kv";
  appendKv(dl, "Author", ann.author);
  appendKv(dl, "Category", ann.category);
  appendKv(dl, "Content hash", ann.contentHash);
  appendKv(dl, "URI", ann.uri);
  appendKv(dl, "Published at", formatTimestamp(ann.timestamp));
  li.appendChild(dl);
  return li;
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
  const txOut = $("publish-tx");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    statusEl.className = "status info";
    statusEl.textContent = "1/3 Resolving fields…";
    txOut.hidden = true;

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

      txOut.hidden = false;
      txOut.textContent = JSON.stringify(resp.tx, null, 2);

      statusEl.textContent = "3/3 Confirm the publish() transaction in MetaMask…";
      const txHash = await sendContractTx(resp.tx, session.address);

      statusEl.className = "status success";
      statusEl.textContent =
        "Published ✓ — tx " +
        txHash +
        " (contentHash=" +
        shorten(resp.contentHash) +
        ")";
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
  const txOut = $("document-tx");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    statusEl.className = "status info";
    txOut.hidden = true;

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

      txOut.hidden = false;
      txOut.textContent = JSON.stringify(resp.tx, null, 2);

      statusEl.textContent =
        "3/3 Confirm the register() transaction in MetaMask…";
      const txHash = await sendContractTx(resp.tx, session.address);

      statusEl.className = "status success";
      statusEl.textContent =
        "Registered ✓ — tx " +
        txHash +
        " (sha256=" +
        shorten(sha256Hash) +
        ")";
      form.reset();
    } catch (err) {
      statusEl.className = "status error";
      statusEl.textContent = err.message || "Document registration failed.";
    } finally {
      submit.disabled = false;
    }
  });
}
