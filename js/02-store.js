/* Reactive store with IndexedDB persistence, Autosave, and Undo/Redo history stack */
window.AIVS_STORE = (function () {
  const DB_NAME = "ai_video_studio_db";
  const STORE_NAME = "projects";
  const MAX_HISTORY = 40;

  let currentProject = null;
  let undoStack = [];
  let redoStack = [];
  let listeners = [];
  let autosaveTimer = null;
  let saveState = "saved";

  // Transient runtime object URLs (not serialized into JSON)
  const runtimeUrls = new Map();

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveToIndexedDb(project) {
    try {
      const db = await openDb();
      if (!db) {
        localStorage.setItem("aivs_current_project", JSON.stringify(project));
        return;
      }
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(project);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn("IndexedDB save fallback:", err);
      localStorage.setItem("aivs_current_project", JSON.stringify(project));
    }
  }

  async function loadAllProjects() {
    try {
      const db = await openDb();
      if (!db) {
        const raw = localStorage.getItem("aivs_current_project");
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

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function notify() {
    listeners.forEach((fn) => fn(currentProject, { saveState, canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 }));
  }

  function scheduleAutosave() {
    saveState = "saving...";
    notify();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      if (!currentProject) return;
      currentProject.updatedAt = new Date().toISOString();
      await saveToIndexedDb(currentProject);
      saveState = "saved";
      notify();
    }, 350);
  }

  return {
    subscribe(fn) {
      listeners.push(fn);
      return () => { listeners = listeners.filter((x) => x !== fn); };
    },
    get() {
      return currentProject;
    },
    setProject(project, resetHistory = true) {
      currentProject = project;
      if (resetHistory) {
        undoStack = [];
        redoStack = [];
      }
      scheduleAutosave();
    },
    commit(mutatorFn) {
      if (!currentProject) return;
      undoStack.push(clone(currentProject));
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack = [];
      mutatorFn(currentProject);
      currentProject.historyCount = undoStack.length;
      scheduleAutosave();
    },
    undo() {
      if (!undoStack.length) return false;
      redoStack.push(clone(currentProject));
      currentProject = undoStack.pop();
      scheduleAutosave();
      return true;
    },
    redo() {
      if (!redoStack.length) return false;
      undoStack.push(clone(currentProject));
      currentProject = redoStack.pop();
      scheduleAutosave();
      return true;
    },
    setRuntimeUrl(assetId, url) {
      runtimeUrls.set(assetId, url);
    },
    getRuntimeUrl(assetId) {
      return runtimeUrls.get(assetId) || null;
    },
    loadAllProjects,
    async init() {
      const existing = await loadAllProjects();
      if (existing.length > 0) {
        currentProject = existing[0];
        // Mark local browser-only assets without objectURL as needing relink on fresh reload
        (currentProject.assets || []).forEach((a) => {
          if (!a.streamUrl && !runtimeUrls.has(a.id)) {
            a.missing = true;
          }
        });
      } else {
        currentProject = window.AIVS_SCHEMA.createProject("My First AI Edit");
        await saveToIndexedDb(currentProject);
      }
      notify();
      return currentProject;
    },
  };
})();
