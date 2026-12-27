/* Unified versioned Project Data Model (v1.0.0) — matches backend Pydantic schema */
window.AIVS_SCHEMA = (function () {
  const SCHEMA_VERSION = "1.0.0";

  const VIDEO_CATEGORIES = [
    { id: "talking_head", label: "Talking Head" },
    { id: "podcast", label: "Podcast" },
    { id: "interview", label: "Interview" },
    { id: "cinematic", label: "Cinematic" },
    { id: "travel", label: "Travel" },
    { id: "sports_action", label: "Sports & Action" },
    { id: "educational", label: "Educational" },
    { id: "tutorial", label: "Tutorial" },
    { id: "commercial", label: "Commercial & Ads" },
    { id: "events_weddings", label: "Events & Weddings" },
    { id: "gaming", label: "Gaming" },
    { id: "documentary", label: "Documentary" },
    { id: "social_media", label: "Social Media" },
    { id: "youtube", label: "YouTube Video" },
    { id: "product", label: "Product Video" },
    { id: "business_presentation", label: "Business Presentation" },
    { id: "storytelling", label: "Storytelling" },
    { id: "short_form", label: "Short-form (9:16)" },
    { id: "long_form", label: "Long-form" },
  ];

  const EDITING_OBJECTIVES = [
    { id: "professional_youtube", label: "Professional YouTube Video" },
    { id: "cinematic_storytelling", label: "Cinematic Storytelling" },
    { id: "dynamic_social", label: "Dynamic Social Media Video" },
    { id: "educational_presentation", label: "Educational Presentation" },
    { id: "podcast_editing", label: "Podcast Editing" },
    { id: "documentary_editing", label: "Documentary Editing" },
    { id: "commercial_editing", label: "Commercial Editing" },
    { id: "clean_minimal", label: "Clean & Minimal" },
    { id: "creative_energetic", label: "Creative & Energetic" },
  ];

  function uid(prefix = "id") {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function defaultTracks() {
    return [
      { id: "trk_v1", name: "Video 1 (Main)", type: "video", order: 0, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_v2", name: "Video 2 (B-Roll)", type: "overlay", order: 1, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_cap", name: "Captions", type: "caption", order: 2, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_txt", name: "Titles & Text", type: "text", order: 3, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_a1", name: "Audio 1 (Dialogue)", type: "audio", order: 4, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_a2", name: "Audio 2 (Music)", type: "audio", order: 5, locked: false, muted: false, visible: true, clips: [] },
    ];
  }

  function defaultColor() {
    return {
      exposure: 0, brightness: 0, contrast: 1, saturation: 1,
      temperature: 0, tint: 0, highlights: 0, shadows: 0, lutName: null,
    };
  }

  function defaultTransform() {
    return {
      positionX: 0, positionY: 0, scale: 1, rotation: 0,
      cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0, opacity: 1,
    };
  }

  function createProject(name = "Untitled AI Video Project", category = "youtube") {
    const now = new Date().toISOString();
    return {
      schemaVersion: SCHEMA_VERSION,
      id: uid("proj"),
      name,
      description: "",
      createdAt: now,
      updatedAt: now,
      category,
      preferences: {
        objective: "professional_youtube",
        category: null,
        targetDuration: null,
        intensity: "medium",
        pacing: "balanced",
        removeSilences: true,
        silenceSensitivity: 0.5,
        includeBroll: true,
        includeCaptions: true,
        preserveOriginalAudio: true,
        musicPreference: "subtle",
        effectsAmount: "minimal",
      },
      assets: [],
      tracks: defaultTracks(),
      audioMix: {
        masterVolume: 1.0,
        normalizeLufs: -16.0,
        musicDuckingEnabled: true,
        musicDuckingDb: -12.0,
      },
      renderSettings: {
        resolution: "1080p",
        aspectRatio: "16:9",
        fps: 30,
        format: "mp4",
        videoCodec: "libx264",
        audioCodec: "aac",
        crf: 21,
        burnCaptions: false,
      },
      aiDecisions: [],
      lastPlan: null,
      historyCount: 0,
    };
  }

  return {
    SCHEMA_VERSION,
    VIDEO_CATEGORIES,
    EDITING_OBJECTIVES,
    uid,
    defaultTracks,
    defaultColor,
    defaultTransform,
    createProject,
  };
})();
