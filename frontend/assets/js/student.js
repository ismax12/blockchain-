// Student page logic. Loaded as type="module" so it can dynamic-import
// the viem CDN bundle for ABI-encoding inside contracts.js.

import { sendContractTx } from "./contracts.js";

const { api, getSession } = window.DAA_API;
const { personalSign } = window.DAA_WALLET;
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
// Boot guards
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

  if (session.role !== "STUDENT") {
    const w = $("role-warning");
    w.textContent =
      "Heads-up: your role is " +
      session.role +
      " — acknowledgments are restricted to STUDENT on-chain and will revert.";
    w.hidden = false;
  }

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
    const data = await api("/api/announcements", { auth: true });
    statusEl.textContent =
      (data.count || 0) + " visible announcement(s).";

    if (!data.announcements || data.announcements.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No announcements visible to you yet.";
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
    const revTag = document.createElement("span");
    revTag.className = "tag warn";
    revTag.textContent = "REVOKED";
    head.appendChild(revTag);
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

  const ackBtn = document.createElement("button");
  ackBtn.className = "primary";
  ackBtn.textContent = "I've read this";
  ackBtn.disabled = ann.revoked;

  const ackStatus = document.createElement("p");
  ackStatus.className = "status";

  ackBtn.addEventListener("click", () =>
    acknowledge(ann.id, ackBtn, ackStatus)
  );

  li.appendChild(ackBtn);
  li.appendChild(ackStatus);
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
  statusEl.textContent = "Acknowledged ✓ — tx " + txHash;
  button.textContent = "Acknowledged ✓";
}

function fail(button, statusEl, err) {
  statusEl.className = "status error";
  statusEl.textContent = err.message || "Acknowledge failed.";
  button.disabled = false;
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
      ans.textContent = r.answer || "(no answer)";
      out.appendChild(ans);

      const meta = document.createElement("p");
      meta.className = "answer-meta";
      meta.textContent =
        "Retrieved " +
        (r.retrievedChunks || 0) +
        " chunk(s) · " +
        (r.usedLLM ? "LLM-generated" : "extractive");
      out.appendChild(meta);

      if (r.citations && r.citations.length > 0) {
        const ul = document.createElement("ul");
        ul.className = "citations";
        for (const cite of r.citations) {
          const li = document.createElement("li");
          li.textContent = cite;
          ul.appendChild(li);
        }
        out.appendChild(ul);
      }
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
