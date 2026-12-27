/* Optional FastAPI backend connector with clean local-browser fallback */
window.AIVS_API = (function () {
  let baseUrl = localStorage.getItem("aivs_backend_url") || "http://127.0.0.1:8000";
  let connected = false;
  let capabilities = null;

  async function checkHealth(urlOverride = null) {
    const target = (urlOverride || baseUrl).replace(/\/+$/, "");
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1600);
      const res = await fetch(`${target}/api/health`, { signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        baseUrl = target;
        localStorage.setItem("aivs_backend_url", target);
        connected = true;
        capabilities = data.capabilities || null;
        return { connected: true, data };
      }
    } catch {
      // Backend optional when deployed statically on GitHub Pages
    }
    connected = false;
    return { connected: false, data: null };
  }

  async function syncProjectToBackend(project) {
    if (!connected) throw new Error("Backend not connected");
    const res = await fetch(`${baseUrl}/api/projects/${encodeURIComponent(project.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(project),
    });
    if (!res.ok) throw new Error(`Sync failed (${res.status})`);
    return res.json();
  }

  async function triggerServerRender(project) {
    if (!connected) throw new Error("Backend server is not connected. Start FastAPI backend to render MP4.");
    await syncProjectToBackend(project);
    const res = await fetch(`${baseUrl}/api/render/${encodeURIComponent(project.id)}/export`, { method: "POST" });
    if (!res.ok) throw new Error(`Render start failed (${res.status})`);
    return res.json();
  }

  async function pollJob(jobId) {
    const res = await fetch(`${baseUrl}/api/analyze/jobs/${encodeURIComponent(jobId)}`);
    if (!res.ok) throw new Error(`Job poll failed (${res.status})`);
    return res.json();
  }

  return {
    getBaseUrl: () => baseUrl,
    setBaseUrl: (u) => { baseUrl = u.replace(/\/+$/, ""); localStorage.setItem("aivs_backend_url", baseUrl); },
    isConnected: () => connected,
    getCapabilities: () => capabilities,
    checkHealth,
    syncProjectToBackend,
    triggerServerRender,
    pollJob,
  };
})();
