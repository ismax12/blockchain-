(function () {
  const { api } = window.DAA_API;
  const { connectWallet, personalSign } = window.DAA_WALLET;

  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");

  const statusEl = document.getElementById("link-status");
  const resultEl = document.getElementById("link-result");
  const button = document.getElementById("link-btn");
  const previewEl = document.getElementById("link-preview");
  const codeEl = document.getElementById("link-code");
  const urlEl = document.getElementById("link-url");
  const qrEl = document.getElementById("link-qr");

  const QR_VERSION = 5;
  const QR_SIZE = 21 + (QR_VERSION - 1) * 4;
  const QR_DATA_CODEWORDS = 108;
  const QR_ECC_CODEWORDS = 26;
  const QR_CAPACITY_BYTES = 106;
  const GF_EXP = new Array(512);
  const GF_LOG = new Array(256);

  (function initGaloisField() {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < GF_EXP.length; i += 1) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMultiply(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const root = GF_EXP[i];
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMultiply(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, degree) {
    const generator = rsGenerator(degree);
    const message = data.concat(new Array(degree).fill(0));
    for (let i = 0; i < data.length; i += 1) {
      const factor = message[i];
      if (factor === 0) continue;
      for (let j = 0; j < generator.length; j += 1) {
        message[i + j] ^= gfMultiply(generator[j], factor);
      }
    }
    return message.slice(data.length);
  }

  function appendBits(out, value, length) {
    for (let i = length - 1; i >= 0; i -= 1) {
      out.push(((value >>> i) & 1) === 1);
    }
  }

  function dataCodewordsFor(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    if (bytes.length > QR_CAPACITY_BYTES) {
      throw new Error("Link is too long for the local QR preview.");
    }

    const bits = [];
    appendBits(bits, 0x4, 4);
    appendBits(bits, bytes.length, 8);
    for (const byte of bytes) appendBits(bits, byte, 8);

    const capacityBits = QR_DATA_CODEWORDS * 8;
    appendBits(bits, 0, Math.min(4, capacityBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(false);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let value = 0;
      for (let j = 0; j < 8; j += 1) {
        value = (value << 1) | (bits[i + j] ? 1 : 0);
      }
      data.push(value);
    }

    let pad = 0xec;
    while (data.length < QR_DATA_CODEWORDS) {
      data.push(pad);
      pad = pad === 0xec ? 0x11 : 0xec;
    }
    return data;
  }

  function formatBits(mask) {
    const errorCorrectionLow = 1;
    const data = (errorCorrectionLow << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i += 1) {
      rem = (rem << 1) ^ (((rem >>> 9) & 1) ? 0x537 : 0);
    }
    return ((data << 10) | (rem & 0x3ff)) ^ 0x5412;
  }

  function qrMatrixFor(text) {
    const matrix = Array.from({ length: QR_SIZE }, () =>
      new Array(QR_SIZE).fill(false)
    );
    const reserved = Array.from({ length: QR_SIZE }, () =>
      new Array(QR_SIZE).fill(false)
    );

    function inBounds(x, y) {
      return x >= 0 && y >= 0 && x < QR_SIZE && y < QR_SIZE;
    }

    function setModule(x, y, dark, isFunction) {
      if (!inBounds(x, y)) return;
      matrix[y][x] = dark;
      if (isFunction) reserved[y][x] = true;
    }

    function drawFinder(left, top) {
      for (let y = -1; y <= 7; y += 1) {
        for (let x = -1; x <= 7; x += 1) {
          const xx = left + x;
          const yy = top + y;
          if (!inBounds(xx, yy)) continue;
          const inPattern = x >= 0 && x <= 6 && y >= 0 && y <= 6;
          const dark =
            inPattern &&
            (x === 0 ||
              x === 6 ||
              y === 0 ||
              y === 6 ||
              (x >= 2 && x <= 4 && y >= 2 && y <= 4));
          setModule(xx, yy, dark, true);
        }
      }
    }

    function drawAlignment(cx, cy) {
      for (let y = -2; y <= 2; y += 1) {
        for (let x = -2; x <= 2; x += 1) {
          const distance = Math.max(Math.abs(x), Math.abs(y));
          setModule(cx + x, cy + y, distance === 2 || distance === 0, true);
        }
      }
    }

    function reserveFormatAreas() {
      for (let i = 0; i <= 5; i += 1) setModule(8, i, false, true);
      setModule(8, 7, false, true);
      setModule(8, 8, false, true);
      setModule(7, 8, false, true);
      for (let i = 9; i < 15; i += 1) setModule(14 - i, 8, false, true);
      for (let i = 0; i < 8; i += 1) setModule(QR_SIZE - 1 - i, 8, false, true);
      for (let i = 8; i < 15; i += 1) setModule(8, QR_SIZE - 15 + i, false, true);
    }

    function drawFormatAreas(mask) {
      const bits = formatBits(mask);
      const bit = (i) => ((bits >>> i) & 1) === 1;

      for (let i = 0; i <= 5; i += 1) setModule(8, i, bit(i), true);
      setModule(8, 7, bit(6), true);
      setModule(8, 8, bit(7), true);
      setModule(7, 8, bit(8), true);
      for (let i = 9; i < 15; i += 1) setModule(14 - i, 8, bit(i), true);
      for (let i = 0; i < 8; i += 1) setModule(QR_SIZE - 1 - i, 8, bit(i), true);
      for (let i = 8; i < 15; i += 1) setModule(8, QR_SIZE - 15 + i, bit(i), true);
      setModule(8, QR_SIZE - 8, true, true);
    }

    drawFinder(0, 0);
    drawFinder(QR_SIZE - 7, 0);
    drawFinder(0, QR_SIZE - 7);
    drawAlignment(30, 30);
    for (let i = 8; i < QR_SIZE - 8; i += 1) {
      const dark = i % 2 === 0;
      setModule(i, 6, dark, true);
      setModule(6, i, dark, true);
    }
    reserveFormatAreas();
    setModule(8, QR_SIZE - 8, true, true);

    const data = dataCodewordsFor(text);
    const codewords = data.concat(rsRemainder(data, QR_ECC_CODEWORDS));
    const bits = [];
    for (const word of codewords) appendBits(bits, word, 8);

    const mask = 0;
    let bitIndex = 0;
    let upward = true;
    for (let right = QR_SIZE - 1; right >= 1; right -= 2) {
      if (right === 6) right -= 1;
      for (let vert = 0; vert < QR_SIZE; vert += 1) {
        const y = upward ? QR_SIZE - 1 - vert : vert;
        for (let j = 0; j < 2; j += 1) {
          const x = right - j;
          if (reserved[y][x]) continue;
          let dark = bitIndex < bits.length ? bits[bitIndex] : false;
          if ((x + y) % 2 === mask) dark = !dark;
          matrix[y][x] = dark;
          bitIndex += 1;
        }
      }
      upward = !upward;
    }

    drawFormatAreas(mask);
    return matrix;
  }

  function renderQr(text) {
    if (!qrEl) return;
    const matrix = qrMatrixFor(text);
    const border = 4;
    const viewSize = matrix.length + border * 2;
    const modules = [];

    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix.length; x += 1) {
        if (matrix[y][x]) {
          modules.push(`M${x + border},${y + border}h1v1h-1z`);
        }
      }
    }

    qrEl.innerHTML =
      `<svg viewBox="0 0 ${viewSize} ${viewSize}" role="img" ` +
      `aria-label="QR code for Telegram link">` +
      `<rect width="${viewSize}" height="${viewSize}" fill="#fff"/>` +
      `<path d="${modules.join(" ")}" fill="#050816"/>` +
      `</svg>`;
  }

  function canonicalLinkUrl() {
    const url = new URL(window.location.href);
    if (/\/telegram-link(?:\.html)?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(
        /\/telegram-link(?:\.html)?$/,
        "/telegram-link"
      );
    } else {
      url.pathname = "/telegram-link";
    }
    url.search = "";
    url.searchParams.set("code", code);
    url.hash = "";
    return url.toString();
  }

  function renderLinkPreview() {
    if (!previewEl) return;
    if (!code) {
      previewEl.hidden = true;
      return;
    }

    const linkUrl = canonicalLinkUrl();
    codeEl.textContent = code;
    urlEl.href = linkUrl;
    urlEl.textContent = linkUrl;
    previewEl.hidden = false;

    try {
      renderQr(linkUrl);
    } catch (err) {
      if (qrEl) {
        qrEl.textContent = "QR preview unavailable";
        qrEl.title = err.message || "QR preview unavailable";
      }
    }
  }

  function setStatus(message, kind) {
    statusEl.className = "status " + (kind || "info");
    statusEl.textContent = message;
  }

  function appendKv(label, value) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value || "-";
    resultEl.appendChild(dt);
    resultEl.appendChild(dd);
  }

  function buildMessage(address) {
    return (
      "Link Telegram account to wallet " +
      address +
      " for Decentralised Academic Assistant. Code: " +
      code
    );
  }

  async function linkWallet() {
    button.disabled = true;
    resultEl.hidden = true;
    resultEl.replaceChildren();
    setStatus("Connect MetaMask...", "info");

    try {
      const address = await connectWallet();
      const message = buildMessage(address);
      setStatus("Sign the Telegram link message in MetaMask...", "info");
      const signature = await personalSign(message, address);

      setStatus("Verifying signature with the backend...", "info");
      const r = await api("/api/telegram/link/verify", {
        method: "POST",
        body: { code, address, message, signature },
      });

      appendKv("Linked wallet", r.address);
      appendKv("Role", r.role);
      appendKv("Group", r.groupId);
      appendKv("Telegram id", r.telegramId);
      resultEl.hidden = false;
      setStatus("Wallet linked. Return to Telegram and use /whoami.", "success");
    } catch (err) {
      setStatus(err.message || "Link failed.", "error");
      button.disabled = false;
    }
  }

  if (!code) {
    renderLinkPreview();
    setStatus("Open Telegram and send /link to the assistant bot to get your one-time link.", "info");
    button.disabled = true;
  } else {
    renderLinkPreview();
    setStatus("Ready to link code " + code + ".", "info");
    button.disabled = false;
    button.addEventListener("click", linkWallet);
  }
})();
