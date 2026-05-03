// Public document-verifier page. No login required.
// Browser computes SHA-256 of a chosen/dropped file via crypto.subtle and
// asks GET /api/document/:hash for the on-chain record.

(function () {
  const { api } = window.DAA_API;
  const $ = (id) => document.getElementById(id);

  const dropzone = $("dropzone");
  const fileInput = $("file-input");
  const hashLine = $("hash-line");
  const computedHashEl = $("computed-hash");
  const resultCard = $("result-card");
  const resultTitle = $("result-title");
  const resultStatus = $("result-status");
  const resultMeta = $("result-meta");

  async function sha256OfFile(file) {
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    const bytes = Array.from(new Uint8Array(hashBuf));
    return "0x" + bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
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

  function showResult(title, message, level) {
    resultTitle.textContent = title;
    resultStatus.textContent = message;
    resultStatus.className = "status " + level;
    resultCard.hidden = false;
  }

  function resetResult() {
    resultCard.hidden = true;
    resultMeta.hidden = true;
    resultMeta.replaceChildren();
  }

  async function handleFile(file) {
    if (!file) return;

    resetResult();
    hashLine.hidden = false;
    computedHashEl.textContent = "computing… (" + file.size + " bytes)";

    let hash;
    try {
      hash = await sha256OfFile(file);
    } catch (err) {
      computedHashEl.textContent = "(error)";
      showResult("Error", "Could not hash file: " + err.message, "error");
      return;
    }
    computedHashEl.textContent = hash;

    try {
      const result = await api("/api/document/" + hash);
      if (result && result.exists) {
        showResult(
          "✓ Verified",
          "This document is registered on-chain.",
          "success"
        );
        appendKv(resultMeta, "Title", result.title);
        appendKv(resultMeta, "URI", result.uri);
        appendKv(resultMeta, "Registered by", result.registeredBy);
        appendKv(
          resultMeta,
          "Registered at",
          formatTimestamp(result.registeredAt)
        );
        appendKv(resultMeta, "SHA-256", result.sha256Hash);
        resultMeta.hidden = false;
      } else {
        showResult(
          "✗ Not found",
          "No document with this hash is registered on-chain. " +
            "Either the file has been altered, or it was never registered.",
          "error"
        );
      }
    } catch (err) {
      showResult("Error", "Verification failed: " + err.message, "error");
    }
  }

  // Drag-and-drop wiring.
  ["dragenter", "dragover"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragging");
    })
  );
  ["dragleave", "dragend"].forEach((evt) =>
    dropzone.addEventListener(evt, () =>
      dropzone.classList.remove("dragging")
    )
  );
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragging");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  // File picker wiring.
  fileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleFile(file);
  });
})();
