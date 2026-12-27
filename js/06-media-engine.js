/* Browser Media Engine: import, metadata, thumbnails, Web Audio silence detect, SRT/VTT, WebM Quick Export */
window.AIVS_MEDIA = (function () {
  const { uid } = window.AIVS_SCHEMA;

  function inferType(file) {
    if (file.type.startsWith("video/")) return "video";
    if (file.type.startsWith("audio/")) return "audio";
    if (file.type.startsWith("image/")) return "image";
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (["mp4", "mov", "webm", "mkv", "avi"].includes(ext)) return "video";
    if (["mp3", "wav", "m4a", "aac", "ogg", "flac"].includes(ext)) return "audio";
    return "image";
  }

  function probeVideo(url) {
    return new Promise((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.src = url;
      v.onloadedmetadata = () => {
        const meta = { duration: Number((v.duration || 5).toFixed(3)), width: v.videoWidth || 0, height: v.videoHeight || 0, thumb: null };
        v.currentTime = Math.min(0.4, (v.duration || 1) * 0.25);
        v.onseeked = () => {
          try {
            const c = document.createElement("canvas");
            c.width = 260;
            c.height = Math.max(100, Math.round(260 * ((v.videoHeight || 9) / (v.videoWidth || 16))));
            c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
            meta.thumb = c.toDataURL("image/jpeg", 0.78);
          } catch { meta.thumb = null; }
          resolve(meta);
        };
        setTimeout(() => resolve(meta), 900);
      };
      v.onerror = () => resolve({ duration: 5, width: 0, height: 0, thumb: null });
    });
  }

  function probeAudio(url) {
    return new Promise((resolve) => {
      const a = document.createElement("audio");
      a.preload = "metadata";
      a.src = url;
      a.onloadedmetadata = () => resolve({ duration: Number((a.duration || 10).toFixed(3)) });
      a.onerror = () => resolve({ duration: 10 });
    });
  }

  async function detectSilences(file, threshold = 0.015, minDuration = 0.55) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
      const data = decoded.getChannelData(0);
      const sr = decoded.sampleRate;
      const win = Math.floor(sr * 0.1);
      const silences = [];
      let start = null;
      for (let i = 0; i < data.length; i += win) {
        let sum = 0;
        const end = Math.min(data.length, i + win);
        for (let j = i; j < end; j++) sum += data[j] * data[j];
        const rms = Math.sqrt(sum / Math.max(1, end - i));
        const t = i / sr;
        if (rms < threshold) { if (start === null) start = t; }
        else if (start !== null) {
          if (t - start >= minDuration) silences.push({ start: Number(start.toFixed(2)), end: Number(t.toFixed(2)), duration: Number((t - start).toFixed(2)) });
          start = null;
        }
      }
      ctx.close();
      return silences;
    } catch { return []; }
  }

  async function importFile(file) {
    const mediaType = inferType(file);
    const url = URL.createObjectURL(file);
    const asset = {
      id: uid("asset"),
      name: file.name,
      mediaType,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      duration: 5,
      width: 0,
      height: 0,
      thumbnailUrl: mediaType === "image" ? url : null,
      missing: false,
      analysis: null,
    };

    if (mediaType === "video") {
      const m = await probeVideo(url);
      asset.duration = m.duration;
      asset.width = m.width;
      asset.height = m.height;
      asset.thumbnailUrl = m.thumb;
      if (file.size < 45 * 1024 * 1024) {
        asset.analysis = { silences: await detectSilences(file) };
      }
    } else if (mediaType === "audio") {
      const m = await probeAudio(url);
      asset.duration = m.duration;
      if (file.size < 25 * 1024 * 1024) {
        asset.analysis = { silences: await detectSilences(file) };
      }
    }
    window.AIVS_STORE.setRuntimeUrl(asset.id, url);
    return asset;
  }

  function fmtTime(sec) {
    const s = Math.max(0, sec || 0);
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    const ms = Math.floor((s - Math.floor(s)) * 100);
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
  }

  function fmtSrt(sec) {
    const ms = Math.round(Math.max(0, sec) * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
  }

  function exportSRT(project) {
    const caps = (project.tracks || []).filter((t) => t.type === "caption").flatMap((t) => t.clips)
      .filter((c) => c.text?.trim()).sort((a, b) => a.timelineStart - b.timelineStart);
    return caps.map((c, i) => `${i + 1}\n${fmtSrt(c.timelineStart)} --> ${fmtSrt(c.timelineStart + c.duration)}\n${c.text.trim()}\n`).join("\n");
  }

  function exportVTT(project) {
    return "WEBVTT\n\n" + exportSRT(project).replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  }

  function downloadText(filename, content, mime = "text/plain;charset=utf-8") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = filename;
    a.click();
  }

  async function exportBrowserWebM(project, onProgress) {
    const vTrack = project.tracks.find((t) => t.type === "video");
    const clips = (vTrack?.clips || []).slice().sort((a, b) => a.timelineStart - b.timelineStart);
    if (!clips.length) throw new Error("أضف فيديو واحد على الأقل إلى التايملاين قبل التصدير.");

    const firstUrl = window.AIVS_STORE.getRuntimeUrl(clips[0].assetId);
    if (!firstUrl) throw new Error("الملف الأصلي غير محمّل في هذه الجلسة — أعد رفعه أولًا.");

    const ratio = project.renderSettings.aspectRatio || "16:9";
    const dims = ratio === "9:16" ? [720, 1280] : ratio === "1:1" ? [720, 720] : [1280, 720];
    const canvas = document.createElement("canvas");
    canvas.width = dims[0];
    canvas.height = dims[1];
    const ctx = canvas.getContext("2d");

    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

    const capTrack = project.tracks.find((t) => t.type === "caption");
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;

    recorder.start();
    const totalDur = Math.max(0.5, clips.reduce((s, c) => s + c.duration, 0));
    let elapsed = 0;

    for (const clip of clips) {
      const url = window.AIVS_STORE.getRuntimeUrl(clip.assetId);
      if (!url) continue;
      v.src = url;
      await new Promise((res) => { v.onloadeddata = res; v.onerror = res; });
      v.currentTime = clip.sourceIn || 0;
      await new Promise((res) => { v.onseeked = res; setTimeout(res, 250); });
      v.playbackRate = clip.speed || 1;
      await v.play().catch(() => {});

      const col = clip.color || {};
      const clipStartWall = performance.now();
      while ((performance.now() - clipStartWall) / 1000 < clip.duration) {
        ctx.filter = `brightness(${1 + (col.brightness || 0)}) contrast(${col.contrast ?? 1}) saturate(${col.saturation ?? 1}) sepia(${col.sepia || 0})`;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        // cover crop draw
        const scale = Math.max(canvas.width / (v.videoWidth || canvas.width), canvas.height / (v.videoHeight || canvas.height));
        const dw = (v.videoWidth || canvas.width) * scale;
        const dh = (v.videoHeight || canvas.height) * scale;
        ctx.drawImage(v, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        ctx.filter = "none";

        if (project.renderSettings.letterbox) {
          const bar = canvas.height * 0.1;
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, canvas.width, bar);
          ctx.fillRect(0, canvas.height - bar, canvas.width, bar);
        }

        const tNow = clip.timelineStart + (performance.now() - clipStartWall) / 1000;
        const activeCap = (capTrack?.clips || []).find((c) => tNow >= c.timelineStart && tNow < c.timelineStart + c.duration);
        if (activeCap?.text) {
          ctx.font = "700 30px Cairo, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(0,0,0,0.68)";
          ctx.fillRect(canvas.width * 0.1, canvas.height * 0.80, canvas.width * 0.8, 52);
          ctx.fillStyle = "#fff";
          ctx.fillText(activeCap.text, canvas.width / 2, canvas.height * 0.80 + 36);
        }
        if (onProgress) onProgress(Math.min(99, Math.round(((elapsed + (performance.now() - clipStartWall) / 1000) / totalDur) * 100)));
        await new Promise((r) => setTimeout(r, 33));
      }
      v.pause();
      elapsed += clip.duration;
    }

    const blob = await new Promise((res) => {
      recorder.onstop = () => res(new Blob(chunks, { type: "video/webm" }));
      recorder.stop();
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.id}_export.webm`;
    a.click();
    if (onProgress) onProgress(100);
    return blob.size;
  }

  return { importFile, fmtTime, exportSRT, exportVTT, downloadText, exportBrowserWebM };
})();
