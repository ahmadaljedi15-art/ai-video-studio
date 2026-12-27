/* Optional FastAPI FFmpeg Backend Connector */
window.AIVS_API = (function () {
  let baseUrl = localStorage.getItem("aivs_backend_url") || "http://127.0.0.1:8000";
  let connected = false;

  async function checkHealth(urlOverride = null) {
    const target = (urlOverride || baseUrl).replace(/\/+$/, "");
    try {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 1400);
      const res = await fetch(`${target}/api/health`, { signal: ctrl.signal });
      if (res.ok) {
        baseUrl = target;
        localStorage.setItem("aivs_backend_url", target);
        connected = true;
        return true;
      }
    } catch { /* standalone browser mode */ }
    connected = false;
    return false;
  }

  return { getBaseUrl: () => baseUrl, isConnected: () => connected, checkHealth };
})();
