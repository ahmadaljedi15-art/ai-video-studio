/* Browser Media Engine: local import, metadata probe, thumbnails, Web Audio silence detection, SRT/VTT */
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
        const meta = {
          duration: Number((v.duration || 5).toFixed(3)),
          width: v.videoWidth || 0,
          height: v.videoHeight || 0,
          hasAudio: true,
          thumb: null,
        };
        v.currentTime = Math.min(0.4, (v.duration || 1) * 0.25);
        v.onseeked = () => {
          try {
            const c = document.createElement("canvas");
            c.width = 240;
            c.height = Math.max(90, Math.round(240 * ((v.videoHeight || 9) / (v.videoWidth || 16))));
            c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
            meta.thumb = c.toDataURL("image/jpeg", 0.72);
          } catch {
            meta.thumb = null;
          }
          resolve(meta);
        };
        setTimeout(() => resolve(meta), 900);
      };
      v.onerror = () => resolve({ duration: 5, width: 0, height: 0, hasAudio: false, thumb: null });
    });
  }

  function probeAudio(url) {
    return new Promise((resolve) => {
      const a = document.createElement("audio");
      a.preload = "metadata";
      a.src = url;
      a.onloadedmetadata = () => resolve({ duration: Number((a.duration || 10).toFixed(3)), hasAudio: true });
      a.onerror = () => resolve({ duration: 10, hasAudio: true });
    });
  }

  async function detectBrowserSilences(file, threshold = 0.015, minDuration = 0.55) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf);
      const data = decoded.getChannelData(0);
      const sr = decoded.sampleRate;
      const winSize = Math.floor(sr * 0.1);
      const silences = [];
      let start = null;
      for (let i = 0; i < data.length; i += winSize) {
        let sum = 0;
        const end = Math.min(data.length, i + winSize);
        for (let j = i; j < end; j++) sum += data[j] * data[j];
        const rms = Math.sqrt(sum / Math.max(1, end - i));
        const t = i / sr;
        if (rms < threshold) {
          if (start === null) start = t;
        } else if (start !== null) {
          if (t - start >= minDuration) {
            silences.push({ start: Number(start.toFixed(2)), end: Number(t.toFixed(2)), duration: Number((t - start).toFixed(2)) });
          }
          start = null;
        }
      }
      ctx.close();
      return silences;
    } catch {
      return [];
    }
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
      fps: 30,
      hasAudio: mediaType !== "image",
      thumbnailUrl: mediaType === "image" ? url : null,
      streamUrl: null,
      bin: "Default",
      missing: false,
      analysis: null,
      addedAt: new Date().toISOString(),
    };

    if (mediaType === "video") {
      const m = await probeVideo(url);
      asset.duration = m.duration;
      asset.width = m.width;
      asset.height = m.height;
      asset.thumbnailUrl = m.thumb;
      if (file.size < 45 * 1024 * 1024) {
        const silences = await detectBrowserSilences(file);
        asset.analysis = {
          analyzedAt: new Date().toISOString(),
          detectedCategory: m.height > m.width ? "short_form" : "youtube",
          scenes: [{ index: 0, start: 0, end: m.duration, duration: m.duration }],
          silences,
          capabilitiesUsed: ["browser_metadata_probe", "web_audio_silence_detect"],
        };
      }
    } else if (mediaType === "audio") {
      const m = await probeAudio(url);
      asset.duration = m.duration;
      if (file.size < 25 * 1024 * 1024) {
        const silences = await detectBrowserSilences(file);
        asset.analysis = { analyzedAt: new Date().toISOString(), silences, capabilitiesUsed: ["web_audio_silence_detect"] };
      }
    }

    window.AIVS_STORE.setRuntimeUrl(asset.id, url);
    return asset;
  }

  function fmtTime(sec) {
    const s = Math.max(0, sec || 0);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = Math.floor(s % 60);
    const ms = Math.floor((s - Math.floor(s)) * 100);
    return `${hrs > 0 ? String(hrs).padStart(2, "0") + ":" : ""}${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
  }

  function fmtSrtTime(sec) {
    const ms = Math.round(Math.max(0, sec) * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const r = ms % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(r).padStart(3, "0")}`;
  }

  function exportSRT(project) {
    const caps = (project.tracks || [])
      .filter((t) => t.type === "caption")
      .flatMap((t) => t.clips)
      .filter((c) => c.text && c.text.trim())
      .sort((a, b) => a.timelineStart - b.timelineStart);
    return caps.map((c, i) => `${i + 1}\n${fmtSrtTime(c.timelineStart)} --> ${fmtSrtTime(c.timelineStart + c.duration)}\n${c.text.trim()}\n`).join("\n");
  }

  function exportVTT(project) {
    return "WEBVTT\n\n" + exportSRT(project).replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  }

  function downloadText(filename, content, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return { importFile, fmtTime, exportSRT, exportVTT, downloadText };
})();
