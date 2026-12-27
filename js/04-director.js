/* Browser-side AI Creative Director, Editing Decision Engine & NL Assistant (local zero-API mode) */
window.AIVS_DIRECTOR = (function () {
  const { uid, defaultColor } = window.AIVS_SCHEMA;
  const TL = window.AIVS_TIMELINE;

  const STRATEGIES = {
    talking_head: { look: { brightness: 0, contrast: 1.05, saturation: 1.04, temperature: 0.02 }, transition: "cut", trimSilence: true },
    podcast: { look: { brightness: 0.01, contrast: 1.05, saturation: 1.05, temperature: 0.08 }, transition: "cut", trimSilence: true },
    interview: { look: { brightness: 0, contrast: 1.04, saturation: 1.04, temperature: 0 }, transition: "cross_dissolve", trimSilence: true },
    cinematic: { look: { brightness: -0.02, contrast: 1.15, saturation: 0.92, temperature: 0.14 }, transition: "cross_dissolve", trimSilence: false },
    travel: { look: { brightness: 0.02, contrast: 1.1, saturation: 1.22, temperature: 0.04 }, transition: "cross_dissolve", trimSilence: false },
    sports_action: { look: { brightness: 0.01, contrast: 1.22, saturation: 1.1, temperature: 0 }, transition: "cut", trimSilence: false },
    educational: { look: { brightness: 0.04, contrast: 1.05, saturation: 1.03, temperature: 0 }, transition: "fade_black", trimSilence: true },
    tutorial: { look: { brightness: 0.04, contrast: 1.05, saturation: 1.03, temperature: 0 }, transition: "cut", trimSilence: true },
    commercial: { look: { brightness: 0.03, contrast: 1.12, saturation: 1.12, temperature: 0.02 }, transition: "cut", trimSilence: true },
    events_weddings: { look: { brightness: 0.03, contrast: 0.96, saturation: 1.05, temperature: 0.1 }, transition: "cross_dissolve", trimSilence: false },
    gaming: { look: { brightness: 0.01, contrast: 1.14, saturation: 1.18, temperature: 0 }, transition: "cut", trimSilence: true },
    documentary: { look: { brightness: 0, contrast: 1.06, saturation: 0.88, temperature: -0.04 }, transition: "cross_dissolve", trimSilence: false },
    social_media: { look: { brightness: 0.02, contrast: 1.12, saturation: 1.18, temperature: 0 }, transition: "cut", trimSilence: true },
    youtube: { look: { brightness: 0.01, contrast: 1.08, saturation: 1.1, temperature: 0 }, transition: "cut", trimSilence: true },
    product: { look: { brightness: 0.03, contrast: 1.12, saturation: 1.12, temperature: 0 }, transition: "cross_dissolve", trimSilence: true },
    business_presentation: { look: { brightness: 0.02, contrast: 1.04, saturation: 1.02, temperature: 0 }, transition: "fade_black", trimSilence: true },
    storytelling: { look: { brightness: -0.02, contrast: 1.12, saturation: 0.94, temperature: 0.12 }, transition: "cross_dissolve", trimSilence: false },
    short_form: { look: { brightness: 0.02, contrast: 1.14, saturation: 1.18, temperature: 0 }, transition: "cut", trimSilence: true },
    long_form: { look: { brightness: 0, contrast: 1.04, saturation: 1.04, temperature: 0 }, transition: "cross_dissolve", trimSilence: true },
  };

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
    const videos = project.assets.filter((a) => a.mediaType === "video");
    const images = project.assets.filter((a) => a.mediaType === "image");
    const audios = project.assets.filter((a) => a.mediaType === "audio");
    const category = p.category || project.category || "youtube";
    const strat = STRATEGIES[category] || STRATEGIES.youtube;

    const operations = [];
    const decisions = [];
    const warnings = [];
    let cursor = 0;

    if (!videos.length) {
      return {
        planId: uid("plan"),
        projectId: project.id,
        provider: "local_rules",
        videoCategory: category,
        objective: p.objective,
        strategySummary: "Upload at least one video file before generating an AI Auto Edit plan.",
        pacingModel: p.pacing,
        estimatedDuration: 0,
        operations: [],
        decisions: [],
        warnings: ["No video assets found."],
      };
    }

    const minSilence = Math.max(0.35, 1.15 - (p.silenceSensitivity || 0.5) * 0.75);
    const shouldTrim = p.removeSilences && strat.trimSilence;

    decisions.push({
      id: uid("dec"),
      source: "ai_director",
      category: "strategy",
      summary: `Applied '${category}' strategy with objective '${p.objective}'`,
      rationale: `Adaptive pacing (${p.pacing}), default transition: ${strat.transition}.`,
    });

    videos.forEach((asset, vIdx) => {
      const dur = Math.max(0.5, asset.duration || 5);
      const silences = shouldTrim && asset.analysis && asset.analysis.silences
        ? asset.analysis.silences.filter((s) => s.duration >= minSilence)
        : [];
      const segments = silences.length ? subtractSilences(dur, silences) : [[0, dur]];

      if (silences.length) {
        const kept = segments.reduce((sum, [a, b]) => sum + (b - a), 0);
        decisions.push({
          id: uid("dec"),
          source: "ai_director",
          category: "pacing",
          summary: `Removed ${Math.max(0, dur - kept).toFixed(1)}s of pauses from ${asset.name}`,
          rationale: "Kept 0.12s breathing pad to preserve natural speech.",
        });
      }

      segments.forEach(([sIn, sOut], sIdx) => {
        operations.push({
          op: "add_clip",
          trackType: "video",
          trackId: "trk_v1",
          assetId: asset.id,
          sourceIn: sIn,
          sourceOut: sOut,
          timelineStart: Number(cursor.toFixed(3)),
          volume: p.preserveOriginalAudio ? 1.0 : 0.0,
          color: { ...defaultColor(), ...strat.look },
          transitionIn: { type: (vIdx > 0 || sIdx > 0) && strat.transition !== "cut" ? strat.transition : "none", duration: 0.45 },
          label: segments.length > 1 ? `${asset.name} #${sIdx + 1}` : asset.name,
          rationale: `Primary narrative cut (${sIn.toFixed(1)}s–${sOut.toFixed(1)}s).`,
        });
        cursor += sOut - sIn;
      });
    });

    if (p.includeBroll && images.length && cursor >= 4) {
      const step = Math.max(3.5, cursor / (images.length + 1));
      images.slice(0, 6).forEach((img, idx) => {
        const pos = Number(((idx + 1) * step).toFixed(3));
        if (pos + 2.5 <= cursor) {
          operations.push({
            op: "add_clip",
            trackType: "overlay",
            trackId: "trk_v2",
            assetId: img.id,
            sourceIn: 0,
            sourceOut: 2.5,
            timelineStart: pos,
            label: `B-Roll: ${img.name}`,
            rationale: "User-uploaded B-roll overlay for visual variety.",
          });
        }
      });
    }

    if (audios.length && p.musicPreference !== "none") {
      const m = audios[0];
      const mDur = Math.min(m.duration || cursor, cursor);
      const vol = p.musicPreference === "subtle" ? 0.18 : p.musicPreference === "cinematic" ? 0.26 : 0.32;
      operations.push({
        op: "add_clip",
        trackType: "audio",
        trackId: "trk_a2",
        assetId: m.id,
        sourceIn: 0,
        sourceOut: Number(mDur.toFixed(3)),
        timelineStart: 0,
        volume: vol,
        label: `Music: ${m.name}`,
        rationale: `Balanced background music at ${Math.round(vol * 100)}% with ducking enabled.`,
      });
      operations.push({ op: "set_audio_ducking", params: { enabled: true, duckingDb: -12 } });
    }

    if (p.includeCaptions && cursor >= 1.5) {
      operations.push({
        op: "add_caption",
        trackType: "caption",
        trackId: "trk_cap",
        timelineStart: 0,
        sourceIn: 0,
        sourceOut: Math.min(3.5, cursor),
        text: "Opening caption — edit in Captions tab",
        rationale: "Non-destructive starter caption cue.",
      });
    }

    return {
      planId: uid("plan"),
      projectId: project.id,
      provider: "local_rules",
      videoCategory: category,
      objective: p.objective,
      strategySummary: `Planned ${videos.length} video(s) → ${cursor.toFixed(1)}s ${category} edit (${operations.length} operations).`,
      pacingModel: p.pacing,
      estimatedDuration: Number(cursor.toFixed(3)),
      operations,
      decisions,
      warnings,
    };
  }

  function applyPlan(project, plan, replaceExisting = true) {
    if (replaceExisting) {
      project.tracks.forEach((t) => { t.clips = []; });
    }
    const log = [];
    for (const op of plan.operations || []) {
      if (op.op === "add_clip") {
        const asset = project.assets.find((a) => a.id === op.assetId);
        if (!asset) continue;
        const clip = TL.addClipFromAsset(project, asset, op.trackId, op.timelineStart);
        if (clip) {
          clip.sourceIn = op.sourceIn ?? 0;
          clip.sourceOut = op.sourceOut ?? asset.duration;
          clip.duration = Number(Math.max(0.3, (clip.sourceOut - clip.sourceIn) / (op.speed || 1)).toFixed(3));
          if (op.volume !== undefined) clip.volume = op.volume;
          if (op.color) clip.color = { ...defaultColor(), ...op.color };
          if (op.transitionIn) clip.transitionIn = op.transitionIn;
          if (op.label) clip.label = op.label;
          clip.sourceReason = op.rationale;
          log.push(`Added ${clip.label}`);
        }
      } else if (op.op === "add_caption") {
        TL.addCaptionClip(project, op.text, op.timelineStart || 0, (op.sourceOut || 3) - (op.sourceIn || 0));
        log.push("Added starter caption");
      } else if (op.op === "set_audio_ducking") {
        project.audioMix.musicDuckingEnabled = Boolean(op.params && op.params.enabled);
        if (op.params && op.params.duckingDb !== undefined) project.audioMix.musicDuckingDb = op.params.duckingDb;
        log.push("Updated audio ducking");
      }
    }
    project.aiDecisions = [...(plan.decisions || []), ...(project.aiDecisions || [])].slice(0, 40);
    project.lastPlan = plan;
    return log;
  }

  function runAssistantCommand(project, instruction, selectedClipId = null) {
    const q = (instruction || "").toLowerCase().trim();
    const vClips = (project.tracks.find((t) => t.type === "video") || { clips: [] }).clips;
    const mClips = (project.tracks.find((t) => t.id === "trk_a2") || { clips: [] }).clips;
    const targets = selectedClipId ? vClips.filter((c) => c.id === selectedClipId) : vClips;
    const actions = [];

    if (/shorts|reels|tiktok|9:16|عمودي|شورتس|ريلز/.test(q)) {
      project.renderSettings.aspectRatio = "9:16";
      actions.push("Switched aspect ratio to 9:16 (vertical)");
    } else if (/1:1|square|مربع/.test(q)) {
      project.renderSettings.aspectRatio = "1:1";
      actions.push("Switched aspect ratio to 1:1 (square)");
    } else if (/16:9|landscape|عرضي|يوتيوب/.test(q)) {
      project.renderSettings.aspectRatio = "16:9";
      actions.push("Switched aspect ratio to 16:9 (landscape)");
    }

    if (/cinematic|film|moody|سينمائي/.test(q)) {
      targets.forEach((c) => {
        c.color = { ...defaultColor(), brightness: -0.02, contrast: 1.15, saturation: 0.92, temperature: 0.14 };
        c.transitionIn = { type: "cross_dissolve", duration: 0.5 };
      });
      actions.push(`Applied cinematic color grade & dissolve to ${targets.length} clip(s)`);
    } else if (/bright|color|إضاءة|ألوان|تلوين/.test(q)) {
      targets.forEach((c) => {
        c.color = { ...defaultColor(), brightness: 0.06, contrast: 1.08, saturation: 1.1 };
      });
      actions.push(`Boosted brightness & color balance on ${targets.length} clip(s)`);
    }

    if (/music quieter|lower music|duck|اخفض الموسيقى|صوت الموسيقى/.test(q)) {
      project.audioMix.musicDuckingEnabled = true;
      project.audioMix.musicDuckingDb = -14;
      mClips.forEach((c) => { c.volume = 0.12; });
      actions.push("Enabled stronger ducking (-14 dB) and lowered music to 12%");
    }

    const spMatch = q.match(/(\d+(?:\.\d+)?)\s*x/);
    if (spMatch || /faster|speed up|slower|slow motion|أسرع|أبطأ|بطيء/.test(q)) {
      const sp = Math.max(0.25, Math.min(3.0, spMatch ? parseFloat(spMatch[1]) : (/slow|أبطأ|بطيء/.test(q) ? 0.75 : 1.25)));
      targets.forEach((c) => {
        c.speed = sp;
        c.duration = Number(((c.sourceOut - c.sourceIn) / sp).toFixed(3));
      });
      actions.push(`Set playback speed to ${sp.toFixed(2)}x on ${targets.length} clip(s)`);
    }

    if (/subtitle|caption|ترجمة|كابشن/.test(q)) {
      TL.addCaptionClip(project, "New editable caption — edit in Captions tab", 0, 3.5);
      actions.push("Added an editable caption cue on the Captions track");
    }

    if (!actions.length) {
      return {
        ok: false,
        reply: "لم أفهم أمراً محدداً للتعديل. جرّب: \"اجعله مناسب ليوتيوب شورتس 9:16\" أو \"Make it more cinematic\" أو \"اخفض الموسيقى\" أو \"Speed up 1.25x\" أو \"أضف ترجمة\".",
      };
    }

    project.aiDecisions.unshift({
      id: uid("dec"),
      source: "ai_assistant",
      category: "command",
      summary: instruction,
      rationale: actions.join(" | "),
    });
    return { ok: true, reply: "تم التنفيذ على التايملاين:\n• " + actions.join("\n• ") };
  }

  return { generatePlan, applyPlan, runAssistantCommand, STRATEGIES };
})();
