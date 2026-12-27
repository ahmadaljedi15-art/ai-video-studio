/* AI Video Studio v2.0 — Main Interactive Controller (Arabic RTL Studio) */
(function () {
  const SCHEMA = window.AIVS_SCHEMA;
  const STORE = window.AIVS_STORE;
  const TL = window.AIVS_TIMELINE;
  const SFX = window.AIVS_SFX;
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
  let zoomPx = 56;
  let firedSfx = new Set();
  let compareOriginal = false;

  const chatMessages = [
    { role: "ai", text: "مرحبًا! اكتب أي تعديل تريده مثل: «اجعله سينمائي»، «حوّله إلى شورتس 9:16»، «أضف مؤثر انتقال»، «اخفض الموسيقى»، أو «أضف ترجمة»." },
  ];

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window._t);
    window._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function populateSelects() {
    const cats = SCHEMA.VIDEO_CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join("");
    const objs = SCHEMA.EDITING_OBJECTIVES.map((o) => `<option value="${o.id}">${o.label}</option>`).join("");
    if ($("#autoCategory")) $("#autoCategory").innerHTML = cats;
    if ($("#autoObjective")) $("#autoObjective").innerHTML = objs;
  }

  function switchPage(page) {
    activePage = page;
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.page === page));
    $$(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${page}`));
    renderAll();
  }

  function renderHeader(project, meta) {
    $("#projectTitleInput").value = project.name || "";
    $("#saveIndicator").textContent = meta.saveState === "saved" ? "محفوظ تلقائيًا" : "جارٍ الحفظ...";
    $("#btnUndo").disabled = !meta.canUndo;
    $("#btnRedo").disabled = !meta.canRedo;
    const pill = $("#backendPill");
    if (API.isConnected()) {
      pill.textContent = "FFmpeg متصل";
      pill.className = "pill ready";
    } else {
      pill.textContent = "وضع المتصفح المحلي";
      pill.className = "pill local";
    }
  }

  function renderDashboard(project) {
    const hasAssets = (project.assets || []).length > 0;
    const hasPlan = Boolean(project.lastPlan && project.lastPlan.operations?.length);
    const clipCount = (project.tracks || []).reduce((s, t) => s + (t.clips?.length || 0), 0);
    const totalDur = TL.getTotalDuration(project);

    $("#statAssets").textContent = project.assets.length;
    $("#statClips").textContent = clipCount;
    $("#statDuration").textContent = MEDIA.fmtTime(totalDur);

    $("#step1Card").classList.toggle("done", hasAssets);
    $("#step1Badge").textContent = hasAssets ? "مكتملة" : "الخطوة الحالية";
    $("#step2Card").classList.toggle("done", hasPlan);
    $("#step2Badge").textContent = hasPlan ? "مكتملة" : "التالي";
    $("#step3Card").classList.toggle("done", clipCount > 0);
    $("#step3Badge").textContent = clipCount > 0 ? "جاهز للتصدير" : "قريبًا";

    const decBox = $("#dashDecisions");
    if (!(project.aiDecisions || []).length) {
      decBox.innerHTML = `<p style="color:var(--text-2)">لم تُتخذ أي قرارات مونتاج بعد. ارفع فيديو وجرّب المونتاج الذكي.</p>`;
    } else {
      decBox.innerHTML = project.aiDecisions.slice(0, 5).map((d) => `
        <div style="padding:8px 0;border-bottom:1px solid var(--border)">
          <div style="font-weight:700;font-size:12.5px">${esc(d.summary)}</div>
          <div style="color:var(--text-2);font-size:11.5px">${esc(d.rationale)}</div>
        </div>
      `).join("");
    }
  }

  function renderMediaCards(sel, project, compact = false) {
    const box = $(sel);
    if (!box) return;
    if (!project.assets.length) {
      box.innerHTML = `<p style="color:var(--text-2);font-size:12px;padding:8px">لا توجد ملفات بعد. اضغط «استيراد» لرفع فيديو أو صورة أو صوت.</p>`;
      return;
    }
    box.innerHTML = project.assets.map((a) => `
      <div class="media-card">
        <div class="media-thumb">
          ${a.thumbnailUrl ? `<img src="${a.thumbnailUrl}" alt="${esc(a.name)}">` : a.mediaType.toUpperCase()}
          <span class="media-badge">${MEDIA.fmtTime(a.duration)}</span>
        </div>
        <div class="media-meta">
          <div class="media-name" title="${esc(a.name)}">${esc(a.name)}</div>
          <div class="media-info">${a.mediaType === "video" ? "فيديو" : a.mediaType === "audio" ? "صوت" : "صورة"}${a.width ? ` • ${a.width}×${a.height}` : ""}${a.missing ? " • أعد الربط" : ""}</div>
          <div style="display:flex;gap:5px;margin-top:4px">
            <button class="btn btn-sm" data-add-asset="${a.id}" style="flex:1">${compact ? "+ للتايملاين" : "إضافة للتايملاين"}</button>
            ${compact ? "" : `<button class="btn btn-sm btn-danger" data-del-asset="${a.id}" title="حذف الملف ومقاطعه">حذف</button>`}
          </div>
        </div>
      </div>
    `).join("");

    box.querySelectorAll("[data-add-asset]").forEach((b) => {
      b.onclick = () => {
        const asset = project.assets.find((x) => x.id === b.dataset.addAsset);
        if (!asset) return;
        STORE.commit((p) => { const c = TL.addClipFromAsset(p, asset); if (c) selectedClipId = c.id; });
        toast(`تمت إضافة «${asset.name}» إلى التايملاين`);
        switchPage("editor");
      };
    });
    box.querySelectorAll("[data-del-asset]").forEach((b) => {
      b.onclick = () => {
        STORE.commit((p) => { p.assets = p.assets.filter((x) => x.id !== b.dataset.delAsset); });
        toast("تم حذف الملف وتنظيف مقاطعه من التايملاين");
      };
    });
  }

  function renderPreview(project) {
    const frame = $("#previewFrame");
    const vid = $("#previewVideo");
    const empty = $("#previewEmpty");
    const capEl = $("#previewCaption");
    const ratio = project.renderSettings.aspectRatio || "16:9";
    const [rw, rh] = ratio === "9:16" ? [9, 16] : ratio === "1:1" ? [1, 1] : [16, 9];
    frame.style.aspectRatio = `${rw} / ${rh}`;
    frame.style.height = rh > rw ? "100%" : "auto";
    frame.style.width = rh > rw ? "auto" : "100%";
    frame.classList.toggle("letterbox", Boolean(project.renderSettings.letterbox));

    const vTrack = TL.findTrack(project, "trk_v1");
    const active = vTrack?.visible ? vTrack.clips.find((c) => playhead >= c.timelineStart && playhead < c.timelineStart + c.duration) : null;

    if (active) {
      const url = STORE.getRuntimeUrl(active.assetId);
      if (url) {
        empty.style.display = "none";
        vid.style.display = "block";
        if (vid.dataset.u !== url) { vid.src = url; vid.dataset.u = url; }
        const targetT = active.sourceIn + (playhead - active.timelineStart) * (active.speed || 1);
        if (Math.abs(vid.currentTime - targetT) > 0.25) vid.currentTime = targetT;
        vid.volume = active.muted ? 0 : Math.min(1, active.volume ?? 1);
        const col = active.color || SCHEMA.defaultColor();
        vid.style.filter = compareOriginal ? "none" : `brightness(${1 + (col.brightness || 0)}) contrast(${col.contrast ?? 1}) saturate(${col.saturation ?? 1}) sepia(${col.sepia || 0})`;
        vid.style.opacity = active.transform?.opacity ?? 1;
        if (isPlaying && vid.paused) vid.play().catch(() => {});
        if (!isPlaying && !vid.paused) vid.pause();
      } else {
        vid.style.display = "none";
        empty.style.display = "block";
        empty.textContent = "أعد رفع الملف في هذه الجلسة لتشغيل المعاينة المباشرة.";
      }
    } else {
      vid.style.display = "none";
      vid.pause();
      empty.style.display = "block";
      empty.textContent = project.assets.length ? "حرّك المؤشر فوق أحد المقاطع للمعاينة." : "ارفع فيديو من قسم «المكتبة» أو «المونتاج الذكي» للبدء.";
    }

    const capTrack = TL.findTrack(project, "trk_cap");
    const activeCap = capTrack?.visible ? capTrack.clips.find((c) => playhead >= c.timelineStart && playhead < c.timelineStart + c.duration) : null;
    if (activeCap?.text) {
      capEl.style.display = "block";
      capEl.textContent = activeCap.text;
      capEl.dir = activeCap.rtl ? "rtl" : "ltr";
    } else {
      capEl.style.display = "none";
    }

    const total = Math.max(5, TL.getTotalDuration(project));
    $("#timecodeDisplay").textContent = `${MEDIA.fmtTime(playhead)} / ${MEDIA.fmtTime(total)}`;
    $("#btnPlayToggle").textContent = isPlaying ? "إيقاف مؤقت" : "تشغيل";
  }

  function renderTimeline(project) {
    const headersEl = $("#trackHeaders");
    const canvasEl = $("#timelineCanvas");
    const total = Math.max(10, TL.getTotalDuration(project) + 4);
    canvasEl.style.width = `${Math.max(850, total * zoomPx)}px`;

    headersEl.innerHTML = `<div class="ruler-spacer"></div>` + project.tracks.map((t) => `
      <div class="track-header">
        <span>${esc(t.name)}</span>
        <div class="track-toggles">
          <button data-lock="${t.id}" class="${t.locked ? "on" : ""}" title="قفل">L</button>
          <button data-mute="${t.id}" class="${t.muted ? "on" : ""}" title="كتم">M</button>
          <button data-vis="${t.id}" class="${t.visible ? "on" : ""}" title="إظهار">V</button>
        </div>
      </div>
    `).join("");

    let ruler = `<div class="time-ruler" id="timeRuler">`;
    const step = zoomPx < 35 ? 2 : 1;
    for (let s = 0; s <= total; s += step) ruler += `<div class="ruler-tick" style="left:${s * zoomPx}px">${s}s</div>`;
    ruler += `</div>`;

    const lanes = project.tracks.map((t) => `
      <div class="track-lane">
        ${t.clips.map((c) => `
          <div class="clip-el ${c.id === selectedClipId ? "selected" : ""}" data-clip="${c.id}" data-type="${t.type}"
               style="left:${c.timelineStart * zoomPx}px;width:${Math.max(24, c.duration * zoomPx)}px"
               title="${esc(c.label)} (${c.duration}s)">${esc(c.text || c.label)}</div>
        `).join("")}
      </div>
    `).join("");

    canvasEl.innerHTML = ruler + lanes + `<div class="playhead" id="playheadEl" style="left:${playhead * zoomPx}px"></div>`;

    headersEl.querySelectorAll("[data-lock]").forEach((b) => { b.onclick = () => STORE.commit((p) => { const t = TL.findTrack(p, b.dataset.lock); if (t) t.locked = !t.locked; }); });
    headersEl.querySelectorAll("[data-mute]").forEach((b) => { b.onclick = () => STORE.commit((p) => { const t = TL.findTrack(p, b.dataset.mute); if (t) t.muted = !t.muted; }); });
    headersEl.querySelectorAll("[data-vis]").forEach((b) => { b.onclick = () => STORE.commit((p) => { const t = TL.findTrack(p, b.dataset.vis); if (t) t.visible = !t.visible; }); });

    $("#timeRuler").onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      playhead = Math.max(0, (e.clientX - r.left) / zoomPx);
      firedSfx.clear();
      renderPreview(project);
      $("#playheadEl").style.left = `${playhead * zoomPx}px`;
    };
    canvasEl.querySelectorAll("[data-clip]").forEach((el) => {
      el.onclick = (e) => { e.stopPropagation(); selectedClipId = el.dataset.clip; renderTimeline(project); renderRightPanel(project); };
    });
  }

  function renderRightPanel(project) {
    $$(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.rtab === rightTab));
    const body = $("#rightPanelBody");
    if (rightTab === "assistant") {
      body.innerHTML = `
        <div class="chat-log">${chatMessages.map((m) => `<div class="chat-msg ${m.role}">${esc(m.text).replace(/\n/g, "<br>")}</div>`).join("")}</div>
        <div class="field"><textarea id="assistantInput" rows="3" placeholder="مثال: اجعله سينمائي، أو حوّله لشورتس 9:16، أو أضف مؤثر انتقال..."></textarea></div>
        <button class="btn btn-primary" id="btnSendAssistant" style="width:100%">تنفيذ الأمر على التايملاين</button>
      `;
      $("#btnSendAssistant").onclick = () => {
        const txt = ($("#assistantInput").value || "").trim();
        if (!txt) return;
        chatMessages.push({ role: "user", text: txt });
        STORE.commit((p) => { chatMessages.push({ role: "ai", text: DIR.runAssistantCommand(p, txt, selectedClipId).reply }); });
      };
      return;
    }

    const { clip } = selectedClipId ? TL.findClip(project, selectedClipId) : { clip: null };
    if (!clip) {
      body.innerHTML = `<p style="color:var(--text-2);font-size:12px">اختر أي مقطع على التايملاين لتعديل الألوان أو السرعة أو مستوى الصوت أو النص.</p>`;
      return;
    }
    const c = clip.color || SCHEMA.defaultColor();
    body.innerHTML = `
      <div style="font-weight:700;margin-bottom:4px">${esc(clip.label)}</div>
      <div style="font-size:11px;color:var(--text-2);margin-bottom:12px">البداية: ${clip.timelineStart}ث • المدة: ${clip.duration}ث</div>
      <div class="field"><label>السرعة (${clip.speed}x)</label><input type="range" id="iSpeed" min="0.25" max="3" step="0.05" value="${clip.speed}"></div>
      <div class="field"><label>الصوت (${Math.round((clip.volume ?? 1) * 100)}%)</label><input type="range" id="iVol" min="0" max="2" step="0.05" value="${clip.volume ?? 1}"></div>
      <div class="field"><label>الإضاءة (${c.brightness || 0})</label><input type="range" id="iBright" min="-0.4" max="0.4" step="0.02" value="${c.brightness || 0}"></div>
      <div class="field"><label>التباين (${c.contrast ?? 1})</label><input type="range" id="iCont" min="0.5" max="2" step="0.05" value="${c.contrast ?? 1}"></div>
      <div class="field"><label>التشبع اللوني (${c.saturation ?? 1})</label><input type="range" id="iSat" min="0" max="2.5" step="0.05" value="${c.saturation ?? 1}"></div>
      <div class="field"><label>دفء سينمائي / Sepia (${c.sepia || 0})</label><input type="range" id="iSepia" min="0" max="0.6" step="0.02" value="${c.sepia || 0}"></div>
      ${clip.text !== null && clip.text !== undefined ? `<div class="field"><label>نص الترجمة</label><textarea id="iText" rows="2">${esc(clip.text)}</textarea></div>` : ""}
      <div style="display:flex;gap:6px;margin-top:8px">
        <button class="btn btn-sm" id="btnDupClip" style="flex:1">تكرار</button>
        <button class="btn btn-sm btn-danger" id="btnDelClip" style="flex:1">حذف</button>
      </div>
    `;
    const bind = (id, fn) => {
      const el = $(id);
      if (el) el.oninput = (e) => STORE.commit((p) => { const f = TL.findClip(p, selectedClipId).clip; if (f) fn(f, e.target.value); });
    };
    bind("#iSpeed", (cl, v) => { cl.speed = Number(v); cl.duration = Number(((cl.sourceOut - cl.sourceIn) / cl.speed).toFixed(3)); });
    bind("#iVol", (cl, v) => { cl.volume = Number(v); });
    bind("#iBright", (cl, v) => { cl.color.brightness = Number(v); });
    bind("#iCont", (cl, v) => { cl.color.contrast = Number(v); });
    bind("#iSat", (cl, v) => { cl.color.saturation = Number(v); });
    bind("#iSepia", (cl, v) => { cl.color.sepia = Number(v); });
    bind("#iText", (cl, v) => { cl.text = v; cl.rtl = /[\u0600-\u06FF]/.test(v); cl.label = v.slice(0, 22); });
    $("#btnDupClip").onclick = () => STORE.commit((p) => TL.duplicateClip(p, selectedClipId));
    $("#btnDelClip").onclick = () => { STORE.commit((p) => { TL.deleteClip(p, selectedClipId, true); selectedClipId = null; }); toast("تم حذف المقطع"); };
  }

  function renderEffectsPage(project) {
    $("#colorPresetGrid").innerHTML = SCHEMA.COLOR_PRESETS.map((pr) => `
      <div class="preset-card" data-preset="${pr.id}">
        <div class="preset-bar" style="background:${pr.bar}"></div>
        <div style="font-weight:700;font-size:13px">${pr.label}</div>
      </div>
    `).join("");
    $("#colorPresetGrid").querySelectorAll("[data-preset]").forEach((card) => {
      card.onclick = () => {
        const color = DIR.getPresetColor(card.dataset.preset);
        STORE.commit((p) => {
          const v = TL.findTrack(p, "trk_v1");
          if (v) v.clips.forEach((c) => { c.color = { ...color }; });
        });
        toast("تم تطبيق درجة الألوان على مقاطع الفيديو");
      };
    });

    $("#sfxLibraryList").innerHTML = SFX.LIBRARY.map((s) => `
      <div class="sfx-row">
        <div>
          <div style="font-weight:700;font-size:13px">${s.label}</div>
          <div style="font-size:11.5px;color:var(--text-2)">${s.desc}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn btn-sm" data-sfx-play="${s.id}">استماع</button>
          <button class="btn btn-sm btn-primary" data-sfx-add="${s.id}" data-sfx-lbl="${s.label}" data-sfx-dur="${s.duration}">+ للتايملاين</button>
        </div>
      </div>
    `).join("");
    $("#sfxLibraryList").querySelectorAll("[data-sfx-play]").forEach((b) => { b.onclick = () => SFX.play(b.dataset.sfxPlay, 0.7); });
    $("#sfxLibraryList").querySelectorAll("[data-sfx-add]").forEach((b) => {
      b.onclick = () => {
        STORE.commit((p) => TL.addSfxClip(p, b.dataset.sfxAdd, b.dataset.sfxLbl.split(" ")[0], playhead, Number(b.dataset.sfxDur)));
        toast("تمت إضافة المؤثر الصوتي على مسار SFX");
      };
    });
    $("#fxLetterbox").checked = Boolean(project.renderSettings.letterbox);
  }

  function renderCaptionsPage(project) {
    const caps = (TL.findTrack(project, "trk_cap") || { clips: [] }).clips;
    const tb = $("#captionsTableBody");
    if (!caps.length) {
      tb.innerHTML = `<tr><td colspan="4" style="color:var(--text-2);padding:12px">لا توجد ترجمات بعد. اضغط «إضافة سطر ترجمة».</td></tr>`;
      return;
    }
    tb.innerHTML = caps.map((c) => `
      <tr>
        <td>${c.timelineStart.toFixed(1)}s</td>
        <td>${c.duration.toFixed(1)}s</td>
        <td><input type="text" data-cap-e="${c.id}" value="${esc(c.text)}" style="background:var(--bg-2);border:1px solid var(--border);padding:5px 8px;border-radius:6px;width:100%"></td>
        <td><button class="btn btn-sm btn-danger" data-cap-d="${c.id}">حذف</button></td>
      </tr>
    `).join("");
    tb.querySelectorAll("[data-cap-e]").forEach((i) => {
      i.onchange = () => STORE.commit((p) => { const cl = TL.findClip(p, i.dataset.capE).clip; if (cl) { cl.text = i.value; cl.rtl = /[\u0600-\u06FF]/.test(i.value); } });
    });
    tb.querySelectorAll("[data-cap-d]").forEach((b) => { b.onclick = () => STORE.commit((p) => TL.deleteClip(p, b.dataset.capD, false)); });
  }

  function renderAll(project = STORE.get(), meta = { saveState: "saved", canUndo: false, canRedo: false }) {
    if (!project) return;
    renderHeader(project, meta);
    if (activePage === "dashboard") renderDashboard(project);
    if (activePage === "media") renderMediaCards("#mediaLibraryGrid", project, false);
    if (activePage === "auto") {
      $("#autoCategory").value = project.preferences.category || project.category;
      $("#autoObjective").value = project.preferences.objective;
      $("#autoPlanOut").textContent = project.lastPlan ? JSON.stringify(project.lastPlan, null, 2) : "اضغط «إنشاء خطة المونتاج الذكي» لعرض القرارات التفصيلية.";
    }
    if (activePage === "editor") {
      renderMediaCards("#editorMediaList", project, true);
      renderPreview(project);
      renderTimeline(project);
      renderRightPanel(project);
    }
    if (activePage === "effects") renderEffectsPage(project);
    if (activePage === "captions") renderCaptionsPage(project);
    if (activePage === "export") {
      $("#expAspect").value = project.renderSettings.aspectRatio;
      $("#expLetterbox").checked = Boolean(project.renderSettings.letterbox);
    }
    if (activePage === "settings") {
      $("#backendUrlInput").value = API.getBaseUrl();
      $("#backendStatusBox").textContent = API.isConnected() ? "متصل بخادم FFmpeg المحلي." : "غير متصل بالخادم — يعمل الموقع كاملًا في وضع المتصفح المحلي (GitHub Pages).";
    }
  }

  function tick(ts) {
    if (!isPlaying) return;
    const project = STORE.get();
    if (!lastTick) lastTick = ts;
    const dt = (ts - lastTick) / 1000;
    lastTick = ts;
    playhead += dt;

    // Trigger real synthesized SFX when playhead crosses an SFX clip
    const sfxTrack = TL.findTrack(project, "trk_sfx");
    if (sfxTrack && !sfxTrack.muted) {
      sfxTrack.clips.forEach((c) => {
        if (playhead >= c.timelineStart && playhead < c.timelineStart + 0.15 && !firedSfx.has(c.id)) {
          firedSfx.add(c.id);
          SFX.play(c.sfxType, c.volume ?? 0.7);
        }
      });
    }

    const total = Math.max(5, TL.getTotalDuration(project));
    if (playhead >= total) { playhead = 0; isPlaying = false; firedSfx.clear(); }
    renderPreview(project);
    const ph = $("#playheadEl");
    if (ph) ph.style.left = `${playhead * zoomPx}px`;
    if (isPlaying) rafId = requestAnimationFrame(tick);
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    toast(`جارٍ استيراد ${files.length} ملف...`);
    for (const f of files) {
      const asset = await MEDIA.importFile(f);
      STORE.commit((p) => { p.assets.push(asset); });
    }
    toast("تم الاستيراد بنجاح");
  }

  function wire() {
    $$(".nav-item").forEach((b) => { b.onclick = () => switchPage(b.dataset.page); });
    $$(".tab-btn").forEach((b) => { b.onclick = () => { rightTab = b.dataset.rtab; renderRightPanel(STORE.get()); }; });
    $("#projectTitleInput").onchange = (e) => STORE.commit((p) => { p.name = e.target.value.trim() || "مشروع جديد"; });
    $("#btnUndo").onclick = () => { if (STORE.undo()) toast("تم التراجع"); };
    $("#btnRedo").onclick = () => { if (STORE.redo()) toast("تمت الإعادة"); };
    $("#btnNewProject").onclick = () => { STORE.setProject(SCHEMA.createProject("مشروع جديد"), true); selectedClipId = null; playhead = 0; toast("تم إنشاء مشروع نظيف"); };

    const fi = $("#globalFileInput");
    fi.onchange = (e) => { handleFiles(e.target.files); e.target.value = ""; };
    ["#btnImportTop", "#btnDropImport", "#btnEditorImport"].forEach((s) => { const el = $(s); if (el) el.onclick = () => fi.click(); });
    const dz = $("#mediaDropzone");
    if (dz) {
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("drag"); };
      dz.ondragleave = () => dz.classList.remove("drag");
      dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("drag"); handleFiles(e.dataTransfer.files); };
    }

    $("#btnPlayToggle").onclick = () => {
      isPlaying = !isPlaying;
      lastTick = 0;
      if (isPlaying) rafId = requestAnimationFrame(tick);
      else cancelAnimationFrame(rafId);
      renderPreview(STORE.get());
    };
    $("#btnStepBack").onclick = () => { playhead = Math.max(0, playhead - 0.1); renderAll(); };
    $("#btnStepFwd").onclick = () => { playhead += 0.1; renderAll(); };
    $("#btnCompare").onmousedown = () => { compareOriginal = true; renderPreview(STORE.get()); };
    $("#btnCompare").onmouseup = () => { compareOriginal = false; renderPreview(STORE.get()); };
    $("#btnCompare").onmouseleave = () => { compareOriginal = false; renderPreview(STORE.get()); };
    $("#btnSplit").onclick = () => { if (!selectedClipId) return toast("اختر مقطعًا أولًا"); STORE.commit((p) => TL.splitClipAtTime(p, selectedClipId, playhead)); toast("تم القص عند المؤشر"); };
    $("#btnRippleDel").onclick = () => { if (!selectedClipId) return toast("اختر مقطعًا أولًا"); STORE.commit((p) => { TL.deleteClip(p, selectedClipId, true); selectedClipId = null; }); toast("تم الحذف ودمج الفراغ"); };
    $("#tlZoom").oninput = (e) => { zoomPx = Number(e.target.value); renderTimeline(STORE.get()); };

    $("#btnGeneratePlan").onclick = () => {
      const prefs = {
        ...STORE.get().preferences,
        category: $("#autoCategory").value,
        objective: $("#autoObjective").value,
        removeSilences: $("#autoRemoveSilence").checked,
        includeBroll: $("#autoBroll").checked,
        includeCaptions: $("#autoCaptions").checked,
        includeSfx: $("#autoSfx").checked,
        letterbox: $("#autoLetterbox").checked,
        musicPreference: $("#autoMusic").value,
      };
      const plan = DIR.generatePlan(STORE.get(), prefs);
      STORE.commit((p) => { p.preferences = prefs; p.category = prefs.category; p.lastPlan = plan; });
      toast(plan.operations.length ? `الخطة جاهزة (${plan.operations.length} عملية)` : "ارفع فيديو أولًا");
    };
    $("#btnApplyPlan").onclick = () => {
      const proj = STORE.get();
      if (!proj.lastPlan?.operations?.length) return toast("أنشئ الخطة أولًا");
      STORE.commit((p) => DIR.applyPlan(p, p.lastPlan, true));
      toast("تم تطبيق المونتاج الذكي على التايملاين");
      switchPage("editor");
    };

    $("#fxLetterbox").onchange = (e) => STORE.commit((p) => { p.renderSettings.letterbox = e.target.checked; });
    $("#btnAddCaption").onclick = () => STORE.commit((p) => TL.addCaptionClip(p, "سطر ترجمة جديد — عدّله هنا", playhead, 3));
    $("#btnExportSrt").onclick = () => MEDIA.downloadText(`${STORE.get().id}.srt`, MEDIA.exportSRT(STORE.get()));
    $("#btnExportVtt").onclick = () => MEDIA.downloadText(`${STORE.get().id}.vtt`, MEDIA.exportVTT(STORE.get()));
    $("#expAspect").onchange = (e) => STORE.commit((p) => { p.renderSettings.aspectRatio = e.target.value; });
    $("#expLetterbox").onchange = (e) => STORE.commit((p) => { p.renderSettings.letterbox = e.target.checked; });
    $("#btnExportJson").onclick = () => MEDIA.downloadText(`${STORE.get().id}.json`, JSON.stringify(STORE.get(), null, 2), "application/json");
    $("#btnExportWebM").onclick = async () => {
      const log = $("#exportLog");
      try {
        log.textContent = "جارٍ تسجيل وتصدير الفيديو في المتصفح (WebM)...";
        const size = await MEDIA.exportBrowserWebM(STORE.get(), (pct) => { log.textContent = `جارٍ التصدير: ${pct}%`; });
        log.textContent = `تم التصدير بنجاح (${(size / 1024 / 1024).toFixed(2)} MB) بصيغة WebM.`;
        toast("اكتمل تصدير الفيديو");
      } catch (err) {
        log.textContent = `تعذّر التصدير: ${err.message}`;
      }
    };
    $("#btnCheckBackend").onclick = async () => {
      const ok = await API.checkHealth($("#backendUrlInput").value.trim());
      renderAll();
      toast(ok ? "تم الاتصال بخادم FFmpeg" : "الخادم غير متاح — مستمرون في وضع المتصفح");
    };
  }

  document.addEventListener("DOMContentLoaded", async () => {
    populateSelects();
    wire();
    STORE.subscribe((p, m) => renderAll(p, m));
    await STORE.init();
    API.checkHealth().then(() => renderAll());
  });
})();
