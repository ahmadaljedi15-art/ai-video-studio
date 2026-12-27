/* AI Video Studio — Main Interactive UI Controller */
(function () {
  const SCHEMA = window.AIVS_SCHEMA;
  const STORE = window.AIVS_STORE;
  const TL = window.AIVS_TIMELINE;
  const DIR = window.AIVS_DIRECTOR;
  const MEDIA = window.AIVS_MEDIA;
  const API = window.AIVS_API;

  let activePage = "dashboard";
  let rightTab = "inspector";
  let selectedClipId = null;
  let playhead = 0;
  let isPlaying = false;
  let rafId = null;
  let lastTick = 0;
  let zoomPx = 56; // pixels per second
  let chatMessages = [
    { role: "ai", text: "أهلاً! أنا مساعد المونتاج الذكي. أعطني أي أمر مثل: \"اجعله مناسب ليوتيوب شورتس 9:16\" أو \"Make this more cinematic\" أو \"اخفض الموسيقى\"." },
  ];

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window._aivsToast);
    window._aivsToast = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function populateSelects() {
    const catOpts = SCHEMA.VIDEO_CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join("");
    const objOpts = SCHEMA.EDITING_OBJECTIVES.map((o) => `<option value="${o.id}">${o.label}</option>`).join("");
    ["#autoCategory", "#dashCategory"].forEach((s) => { const el = $(s); if (el) el.innerHTML = catOpts; });
    const objEl = $("#autoObjective");
    if (objEl) objEl.innerHTML = objOpts;
  }

  function switchPage(pageId) {
    activePage = pageId;
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.page === pageId));
    $$(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${pageId}`));
    renderAll();
  }

  function renderHeader(project, meta) {
    $("#projectTitleInput").value = project.name || "";
    $("#saveIndicator").textContent = meta.saveState === "saved" ? "Autosaved" : "Saving...";
    $("#btnUndo").disabled = !meta.canUndo;
    $("#btnRedo").disabled = !meta.canRedo;
    const pill = $("#backendPill");
    if (API.isConnected()) {
      pill.textContent = "Server Ready (FFmpeg)";
      pill.className = "status-pill ok";
    } else {
      pill.textContent = "Browser Local Mode";
      pill.className = "status-pill warn";
    }
  }

  function renderDashboard(project) {
    const totalDur = TL.getTotalDuration(project);
    const clipCount = project.tracks.reduce((sum, t) => sum + t.clips.length, 0);
    $("#statAssets").textContent = project.assets.length;
    $("#statClips").textContent = clipCount;
    $("#statDuration").textContent = MEDIA.fmtTime(totalDur);
    $("#statDecisions").textContent = (project.aiDecisions || []).length;
    $("#dashCategory").value = project.category;

    const decBox = $("#dashDecisions");
    if (!(project.aiDecisions || []).length) {
      decBox.innerHTML = `<div style="color:var(--text-2);font-size:12px">No AI editing decisions yet. Import a video and run AI Auto Edit.</div>`;
    } else {
      decBox.innerHTML = project.aiDecisions.slice(0, 6).map((d) => `
        <div style="padding:8px;border-bottom:1px solid var(--border)">
          <div style="font-weight:600;font-size:12px">${escapeHtml(d.summary)}</div>
          <div style="color:var(--text-2);font-size:11px;margin-top:2px">${escapeHtml(d.rationale)}</div>
        </div>
      `).join("");
    }
  }

  function renderMediaCards(containerId, project, compact = false) {
    const box = $(containerId);
    if (!box) return;
    if (!project.assets.length) {
      box.innerHTML = `<div style="color:var(--text-2);font-size:12px;padding:10px">No media imported yet.</div>`;
      return;
    }
    box.innerHTML = project.assets.map((a) => `
      <div class="media-card">
        <div class="media-thumb">
          ${a.thumbnailUrl ? `<img src="${a.thumbnailUrl}" alt="${escapeHtml(a.name)}">` : `<span>${a.mediaType.toUpperCase()}</span>`}
          <span class="media-badge">${MEDIA.fmtTime(a.duration)}</span>
        </div>
        <div class="media-meta">
          <div class="media-name" title="${escapeHtml(a.name)}">${escapeHtml(a.name)}</div>
          <div class="media-info">${a.mediaType} ${a.width ? `• ${a.width}×${a.height}` : ""} ${a.missing ? "• Missing file" : ""}</div>
          ${compact ? `<button class="btn btn-sm" data-add-asset="${a.id}" style="margin-top:4px;justify-content:center">+ Add to Timeline</button>` : `
          <div style="display:flex;gap:4px;margin-top:4px">
            <button class="btn btn-sm" data-add-asset="${a.id}" style="flex:1;justify-content:center">+ Timeline</button>
            <button class="btn btn-sm btn-danger" data-del-asset="${a.id}">✕</button>
          </div>`}
        </div>
      </div>
    `).join("");

    box.querySelectorAll("[data-add-asset]").forEach((btn) => {
      btn.onclick = () => {
        const asset = project.assets.find((x) => x.id === btn.dataset.addAsset);
        if (!asset) return;
        STORE.commit((p) => {
          const clip = TL.addClipFromAsset(p, asset);
          if (clip) selectedClipId = clip.id;
        });
        toast(`Added ${asset.name} to timeline`);
        switchPage("editor");
      };
    });
    box.querySelectorAll("[data-del-asset]").forEach((btn) => {
      btn.onclick = () => {
        STORE.commit((p) => { p.assets = p.assets.filter((x) => x.id !== btn.dataset.delAsset); });
        toast("Removed asset from library");
      };
    });
  }

  function renderPreview(project) {
    const frame = $("#previewFrame");
    const vid = $("#previewVideo");
    const img = $("#previewImg");
    const empty = $("#previewEmpty");
    const capEl = $("#previewCaption");
    const ratio = project.renderSettings.aspectRatio || "16:9";

    const ratioMap = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1], "4:5": [4, 5] };
    const [rw, rh] = ratioMap[ratio] || [16, 9];
    frame.style.aspectRatio = `${rw} / ${rh}`;
    if (rh > rw) { frame.style.height = "100%"; frame.style.width = "auto"; }
    else { frame.style.width = "100%"; frame.style.height = "auto"; }

    const vTrack = project.tracks.find((t) => t.type === "video" && t.visible);
    const activeClip = vTrack ? vTrack.clips.find((c) => playhead >= c.timelineStart && playhead < c.timelineStart + c.duration) : null;

    if (activeClip) {
      const url = STORE.getRuntimeUrl(activeClip.assetId) || (project.assets.find((a) => a.id === activeClip.assetId) || {}).streamUrl;
      if (url) {
        empty.style.display = "none";
        img.style.display = "none";
        vid.style.display = "block";
        if (vid.dataset.srcUrl !== url) {
          vid.src = url;
          vid.dataset.srcUrl = url;
        }
        const targetTime = activeClip.sourceIn + (playhead - activeClip.timelineStart) * (activeClip.speed || 1);
        if (Math.abs(vid.currentTime - targetTime) > 0.25) vid.currentTime = targetTime;
        vid.volume = activeClip.muted ? 0 : Math.min(1, activeClip.volume ?? 1);
        const col = activeClip.color || {};
        vid.style.filter = `brightness(${1 + (col.brightness || 0)}) contrast(${col.contrast ?? 1}) saturate(${col.saturation ?? 1})`;
        vid.style.opacity = activeClip.transform?.opacity ?? 1;
        if (isPlaying && vid.paused) vid.play().catch(() => {});
        if (!isPlaying && !vid.paused) vid.pause();
      } else {
        vid.style.display = "none";
        empty.style.display = "block";
        empty.textContent = "Source video needs relinking in local browser mode (re-import file).";
      }
    } else {
      vid.style.display = "none";
      vid.pause();
      img.style.display = "none";
      empty.style.display = "block";
      empty.textContent = project.assets.length ? "Playhead outside clips — press Play or select a clip." : "Import media & run AI Auto Edit or drag clips onto the timeline.";
    }

    const capTrack = project.tracks.find((t) => t.type === "caption" && t.visible);
    const activeCap = capTrack ? capTrack.clips.find((c) => playhead >= c.timelineStart && playhead < c.timelineStart + c.duration) : null;
    if (activeCap && activeCap.text) {
      capEl.style.display = "block";
      capEl.textContent = activeCap.text;
      capEl.dir = activeCap.captionStyle?.rtl ? "rtl" : "ltr";
      capEl.style.background = activeCap.captionStyle?.backgroundColor || "rgba(0,0,0,0.68)";
    } else {
      capEl.style.display = "none";
    }

    const total = TL.getTotalDuration(project);
    $("#timecodeDisplay").textContent = `${MEDIA.fmtTime(playhead)} / ${MEDIA.fmtTime(total)}`;
    $("#btnPlayToggle").textContent = isPlaying ? "⏸ Pause" : "▶ Play";
  }

  function renderTimeline(project) {
    const headersEl = $("#trackHeaders");
    const canvasEl = $("#timelineCanvas");
    const total = TL.getTotalDuration(project) + 4;
    const widthPx = Math.max(900, total * zoomPx);
    canvasEl.style.width = `${widthPx}px`;

    headersEl.innerHTML = `<div class="ruler-spacer"></div>` + project.tracks.map((t) => `
      <div class="track-header">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(t.name)}</span>
        <div class="track-toggles">
          <button data-trk-lock="${t.id}" class="${t.locked ? "on" : ""}" title="Lock">🔒</button>
          <button data-trk-mute="${t.id}" class="${t.muted ? "on" : ""}" title="Mute">M</button>
          <button data-trk-vis="${t.id}" class="${t.visible ? "on" : ""}" title="Toggle Visible">V</button>
        </div>
      </div>
    `).join("");

    let rulerHtml = `<div class="time-ruler" id="timeRuler">`;
    const step = zoomPx < 35 ? 2 : 1;
    for (let s = 0; s <= total; s += step) {
      rulerHtml += `<div class="ruler-tick" style="left:${s * zoomPx}px">${s}s</div>`;
    }
    rulerHtml += `</div>`;

    const lanesHtml = project.tracks.map((t) => `
      <div class="track-lane" data-lane="${t.id}">
        ${t.clips.map((c) => {
          const left = c.timelineStart * zoomPx;
          const w = Math.max(22, c.duration * zoomPx);
          return `<div class="clip-el ${c.id === selectedClipId ? "selected" : ""}" data-clip="${c.id}" data-type="${t.type}" style="left:${left}px;width:${w}px" title="${escapeHtml(c.label)} (${c.duration}s)">${escapeHtml(c.text || c.label)}</div>`;
        }).join("")}
      </div>
    `).join("");

    canvasEl.innerHTML = rulerHtml + lanesHtml + `<div class="playhead" id="playheadEl" style="left:${playhead * zoomPx}px"></div>`;

    headersEl.querySelectorAll("[data-trk-lock]").forEach((b) => {
      b.onclick = () => STORE.commit((p) => { const t = TL.findTrack(p, b.dataset.trkLock); if (t) t.locked = !t.locked; });
    });
    headersEl.querySelectorAll("[data-trk-mute]").forEach((b) => {
      b.onclick = () => STORE.commit((p) => { const t = TL.findTrack(p, b.dataset.trkMute); if (t) t.muted = !t.muted; });
    });
    headersEl.querySelectorAll("[data-trk-vis]").forEach((b) => {
      b.onclick = () => STORE.commit((p) => { const t = TL.findTrack(p, b.dataset.trkVis); if (t) t.visible = !t.visible; });
    });

    $("#timeRuler").onclick = (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      playhead = Math.max(0, (e.clientX - rect.left) / zoomPx);
      renderPreview(project);
      $("#playheadEl").style.left = `${playhead * zoomPx}px`;
    };

    canvasEl.querySelectorAll("[data-clip]").forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        selectedClipId = el.dataset.clip;
        renderTimeline(project);
        renderRightPanel(project);
      };
    });
  }

  function renderRightPanel(project) {
    $$(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.rtab === rightTab));
    const body = $("#rightPanelBody");
    if (rightTab === "assistant") {
      body.innerHTML = `
        <div class="chat-log" id="chatLog">
          ${chatMessages.map((m) => `<div class="chat-msg ${m.role}">${escapeHtml(m.text).replace(/\n/g, "<br>")}</div>`).join("")}
        </div>
        <div class="field">
          <textarea id="assistantInput" rows="3" placeholder="Example: Make this cinematic and 9:16 for Shorts..."></textarea>
        </div>
        <button class="btn btn-primary" id="btnSendAssistant" style="width:100%;justify-content:center">Execute AI Command</button>
        <div style="font-size:11px;color:var(--text-2);margin-top:8px">Commands operate directly on the unified timeline and support Undo.</div>
      `;
      $("#btnSendAssistant").onclick = () => {
        const text = ($("#assistantInput").value || "").trim();
        if (!text) return;
        chatMessages.push({ role: "user", text });
        STORE.commit((p) => {
          const res = DIR.runAssistantCommand(p, text, selectedClipId);
          chatMessages.push({ role: "ai", text: res.reply });
        });
      };
      return;
    }

    const { clip } = selectedClipId ? TL.findClip(project, selectedClipId) : { clip: null };
    if (!clip) {
      body.innerHTML = `<div style="color:var(--text-2);font-size:12px">Select any clip on the timeline to edit its speed, volume, color, opacity, or transitions.</div>`;
      return;
    }
    const c = clip.color || SCHEMA.defaultColor();
    body.innerHTML = `
      <div style="font-weight:700;margin-bottom:8px">${escapeHtml(clip.label)}</div>
      <div style="font-size:11px;color:var(--text-2);margin-bottom:10px">Start: ${clip.timelineStart}s • Duration: ${clip.duration}s</div>
      <div class="field"><label>Speed (${clip.speed}x)</label><input type="range" id="inspSpeed" min="0.25" max="3" step="0.05" value="${clip.speed}"></div>
      <div class="field"><label>Volume (${Math.round((clip.volume ?? 1) * 100)}%)</label><input type="range" id="inspVol" min="0" max="2" step="0.05" value="${clip.volume ?? 1}"></div>
      <div class="field"><label>Opacity (${Math.round((clip.transform?.opacity ?? 1) * 100)}%)</label><input type="range" id="inspOpacity" min="0" max="1" step="0.05" value="${clip.transform?.opacity ?? 1}"></div>
      <div class="field"><label>Brightness (${c.brightness})</label><input type="range" id="inspBright" min="-0.5" max="0.5" step="0.02" value="${c.brightness || 0}"></div>
      <div class="field"><label>Contrast (${c.contrast})</label><input type="range" id="inspContrast" min="0.5" max="2" step="0.05" value="${c.contrast ?? 1}"></div>
      <div class="field"><label>Saturation (${c.saturation})</label><input type="range" id="inspSat" min="0" max="2.5" step="0.05" value="${c.saturation ?? 1}"></div>
      <div class="field"><label>Transition In</label>
        <select id="inspTrans">
          <option value="none" ${clip.transitionIn?.type === "none" ? "selected" : ""}>None (Hard Cut)</option>
          <option value="cross_dissolve" ${clip.transitionIn?.type === "cross_dissolve" ? "selected" : ""}>Cross Dissolve</option>
          <option value="fade_black" ${clip.transitionIn?.type === "fade_black" ? "selected" : ""}>Fade from Black</option>
        </select>
      </div>
      ${clip.text !== null && clip.text !== undefined ? `<div class="field"><label>Caption / Text</label><textarea id="inspText" rows="2">${escapeHtml(clip.text)}</textarea></div>` : ""}
      <div style="display:flex;gap:6px;margin-top:8px">
        <button class="btn btn-sm" id="btnDupClip" style="flex:1;justify-content:center">Duplicate</button>
        <button class="btn btn-sm btn-danger" id="btnDelClip" style="flex:1;justify-content:center">Delete</button>
      </div>
    `;

    const bind = (id, fn) => {
      const el = $(id);
      if (el) el.onchange = (e) => STORE.commit((p) => { const found = TL.findClip(p, selectedClipId).clip; if (found) fn(found, e.target.value); });
    };
    bind("#inspSpeed", (cl, v) => { cl.speed = Number(v); cl.duration = Number(((cl.sourceOut - cl.sourceIn) / cl.speed).toFixed(3)); });
    bind("#inspVol", (cl, v) => { cl.volume = Number(v); });
    bind("#inspOpacity", (cl, v) => { cl.transform.opacity = Number(v); });
    bind("#inspBright", (cl, v) => { cl.color.brightness = Number(v); });
    bind("#inspContrast", (cl, v) => { cl.color.contrast = Number(v); });
    bind("#inspSat", (cl, v) => { cl.color.saturation = Number(v); });
    bind("#inspTrans", (cl, v) => { cl.transitionIn = { type: v, duration: v === "none" ? 0 : 0.45 }; });
    bind("#inspText", (cl, v) => { cl.text = v; cl.label = v.slice(0, 22); });
    $("#btnDupClip").onclick = () => STORE.commit((p) => { TL.duplicateClip(p, selectedClipId); });
    $("#btnDelClip").onclick = () => { STORE.commit((p) => { TL.deleteClip(p, selectedClipId, true); selectedClipId = null; }); toast("Clip ripple-deleted"); };
  }

  function renderCaptionsPage(project) {
    const capTrack = project.tracks.find((t) => t.type === "caption");
    const rows = capTrack ? capTrack.clips : [];
    const tbody = $("#captionsTableBody");
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="4" style="color:var(--text-2)">No captions yet. Click "+ Add Caption Cue".</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map((c) => `
      <tr>
        <td>${c.timelineStart.toFixed(1)}s</td>
        <td>${c.duration.toFixed(1)}s</td>
        <td><input type="text" data-cap-edit="${c.id}" value="${escapeHtml(c.text)}" style="background:var(--bg-2);border:1px solid var(--border);padding:5px 8px;border-radius:5px;width:100%"></td>
        <td><button class="btn btn-sm btn-danger" data-cap-del="${c.id}">Delete</button></td>
      </tr>
    `).join("");
    tbody.querySelectorAll("[data-cap-edit]").forEach((inp) => {
      inp.onchange = () => STORE.commit((p) => { const cl = TL.findClip(p, inp.dataset.capEdit).clip; if (cl) { cl.text = inp.value; cl.captionStyle.rtl = /[\u0600-\u06FF]/.test(inp.value); } });
    });
    tbody.querySelectorAll("[data-cap-del]").forEach((b) => {
      b.onclick = () => STORE.commit((p) => { TL.deleteClip(p, b.dataset.capDel, false); });
    });
  }

  function renderExportPage(project) {
    $("#expRes").value = project.renderSettings.resolution;
    $("#expAspect").value = project.renderSettings.aspectRatio;
    $("#expFps").value = String(project.renderSettings.fps);
    const dur = TL.getTotalDuration(project);
    const mbps = project.renderSettings.resolution === "4k" ? 28 : project.renderSettings.resolution === "1440p" ? 14 : project.renderSettings.resolution === "1080p" ? 8 : 4;
    $("#expEstSize").textContent = `${((dur * mbps) / 8).toFixed(1)} MB (estimated)`;
  }

  function renderAll(project = STORE.get(), meta = { saveState: "saved", canUndo: false, canRedo: false }) {
    if (!project) return;
    renderHeader(project, meta);
    if (activePage === "dashboard") renderDashboard(project);
    if (activePage === "media") renderMediaCards("#mediaLibraryGrid", project, false);
    if (activePage === "editor") {
      renderMediaCards("#editorMediaList", project, true);
      renderPreview(project);
      renderTimeline(project);
      renderRightPanel(project);
    }
    if (activePage === "captions") renderCaptionsPage(project);
    if (activePage === "export") renderExportPage(project);
    if (activePage === "auto") {
      $("#autoCategory").value = project.preferences.category || project.category;
      $("#autoObjective").value = project.preferences.objective;
      $("#autoPlanOut").textContent = project.lastPlan ? JSON.stringify(project.lastPlan, null, 2) : "Click 'Generate AI Editing Plan' to preview structured editing decisions.";
    }
    if (activePage === "audio") {
      $("#audioMasterVol").value = project.audioMix.masterVolume;
      $("#audioDuckEnabled").checked = project.audioMix.musicDuckingEnabled;
      $("#audioDuckDb").value = project.audioMix.musicDuckingDb;
      $("#audioLufs").value = project.audioMix.normalizeLufs;
    }
    if (activePage === "settings") {
      $("#backendUrlInput").value = API.getBaseUrl();
      $("#backendStatusBox").textContent = API.isConnected()
        ? `Connected to ${API.getBaseUrl()} — capabilities: ${JSON.stringify(API.getCapabilities())}`
        : "Not connected to FastAPI server. Running in standalone Browser Local Mode (GitHub Pages compatible).";
    }
  }

  function tickPlayback(ts) {
    if (!isPlaying) return;
    const project = STORE.get();
    if (!lastTick) lastTick = ts;
    const dt = (ts - lastTick) / 1000;
    lastTick = ts;
    playhead += dt;
    const total = TL.getTotalDuration(project);
    if (playhead >= total) {
      playhead = 0;
      isPlaying = false;
    }
    renderPreview(project);
    const ph = $("#playheadEl");
    if (ph) ph.style.left = `${playhead * zoomPx}px`;
    if (isPlaying) rafId = requestAnimationFrame(tickPlayback);
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    toast(`Importing ${files.length} file(s)...`);
    for (const f of files) {
      const asset = await MEDIA.importFile(f);
      STORE.commit((p) => { p.assets.push(asset); });
    }
    toast(`Imported ${files.length} file(s) successfully`);
  }

  function wireEvents() {
    $$(".nav-item").forEach((b) => { b.onclick = () => switchPage(b.dataset.page); });
    $$(".tab-btn").forEach((b) => {
      b.onclick = () => { rightTab = b.dataset.rtab; renderRightPanel(STORE.get()); };
    });

    $("#projectTitleInput").onchange = (e) => STORE.commit((p) => { p.name = e.target.value.trim() || "Untitled"; });
    $("#btnUndo").onclick = () => { if (STORE.undo()) toast("Undone"); };
    $("#btnRedo").onclick = () => { if (STORE.redo()) toast("Redone"); };

    $("#btnNewProject").onclick = () => {
      const proj = SCHEMA.createProject("New AI Video Project");
      STORE.setProject(proj, true);
      selectedClipId = null;
      playhead = 0;
      toast("Created new project");
    };

    // File upload buttons & dropzone
    const fileInput = $("#globalFileInput");
    fileInput.onchange = (e) => { handleFiles(e.target.files); e.target.value = ""; };
    ["#btnImportTop", "#btnDropImport", "#btnEditorImport"].forEach((s) => {
      const el = $(s);
      if (el) el.onclick = () => fileInput.click();
    });

    const dz = $("#mediaDropzone");
    if (dz) {
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("drag"); };
      dz.ondragleave = () => dz.classList.remove("drag");
      dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("drag"); handleFiles(e.dataTransfer.files); };
    }

    // Editor transport & timeline toolbar
    $("#btnPlayToggle").onclick = () => {
      isPlaying = !isPlaying;
      lastTick = 0;
      if (isPlaying) rafId = requestAnimationFrame(tickPlayback);
      else cancelAnimationFrame(rafId);
      renderPreview(STORE.get());
    };
    $("#btnStepBack").onclick = () => { playhead = Math.max(0, playhead - 0.1); renderAll(); };
    $("#btnStepFwd").onclick = () => { playhead += 0.1; renderAll(); };
    $("#btnSplit").onclick = () => {
      if (!selectedClipId) return toast("Select a clip first");
      STORE.commit((p) => { TL.splitClipAtTime(p, selectedClipId, playhead); });
      toast("Split clip at playhead");
    };
    $("#btnRippleDel").onclick = () => {
      if (!selectedClipId) return toast("Select a clip first");
      STORE.commit((p) => { TL.deleteClip(p, selectedClipId, true); selectedClipId = null; });
      toast("Ripple deleted clip");
    };
    $("#tlZoom").oninput = (e) => { zoomPx = Number(e.target.value); renderTimeline(STORE.get()); };

    // AI Auto Edit
    $("#btnGeneratePlan").onclick = () => {
      const prefs = {
        ...STORE.get().preferences,
        category: $("#autoCategory").value,
        objective: $("#autoObjective").value,
        pacing: $("#autoPacing").value,
        removeSilences: $("#autoRemoveSilence").checked,
        includeBroll: $("#autoBroll").checked,
        includeCaptions: $("#autoCaptions").checked,
        musicPreference: $("#autoMusic").value,
      };
      const plan = DIR.generatePlan(STORE.get(), prefs);
      STORE.commit((p) => { p.preferences = prefs; p.category = prefs.category; p.lastPlan = plan; });
      toast(plan.operations.length ? `Plan ready: ${plan.operations.length} operations` : "Upload a video first");
    };
    $("#btnApplyPlan").onclick = () => {
      const proj = STORE.get();
      if (!proj.lastPlan || !proj.lastPlan.operations.length) return toast("Generate a plan first");
      STORE.commit((p) => { DIR.applyPlan(p, p.lastPlan, true); });
      toast("Applied AI editing plan to timeline!");
      switchPage("editor");
    };

    // Captions
    $("#btnAddCaption").onclick = () => {
      STORE.commit((p) => { TL.addCaptionClip(p, "New subtitle line — اكتب الترجمة هنا", playhead, 3.0); });
      toast("Added caption cue");
    };
    $("#btnExportSrt").onclick = () => { MEDIA.downloadText(`${STORE.get().id}.srt`, MEDIA.exportSRT(STORE.get())); toast("Downloaded SRT"); };
    $("#btnExportVtt").onclick = () => { MEDIA.downloadText(`${STORE.get().id}.vtt`, MEDIA.exportVTT(STORE.get())); toast("Downloaded VTT"); };

    // Audio Studio
    $("#btnSaveAudio").onclick = () => {
      STORE.commit((p) => {
        p.audioMix.masterVolume = Number($("#audioMasterVol").value);
        p.audioMix.musicDuckingEnabled = $("#audioDuckEnabled").checked;
        p.audioMix.musicDuckingDb = Number($("#audioDuckDb").value);
        p.audioMix.normalizeLufs = Number($("#audioLufs").value);
      });
      toast("Saved audio mix settings");
    };

    // Export Center
    ["#expRes", "#expAspect", "#expFps"].forEach((id) => {
      $(id).onchange = () => STORE.commit((p) => {
        p.renderSettings.resolution = $("#expRes").value;
        p.renderSettings.aspectRatio = $("#expAspect").value;
        p.renderSettings.fps = Number($("#expFps").value);
      });
    });
    $("#btnExportJson").onclick = () => {
      MEDIA.downloadText(`${STORE.get().id}_project.json`, JSON.stringify(STORE.get(), null, 2), "application/json");
      toast("Exported unified Project JSON");
    };
    $("#btnRenderMp4").onclick = async () => {
      const log = $("#exportLog");
      if (!API.isConnected()) {
        log.textContent = "Server not connected. Start the Python FastAPI backend (uvicorn app.main:app) and click 'Test Connection' in Settings to render MP4 with FFmpeg.";
        return toast("Connect FastAPI backend for MP4 export");
      }
      try {
        log.textContent = "Submitting render job to FFmpeg backend...";
        const job = await API.triggerServerRender(STORE.get());
        const poll = async () => {
          const st = await API.pollJob(job.id);
          log.textContent = `[${st.status.toUpperCase()}] ${st.progress}% — ${st.message}`;
          if (st.status === "completed" && st.result?.downloadUrl) {
            const url = API.getBaseUrl() + st.result.downloadUrl;
            log.innerHTML = `Render complete! <a href="${url}" target="_blank" style="color:var(--accent-2);font-weight:700">Download MP4 (${st.result.width}×${st.result.height})</a>`;
            toast("MP4 render complete!");
          } else if (st.status === "failed") {
            toast("Render failed");
          } else {
            setTimeout(poll, 1200);
          }
        };
        poll();
      } catch (err) {
        log.textContent = `Render error: ${err.message}`;
      }
    };

    // Settings backend check
    $("#btnCheckBackend").onclick = async () => {
      const url = $("#backendUrlInput").value.trim();
      const res = await API.checkHealth(url);
      renderAll();
      toast(res.connected ? "Connected to FastAPI backend!" : "Backend unreachable — staying in Local Mode");
    };

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (e.code === "Space" && activePage === "editor") { e.preventDefault(); $("#btnPlayToggle").click(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) STORE.redo(); else STORE.undo(); }
    });
  }

  async function init() {
    populateSelects();
    wireEvents();
    STORE.subscribe((proj, meta) => renderAll(proj, meta));
    await STORE.init();
    API.checkHealth().then(() => renderAll());
  }

  document.addEventListener("DOMContentLoaded", init);
})();
