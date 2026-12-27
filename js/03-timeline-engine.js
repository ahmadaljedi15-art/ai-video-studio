/* Pure Multi-Track Timeline Engine — non-destructive clip & track operations */
window.AIVS_TIMELINE = (function () {
  const { uid, defaultColor, defaultTransform } = window.AIVS_SCHEMA;

  function findTrack(project, trackId) {
    return (project.tracks || []).find((t) => t.id === trackId) || null;
  }

  function findClip(project, clipId) {
    for (const track of project.tracks || []) {
      const clip = track.clips.find((c) => c.id === clipId);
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
      for (const c of track.clips) {
        const end = c.timelineStart + c.duration;
        if (end > maxEnd) maxEnd = end;
      }
    }
    return Math.max(maxEnd, 5);
  }

  function addClipFromAsset(project, asset, trackId = null, atTime = null) {
    let targetTrack = trackId ? findTrack(project, trackId) : null;
    if (!targetTrack) {
      if (asset.mediaType === "audio") targetTrack = project.tracks.find((t) => t.id === "trk_a2") || project.tracks.find((t) => t.type === "audio");
      else if (asset.mediaType === "image") targetTrack = project.tracks.find((t) => t.type === "overlay");
      else targetTrack = project.tracks.find((t) => t.type === "video");
    }
    if (!targetTrack || targetTrack.locked) return null;

    const endCursor = targetTrack.clips.reduce((m, c) => Math.max(m, c.timelineStart + c.duration), 0);
    const start = atTime !== null ? Math.max(0, atTime) : endCursor;
    const dur = Math.max(0.5, asset.duration || 5.0);

    const clip = {
      id: uid("clip"),
      trackId: targetTrack.id,
      assetId: asset.id,
      label: asset.name,
      clipType: targetTrack.type === "overlay" ? "overlay" : "media",
      sourceIn: 0,
      sourceOut: dur,
      timelineStart: Number(start.toFixed(3)),
      duration: Number(dur.toFixed(3)),
      speed: 1.0,
      volume: asset.mediaType === "audio" ? 0.35 : 1.0,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transform: defaultTransform(),
      color: defaultColor(),
      effects: [],
      transitionIn: { type: "none", duration: 0 },
      transitionOut: { type: "none", duration: 0 },
      keyframes: [],
      text: null,
      captionStyle: null,
    };
    targetTrack.clips.push(clip);
    sortTrack(targetTrack);
    return clip;
  }

  function splitClipAtTime(project, clipId, playheadTime) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return null;
    const rel = playheadTime - clip.timelineStart;
    if (rel <= 0.15 || rel >= clip.duration - 0.15) return null;

    const srcSplit = clip.sourceIn + rel * clip.speed;
    const right = JSON.parse(JSON.stringify(clip));
    right.id = uid("clip");
    right.sourceIn = Number(srcSplit.toFixed(3));
    right.timelineStart = Number(playheadTime.toFixed(3));
    right.duration = Number((clip.duration - rel).toFixed(3));
    right.label = `${clip.label} (B)`;

    clip.sourceOut = Number(srcSplit.toFixed(3));
    clip.duration = Number(rel.toFixed(3));
    clip.label = clip.label.includes("(A)") ? clip.label : `${clip.label} (A)`;

    track.clips.push(right);
    sortTrack(track);
    return right;
  }

  function deleteClip(project, clipId, ripple = false) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return false;
    const removedStart = clip.timelineStart;
    const removedDur = clip.duration;
    track.clips = track.clips.filter((c) => c.id !== clipId);
    if (ripple) {
      track.clips.forEach((c) => {
        if (c.timelineStart > removedStart) {
          c.timelineStart = Number(Math.max(0, c.timelineStart - removedDur).toFixed(3));
        }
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
    copy.label = `${clip.label} copy`;
    track.clips.push(copy);
    sortTrack(track);
    return copy;
  }

  function trimClip(project, clipId, deltaStart, deltaEnd) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return false;
    if (deltaStart) {
      const nextIn = Math.max(0, clip.sourceIn + deltaStart * clip.speed);
      const actualDelta = (nextIn - clip.sourceIn) / clip.speed;
      if (clip.duration - actualDelta >= 0.3) {
        clip.sourceIn = Number(nextIn.toFixed(3));
        clip.timelineStart = Number(Math.max(0, clip.timelineStart + actualDelta).toFixed(3));
        clip.duration = Number((clip.duration - actualDelta).toFixed(3));
      }
    }
    if (deltaEnd) {
      const nextDur = Math.max(0.3, clip.duration + deltaEnd);
      clip.duration = Number(nextDur.toFixed(3));
      clip.sourceOut = Number((clip.sourceIn + nextDur * clip.speed).toFixed(3));
    }
    return true;
  }

  function moveClip(project, clipId, newStart) {
    const { track, clip } = findClip(project, clipId);
    if (!track || !clip || track.locked) return false;
    clip.timelineStart = Number(Math.max(0, newStart).toFixed(3));
    sortTrack(track);
    return true;
  }

  function addCaptionClip(project, text, startTime, duration = 3.0) {
    const capTrack = project.tracks.find((t) => t.type === "caption");
    if (!capTrack || capTrack.locked) return null;
    const isRtl = /[\u0600-\u06FF]/.test(text);
    const clip = {
      id: uid("cap"),
      trackId: capTrack.id,
      assetId: null,
      label: text.slice(0, 22),
      clipType: "caption",
      sourceIn: 0,
      sourceOut: duration,
      timelineStart: Number(Math.max(0, startTime).toFixed(3)),
      duration: Number(Math.max(0.4, duration).toFixed(3)),
      speed: 1,
      volume: 0,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      transform: defaultTransform(),
      color: defaultColor(),
      effects: [],
      transitionIn: { type: "none", duration: 0 },
      transitionOut: { type: "none", duration: 0 },
      keyframes: [],
      text,
      captionStyle: {
        fontFamily: "Cairo, Inter, sans-serif",
        fontSize: 34,
        color: "#FFFFFF",
        backgroundColor: "rgba(0,0,0,0.68)",
        positionY: 0.85,
        rtl: isRtl,
      },
    };
    capTrack.clips.push(clip);
    sortTrack(capTrack);
    return clip;
  }

  return {
    findTrack,
    findClip,
    sortTrack,
    getTotalDuration,
    addClipFromAsset,
    splitClipAtTime,
    deleteClip,
    duplicateClip,
    trimClip,
    moveClip,
    addCaptionClip,
  };
})();
