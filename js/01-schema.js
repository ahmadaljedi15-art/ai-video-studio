/* Unified Project Data Model (v2.0.0) — Shared across Auto Edit, Pro Editor & AI Assistant */
window.AIVS_SCHEMA = (function () {
  const SCHEMA_VERSION = "2.0.0";

  const VIDEO_CATEGORIES = [
    { id: "talking_head", label: "فيديو حديث مباشر (Talking Head)" },
    { id: "podcast", label: "بودكاست (Podcast)" },
    { id: "interview", label: "مقابلة (Interview)" },
    { id: "cinematic", label: "سينمائي (Cinematic)" },
    { id: "travel", label: "سفر ومغامرات (Travel)" },
    { id: "sports_action", label: "رياضة وحركة (Sports)" },
    { id: "educational", label: "تعليمي وشرح (Educational)" },
    { id: "tutorial", label: "دروس تطبيقية (Tutorial)" },
    { id: "commercial", label: "إعلان وترويج (Commercial)" },
    { id: "events_weddings", label: "فعاليات ومناسبات (Events)" },
    { id: "gaming", label: "ألعاب (Gaming)" },
    { id: "documentary", label: "وثائقي (Documentary)" },
    { id: "social_media", label: "سوشال ميديا (Social Media)" },
    { id: "youtube", label: "يوتيوب (YouTube)" },
    { id: "product", label: "عرض منتج (Product)" },
    { id: "business_presentation", label: "عرض أعمال (Business)" },
    { id: "storytelling", label: "سرد قصصي (Storytelling)" },
    { id: "short_form", label: "فيديو قصير 9:16 (Shorts/Reels)" },
    { id: "long_form", label: "محتوى طويل (Long-form)" },
  ];

  const EDITING_OBJECTIVES = [
    { id: "professional_youtube", label: "مونتاج يوتيوب احترافي متوازن" },
    { id: "cinematic_storytelling", label: "سرد سينمائي هادئ ودافئ" },
    { id: "dynamic_social", label: "إيقاع سريع للسوشال ميديا" },
    { id: "educational_presentation", label: "تعليمي واضح ومرتّب" },
    { id: "podcast_editing", label: "بودكاست نقي بدون فترات صمت" },
    { id: "documentary_editing", label: "طابع وثائقي عميق" },
    { id: "commercial_editing", label: "إعلاني سريع وجذاب" },
    { id: "clean_minimal", label: "بسيط ونظيف (Clean Minimal)" },
    { id: "creative_energetic", label: "حيوي ومبدع" },
  ];

  const COLOR_PRESETS = [
    { id: "clean_studio", label: "ستوديو نقي", bar: "linear-gradient(90deg,#5c6470,#d6dbe3)", color: { brightness: 0.03, contrast: 1.06, saturation: 1.04, sepia: 0 } },
    { id: "warm_film", label: "فيلم دافئ", bar: "linear-gradient(90deg,#6e4c2e,#d99a4e)", color: { brightness: -0.02, contrast: 1.14, saturation: 0.94, sepia: 0.14 } },
    { id: "doc_matte", label: "وثائقي هادئ", bar: "linear-gradient(90deg,#3d434d,#8f98a6)", color: { brightness: 0, contrast: 1.08, saturation: 0.80, sepia: 0.04 } },
    { id: "crisp_day", label: "نهاري واضح", bar: "linear-gradient(90deg,#4f89a8,#e8f4fa)", color: { brightness: 0.06, contrast: 1.10, saturation: 1.12, sepia: 0 } },
    { id: "vibrant_travel", label: "ألوان سفر حيوية", bar: "linear-gradient(90deg,#2c8c7c,#e0a44c)", color: { brightness: 0.02, contrast: 1.12, saturation: 1.24, sepia: 0 } },
    { id: "noir_bw", label: "أبيض وأسود", bar: "linear-gradient(90deg,#1a1a1d,#c8c8cc)", color: { brightness: 0.01, contrast: 1.20, saturation: 0.0, sepia: 0 } },
  ];

  function uid(prefix = "id") {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function defaultTracks() {
    return [
      { id: "trk_v1", name: "Video 1 (Main)", type: "video", order: 0, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_v2", name: "B-Roll / Overlay", type: "overlay", order: 1, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_cap", name: "Captions", type: "caption", order: 2, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_txt", name: "Titles", type: "text", order: 3, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_a1", name: "Audio (Music)", type: "audio", order: 4, locked: false, muted: false, visible: true, clips: [] },
      { id: "trk_sfx", name: "SFX (Effects)", type: "sfx", order: 5, locked: false, muted: false, visible: true, clips: [] },
    ];
  }

  function defaultColor() {
    return { brightness: 0, contrast: 1, saturation: 1, sepia: 0, lutName: null };
  }

  function defaultTransform() {
    return { scale: 1, opacity: 1, subtleZoom: false };
  }

  function createProject(name = "مشروعي الجديد", category = "youtube") {
    const now = new Date().toISOString();
    return {
      schemaVersion: SCHEMA_VERSION,
      id: uid("proj"),
      name,
      createdAt: now,
      updatedAt: now,
      category,
      preferences: {
        objective: "professional_youtube",
        category: null,
        pacing: "balanced",
        removeSilences: true,
        silenceSensitivity: 0.55,
        includeBroll: true,
        includeCaptions: true,
        includeSfx: true,
        preserveOriginalAudio: true,
        musicPreference: "subtle",
        letterbox: false,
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
        letterbox: false,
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
    COLOR_PRESETS,
    uid,
    defaultTracks,
    defaultColor,
    defaultTransform,
    createProject,
  };
})();
