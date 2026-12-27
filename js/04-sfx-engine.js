/* Real Synthesized Sound Effects Engine (Web Audio API) — zero external downloads */
window.AIVS_SFX = (function () {
  let ctx = null;
  function getCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  const LIBRARY = [
    { id: "whoosh", label: "Whoosh (انتقال ناعم)", desc: "صوت هواء سلس عند الانتقال بين اللقطات", duration: 0.7 },
    { id: "pop", label: "Soft Pop (ظهور نص)", desc: "نقرة دافئة عند ظهور عنوان أو كابشن", duration: 0.25 },
    { id: "rise", label: "Cinematic Rise (تصاعد)", desc: "تمهيد صوتي سينمائي قبل لقطة مهمة", duration: 1.4 },
    { id: "hit", label: "Subtle Hit (نبضة عميقة)", desc: "ضربة منخفضة هادئة لإبراز بداية المشهد", duration: 0.6 },
    { id: "click", label: "Clean Click (إيقاع سريع)", desc: "نقرة خفيفة مناسبة للفيديوهات السريعة", duration: 0.12 },
  ];

  function play(type, volume = 0.65) {
    try {
      const ac = getCtx();
      const now = ac.currentTime;
      const master = ac.createGain();
      master.gain.setValueAtTime(Math.max(0.01, Math.min(1, volume)), now);
      master.connect(ac.destination);

      if (type === "whoosh") {
        const len = Math.floor(ac.sampleRate * 0.7);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = ac.createBufferSource();
        src.buffer = buf;
        const filter = ac.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(220, now);
        filter.frequency.exponentialRampToValueAtTime(1400, now + 0.35);
        filter.frequency.exponentialRampToValueAtTime(300, now + 0.7);
        filter.Q.value = 1.6;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.55, now + 0.32);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        src.connect(filter).connect(g).connect(master);
        src.start(now);
      } else if (type === "pop") {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(180, now + 0.14);
        g.gain.setValueAtTime(0.45, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g).connect(master);
        osc.start(now);
        osc.stop(now + 0.2);
      } else if (type === "rise") {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(95, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 1.3);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.32, now + 1.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
        osc.connect(g).connect(master);
        osc.start(now);
        osc.stop(now + 1.42);
      } else if (type === "hit") {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(135, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.48);
        g.gain.setValueAtTime(0.65, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(g).connect(master);
        osc.start(now);
        osc.stop(now + 0.58);
      } else if (type === "click") {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(1100, now);
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(g).connect(master);
        osc.start(now);
        osc.stop(now + 0.07);
      }
    } catch {
      // Audio playback blocked before user gesture
    }
  }

  return { LIBRARY, play };
})();
