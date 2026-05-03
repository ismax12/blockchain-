// Tiny API client used by every frontend page.
// Reads/writes the SIWE session in localStorage and surfaces non-2xx
// responses as readable Error messages.

(function () {
  const API_BASE = "http://localhost:3001";
  const SESSION_KEY = "daa.session";

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      // Drop expired sessions.
      if (s.expiresAt && new Date(s.expiresAt).getTime() < Date.now()) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch {
      return null;
    }
  }

  function setSession(session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  async function api(path, opts = {}) {
    const { method = "GET", body, auth = false } = opts;
    const headers = { "Content-Type": "application/json" };

    if (auth) {
      const s = getSession();
      if (!s || !s.token) throw new Error("Not signed in.");
      headers.Authorization = "Bearer " + s.token;
    }

    let resp;
    try {
      resp = await fetch(API_BASE + path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new Error(
        "Backend unreachable at " + API_BASE + " (" + err.message + ")"
      );
    }

    let json = null;
    try {
      json = await resp.json();
    } catch {
      /* response had no JSON body */
    }

    if (!resp.ok) {
      const msg =
        (json && (json.error || json.message)) || "HTTP " + resp.status;
      throw new Error(msg);
    }
    return json;
  }

  window.DAA_API = {
    API_BASE,
    SESSION_KEY,
    api,
    getSession,
    setSession,
    clearSession,
  };
})();
