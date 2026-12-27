/* Reactive Store with IndexedDB persistence, Autosave, Undo/Redo, and orphan cleanup */
window.AIVS_STORE = (function () {
  const DB_NAME = "ai_video_studio_v2_db";
  const STORE_NAME = "projects";
  const MAX_HISTORY = 40;

  let currentProject = null;
  let undoStack = [];
  let redoStack = [];
  let listeners = [];
  let autosaveTimer = null;
  let saveState = "saved";
  const runtimeUrls = new Map();

  function openDb() {
    return new Promise((resolve) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  async function saveDb(project) {
    try {
      const db = await openDb();
      if (!db) {
        localStorage.setItem("aivs_v2_project", JSON.stringify(project));
        return;
      }
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(project);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      localStorage.setItem("aivs_v2_project", JSON.stringify(project));
    }
  }

  async function loadAll() {
    try {
      const db = await openDb();
      if (!db) {
        const raw = localStorage.getItem("aivs_v2_project");
        return raw ? [JSON.parse(raw)] : [];
      }
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "")));
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  function sanitizeOrphanClips(project) {
    const validIds = new Set((project.assets || []).map((a) => a.id));
    (project.tracks || []).forEach((t) => {
      if (t.type === "video" || t.type === "overlay" || t.type === "audio") {
        t.clips = (t.clips || []).filter((c) => !c.assetId || validIds.has(c.assetId));
      }
    });
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function notify() {
    listeners.forEach((fn) => fn(currentProject, { saveState, canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 }));
  }

  function scheduleSave() {
    saveState = "saving";
    notify();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      if (!currentProject) return;
      currentProject.updatedAt = new Date().toISOString();
      await saveDb(currentProject);
      saveState = "saved";
      notify();
    }, 300);
  }

  return {
    subscribe(fn) {
      listeners.push(fn);
      return () => { listeners = listeners.filter((x) => x !== fn); };
    },
    get: () => currentProject,
    setProject(project, resetHistory = true) {
      sanitizeOrphanClips(project);
      currentProject = project;
      if (resetHistory) { undoStack = []; redoStack = []; }
      scheduleSave();
    },
    commit(fn) {
      if (!currentProject) return;
      undoStack.push(clone(currentProject));
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack = [];
      fn(currentProject);
      sanitizeOrphanClips(currentProject);
      currentProject.historyCount = undoStack.length;
      scheduleSave();
    },
    undo() {
      if (!undoStack.length) return false;
      redoStack.push(clone(currentProject));
      currentProject = undoStack.pop();
      scheduleSave();
      return true;
    },
    redo() {
      if (!redoStack.length) return false;
      undoStack.push(clone(currentProject));
      currentProject = redoStack.pop();
      scheduleSave();
      return true;
    },
    setRuntimeUrl(id, url) { runtimeUrls.set(id, url); },
    getRuntimeUrl(id) { return runtimeUrls.get(id) || null; },
    async init() {
      const list = await loadAll();
      if (list.length > 0) {
        currentProject = list[0];
        sanitizeOrphanClips(currentProject);
        (currentProject.assets || []).forEach((a) => {
          if (!a.streamUrl && !runtimeUrls.has(a.id)) a.missing = true;
        });
      } else {
        currentProject = window.AIVS_SCHEMA.createProject("مشروعي الأول");
        await saveDb(currentProject);
      }
      notify();
      return currentProject;
    },
  };
})();
