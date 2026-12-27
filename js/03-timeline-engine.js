/* Multi-Track Timeline Engine — non-destructive clip, SFX, caption & track operations */
window.AIVS_TIMELINE = (function () {
  const { uid, defaultColor, defaultTransform } = window.AIVS_SCHEMA;

  const findTrack = (project, trackId) => (project.tracks || []).find((t) => t.id === trackId) || null;

  function findClip(project, clipId) {
    for (const track of project.tracks || []) {
      const clip = (track.clips || []).find((c) => c.id === clipId);
      if (clip) return { track, clip };
    }
    return { track: null, clip: null };
  }

  function sortTrack(track) {
    track.clips.sort((a, b) => a.timelineStart - b.timelineStart);
  }

  function getTotalDuration(project) {
    let maxEnd = 0;
    for (const track of project.tracks || []) {
      for (const c of track.clips || []) {
        const end = (c.timelineStart || 0) + (c.duration || 0);
        if (end > maxEnd) maxEnd = end;
      }
    }
    return maxEnd;
  }

  function addClipFromAsset(project, asset, trackId = null, atTime = null) {
    let track = trackId ? findTrack(project, trackId) : null;
    if (!track) {
      if (asset.mediaType === "audio") track = findTrack(project, "trk_a1");
      else if (asset.mediaType === "image") track = findTrack(project, "trk_v2");
      else track = findTrack(project, "trk_v1");
    }
    if (!track || track.locked) return null;

    const endCursor = track.clips.reduce((m, c) => Math.max(m, c.timelineStart + c.duration), 0);
    const start = atTime !== null ? Math.max(0, atTime) : endCursor;
    const dur = Math.max(0.5, asset.duration || 5);

    const clip = {
      id: uid("clip"),
      trackId: track.id,
      assetId: asset.id,
      label: asset.name,
      clipType: track.type,
      sourceIn: 0,
      sourceOut: dur,
      timelineStart: Number(start.toFixed(3)),
      duration: Number(dur.toFixed(3)),
      speed: 1.0,
      volume: asset.mediaType === "audio" ? 0.25 : 1.0,
      muted: false,
      transform: defaultTransform(),
      color: defaultColor(),
      transitionIn: { type: "none", duration: 0 },
      text: null,
      sfxType: null,
    };
    track.clips.push(clip);
    sortTrack(track);
    return clip;
  }

  function addSfxClip(project, sfxId, sfxLabel, atTime = 0, duration = 0.8) {
    const track = findTrack(project, "trk_sfx");
    if (!track || track.locked) return null;
    const clip = {
      id: uid("sfx"),
      trackId: track.id,
      assetId: null,
      label: `SFX: ${sfxLabel}`,
      clipType: "sfx",
      sourceIn: 0,
      sourceOut: duration,
      timelineStart: Number(Math.max(0, atTime).toFixed(3)),
      duration,
      speed: 1,
      volume: 0.7,
      muted: false,
      transform: defaultTransform(),
      color: defaultColor(),
      transitionIn: { type: "none", duration: 0 },
      text: null,
      sfxType: sfxId,
    };
    track.clips.push(clip);
    sortTrack(track);
    return clip;
  }

  function addCaptionClip(project, text, atTime = 0, duration = 3.0) {
    const track = findTrack(project, "trk_cap");
    if (!track || track.locked) return null;
    const clip = {
      id: uid("cap"),
      trackId: track.id,
      assetId: null,
      label: text.slice(0, 22),
      clipType: "caption",
      sourceIn: 0,
      sourceOut: duration,
      timelineStart: Number(Math.max(0, atTime).toFixed(3)),
      duration: Number(Math.max(0.5, duration).toFixed(3)),
      speed: 1,
      volume: 0,
      muted: false,
      transform: defaultTransform(),
      color: defaultColor(),
      transitionIn: { type: "none", duration: 0 },
      text,
      rtl: /[\u0600-\u06FF]/.test(text),
    };
    track.clips.push(clip);
    sortTrack(track);
    return clip;
  }

  function splitClipAtTime(project, clipId, t) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return null;
    const rel = t - clip.timelineStart;
    if (rel <= 0.15 || rel >= clip.duration - 0.15) return null;
    const splitSrc = clip.sourceIn + rel * (clip.speed || 1);
    const right = JSON.parse(JSON.stringify(clip));
    right.id = uid("clip");
    right.sourceIn = Number(splitSrc.toFixed(3));
    right.timelineStart = Number(t.toFixed(3));
    right.duration = Number((clip.duration - rel).toFixed(3));
    right.label = `${clip.label} (2)`;
    clip.sourceOut = Number(splitSrc.toFixed(3));
    clip.duration = Number(rel.toFixed(3));
    track.clips.push(right);
    sortTrack(track);
    return right;
  }

  function deleteClip(project, clipId, ripple = false) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return false;
    const start = clip.timelineStart;
    const dur = clip.duration;
    track.clips = track.clips.filter((c) => c.id !== clipId);
    if (ripple) {
      track.clips.forEach((c) => {
        if (c.timelineStart > start) c.timelineStart = Number(Math.max(0, c.timelineStart - dur).toFixed(3));
      });
    }
    return true;
  }

  function duplicateClip(project, clipId) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return null;
    const copy = JSON.parse(JSON.stringify(clip));
    copy.id = uid("clip");
    copy.timelineStart = Number((clip.timelineStart + clip.duration).toFixed(3));
    copy.label = `${clip.label} (نسخة)`;
    track.clips.push(copy);
    sortTrack(track);
    return copy;
  }

  return {
    findTrack, findClip, getTotalDuration,
    addClipFromAsset, addSfxClip, addCaptionClip,
    splitClipAtTime, deleteClip, duplicateClip,
  };
})();
