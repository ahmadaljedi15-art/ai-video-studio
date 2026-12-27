/* AI Creative Director & Editing Assistant — applies real color, pacing, silences, B-roll & SFX */
window.AIVS_DIRECTOR = (function () {
  const { uid, defaultColor, COLOR_PRESETS } = window.AIVS_SCHEMA;
  const TL = window.AIVS_TIMELINE;

  const PRESET_BY_CATEGORY = {
    talking_head: "clean_studio",
    podcast: "warm_film",
    interview: "clean_studio",
    cinematic: "warm_film",
    travel: "vibrant_travel",
    sports_action: "crisp_day",
    educational: "clean_studio",
    tutorial: "clean_studio",
    commercial: "vibrant_travel",
    events_weddings: "warm_film",
    gaming: "crisp_day",
    documentary: "doc_matte",
    social_media: "vibrant_travel",
    youtube: "clean_studio",
    product: "crisp_day",
    business_presentation: "clean_studio",
    storytelling: "warm_film",
    short_form: "vibrant_travel",
    long_form: "clean_studio",
  };

  function getPresetColor(presetId) {
    const p = COLOR_PRESETS.find((x) => x.id === presetId) || COLOR_PRESETS[0];
    return { ...defaultColor(), ...p.color };
  }

  function subtractSilences(duration, silences, pad = 0.12, minKeep = 0.6) {
    if (!silences || !silences.length) return [[0, duration]];
    const sorted = [...silences].sort((a, b) => a.start - b.start);
    const out = [];
    let cursor = 0;
    for (const s of sorted) {
      const end = Math.min(duration, s.start + pad);
      if (end - cursor >= minKeep) out.push([Number(cursor.toFixed(3)), Number(end.toFixed(3))]);
      cursor = Math.max(cursor, Math.max(0, s.end - pad));
    }
    if (duration - cursor >= minKeep) out.push([Number(cursor.toFixed(3)), Number(duration.toFixed(3))]);
    return out.length ? out : [[0, duration]];
  }

  function generatePlan(project, prefs) {
    const p = prefs || project.preferences;
    const videos = (project.assets || []).filter((a) => a.mediaType === "video");
    const images = (project.assets || []).filter((a) => a.mediaType === "image");
    const audios = (project.assets || []).filter((a) => a.mediaType === "audio");
    const category = p.category || project.category || "youtube";
    const presetId = PRESET_BY_CATEGORY[category] || "clean_studio";
    const colorLook = getPresetColor(presetId);

    const operations = [];
    const decisions = [];
    let cursor = 0;

    if (!videos.length) {
      return {
        planId: uid("plan"),
        videoCategory: category,
        objective: p.objective,
        strategySummary: "ارفع فيديو واحد على الأقل لتوليد خطة مونتاج ذكية.",
        estimatedDuration: 0,
        operations: [],
        decisions: [],
      };
    }

    const useLetterbox = Boolean(p.letterbox || category === "cinematic" || p.objective === "cinematic_storytelling");
    const minSilence = Math.max(0.35, 1.15 - (p.silenceSensitivity || 0.55) * 0.75);

    decisions.push({
      id: uid("dec"),
      summary: `تطبيق أسلوب «${category}» بدرجة ألوان «${presetId}»`,
      rationale: useLetterbox ? "مع أشرطة سينمائية (Letterbox) وانتقالات ناعمة." : "بإيقاع متوازن وتباين مريح للعين.",
    });

    videos.forEach((asset, vIdx) => {
      const dur = Math.max(0.5, asset.duration || 5);
      const silences = p.removeSilences && asset.analysis?.silences
        ? asset.analysis.silences.filter((s) => s.duration >= minSilence)
        : [];
      const segments = silences.length ? subtractSilences(dur, silences) : [[0, dur]];

      if (silences.length) {
        const kept = segments.reduce((sum, [a, b]) => sum + (b - a), 0);
        decisions.push({
          id: uid("dec"),
          summary: `إزالة ${(Math.max(0, dur - kept)).toFixed(1)} ثانية من فترات الصمت`,
          rationale: `تم الحفاظ على 0.12 ثانية تنفّس طبيعي قبل وبعد الكلام في ${asset.name}.`,
        });
      }

      segments.forEach(([sIn, sOut], sIdx) => {
        if ((vIdx > 0 || sIdx > 0) && p.includeSfx) {
          operations.push({ op: "add_sfx", sfxType: "whoosh", label: "Whoosh", timelineStart: Math.max(0, Number((cursor - 0.25).toFixed(3))) });
        }
        operations.push({
          op: "add_clip",
          trackId: "trk_v1",
          assetId: asset.id,
          sourceIn: sIn,
          sourceOut: sOut,
          timelineStart: Number(cursor.toFixed(3)),
          color: colorLook,
          volume: p.preserveOriginalAudio ? 1.0 : 0.0,
          label: segments.length > 1 ? `${asset.name} #${sIdx + 1}` : asset.name,
        });
        cursor += sOut - sIn;
      });
    });

    if (p.includeSfx && cursor >= 1.2) {
      operations.push({ op: "add_sfx", sfxType: "hit", label: "Subtle Hit", timelineStart: 0 });
    }

    if (p.includeBroll && images.length && cursor >= 3.5) {
      const step = Math.max(3.0, cursor / (images.length + 1));
      images.slice(0, 6).forEach((img, idx) => {
        operations.push({
          op: "add_clip",
          trackId: "trk_v2",
          assetId: img.id,
          sourceIn: 0,
          sourceOut: 2.5,
          timelineStart: Number(((idx + 1) * step).toFixed(3)),
          label: `B-Roll: ${img.name}`,
        });
      });
      decisions.push({ id: uid("dec"), summary: `إضافة ${Math.min(6, images.length)} لقطة B-Roll`, rationale: "من الصور التي رفعتها فقط لضمان الصلة والجودة." });
    }

    if (audios.length && p.musicPreference !== "none") {
      const m = audios[0];
      const vol = p.musicPreference === "subtle" ? 0.16 : p.musicPreference === "cinematic" ? 0.24 : 0.30;
      operations.push({
        op: "add_clip",
        trackId: "trk_a1",
        assetId: m.id,
        sourceIn: 0,
        sourceOut: Number(Math.min(m.duration || cursor, cursor).toFixed(3)),
        timelineStart: 0,
        volume: vol,
        label: `موسيقى: ${m.name}`,
      });
    }

    if (p.includeCaptions && cursor >= 1.5) {
      operations.push({ op: "add_caption", text: "عنوان افتتاحي — عدّله من قسم الترجمة", timelineStart: 0, duration: Math.min(3.5, cursor) });
      if (p.includeSfx) operations.push({ op: "add_sfx", sfxType: "pop", label: "Soft Pop", timelineStart: 0.05 });
    }

    if (useLetterbox) operations.push({ op: "set_letterbox", enabled: true });

    return {
      planId: uid("plan"),
      videoCategory: category,
      objective: p.objective,
      colorPreset: presetId,
      letterbox: useLetterbox,
      strategySummary: `تم إعداد خطة مونتاج مدتها ${cursor.toFixed(1)} ثانية (${operations.length} عملية تشمل القص والألوان والمؤثرات الصوتية).`,
      estimatedDuration: Number(cursor.toFixed(3)),
      operations,
      decisions,
    };
  }

  function applyPlan(project, plan, replaceExisting = true) {
    if (replaceExisting) project.tracks.forEach((t) => { t.clips = []; });
    for (const op of plan.operations || []) {
      if (op.op === "add_clip") {
        const asset = project.assets.find((a) => a.id === op.assetId);
        if (!asset) continue;
        const clip = TL.addClipFromAsset(project, asset, op.trackId, op.timelineStart);
        if (clip) {
          clip.sourceIn = op.sourceIn ?? 0;
          clip.sourceOut = op.sourceOut ?? asset.duration;
          clip.duration = Number(Math.max(0.3, clip.sourceOut - clip.sourceIn).toFixed(3));
          if (op.volume !== undefined) clip.volume = op.volume;
          if (op.color) clip.color = { ...op.color };
          if (op.label) clip.label = op.label;
        }
      } else if (op.op === "add_sfx") {
        TL.addSfxClip(project, op.sfxType, op.label, op.timelineStart || 0);
      } else if (op.op === "add_caption") {
        TL.addCaptionClip(project, op.text, op.timelineStart || 0, op.duration || 3.0);
      } else if (op.op === "set_letterbox") {
        project.renderSettings.letterbox = Boolean(op.enabled);
      }
    }
    project.aiDecisions = [...(plan.decisions || []), ...(project.aiDecisions || [])].slice(0, 30);
    project.lastPlan = plan;
  }

  function runAssistantCommand(project, instruction, selectedClipId = null) {
    const q = (instruction || "").toLowerCase().trim();
    const vClips = (TL.findTrack(project, "trk_v1") || { clips: [] }).clips;
    const mClips = (TL.findTrack(project, "trk_a1") || { clips: [] }).clips;
    const targets = selectedClipId ? vClips.filter((c) => c.id === selectedClipId) : vClips;
    const actions = [];

    if (/shorts|reels|tiktok|9:16|عمودي|شورتس|ريلز/.test(q)) {
      project.renderSettings.aspectRatio = "9:16";
      actions.push("تحويل الأبعاد إلى 9:16 (عمودي للشورتس والريلز)");
    } else if (/1:1|square|مربع/.test(q)) {
      project.renderSettings.aspectRatio = "1:1";
      actions.push("تحويل الأبعاد إلى 1:1 (مربع)");
    } else if (/16:9|youtube|عرضي|يوتيوب/.test(q)) {
      project.renderSettings.aspectRatio = "16:9";
      actions.push("تحويل الأبعاد إلى 16:9 (يوتيوب)");
    }

    if (/cinematic|سينمائي|دافئ|فيلم/.test(q)) {
      const look = getPresetColor("warm_film");
      targets.forEach((c) => { c.color = { ...look }; });
      project.renderSettings.letterbox = true;
      actions.push("تطبيق ألوان فيلم دافئ مع أشرطة سينمائية (Letterbox)");
    } else if (/أبيض وأسود|noir|b&w/.test(q)) {
      const look = getPresetColor("noir_bw");
      targets.forEach((c) => { c.color = { ...look }; });
      actions.push("تحويل الفيديو إلى أبيض وأسود بتباين سينمائي");
    } else if (/bright|إضاءة|واضح|ألوان/.test(q)) {
      const look = getPresetColor("crisp_day");
      targets.forEach((c) => { c.color = { ...look }; });
      actions.push("تحسين الإضاءة ووضوح الألوان");
    }

    if (/whoosh|مؤثر|صوت انتقال/.test(q)) {
      TL.addSfxClip(project, "whoosh", "Whoosh", 0.5);
      actions.push("إضافة مؤثر صوتي Whoosh على مسار SFX");
    }

    if (/music quieter|اخفض الموسيقى|صوت الموسيقى|duck/.test(q)) {
      project.audioMix.musicDuckingEnabled = true;
      mClips.forEach((c) => { c.volume = 0.12; });
      actions.push("خفض الموسيقى الخلفية إلى 12% لوضوح الصوت");
    }

    const sp = q.match(/(\d+(?:\.\d+)?)\s*x/);
    if (sp || /أسرع|faster|أبطأ|slow/.test(q)) {
      const val = Math.max(0.25, Math.min(3, sp ? parseFloat(sp[1]) : (/أبطأ|slow/.test(q) ? 0.75 : 1.25)));
      targets.forEach((c) => { c.speed = val; c.duration = Number(((c.sourceOut - c.sourceIn) / val).toFixed(3)); });
      actions.push(`ضبط السرعة إلى ${val.toFixed(2)}x`);
    }

    if (/subtitle|caption|ترجمة|كابشن|عنوان/.test(q)) {
      TL.addCaptionClip(project, "عنوان جديد — عدّله من قسم الترجمة", 0, 3.0);
      actions.push("إضافة شريط ترجمة قابل للتعديل");
    }

    if (!actions.length) {
      return {
        ok: false,
        reply: "جرّب أوامر مثل: «اجعله سينمائي»، «حوّله إلى شورتس 9:16»، «أضف مؤثر انتقال»، «اخفض الموسيقى»، «أبيض وأسود»، أو «أضف ترجمة».",
      };
    }

    project.aiDecisions.unshift({ id: uid("dec"), summary: instruction, rationale: actions.join(" • ") });
    return { ok: true, reply: "تم التنفيذ على التايملاين:\n• " + actions.join("\n• ") };
  }

  return { generatePlan, applyPlan, runAssistantCommand, getPresetColor };
})();
