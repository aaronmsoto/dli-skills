/**
 * Spanish audio, two backends (M12):
 *  1. Pre-generated clips (audio/manifest.json → mp3s, one per exact spoken
 *     text) — recorded once with ElevenLabs by the owner, served as static
 *     assets like images. No text ever leaves the device at runtime.
 *  2. Web Speech API fallback — device-local, works offline.
 * UI gates on `audioAvailable()` (either backend). `ttsAvailable()` still
 * reports the local-voice backend alone. Everything hides when neither
 * backend exists (offline device without a Spanish voice).
 */

let cachedVoice = null;
let voicesReady = false;

// Latin American Spanish first (owner, 2026-12-03 — US DLI classrooms use
// Latin American pronunciation; a Spain voice says "doce" with a "th").
// Tier 3: Mexico / US / Latin America (es-419); tier 2: any other Latin
// American country; tier 0: Spain or a bare "es". Being installed on the
// device (localService) only breaks ties WITHIN a tier.
const LATAM_PRIMARY = /^es[-_](mx|us|419)\b/i;
const LATAM_OTHER = /^es[-_](ar|bo|cl|co|cr|cu|do|ec|gt|hn|ni|pa|pe|pr|py|sv|uy|ve)\b/i;

/** Pure (unit-tested): pick the best Spanish voice from a voice list. */
export function chooseSpanishVoice(voices) {
  const es = (voices ?? []).filter((v) => v?.lang?.toLowerCase().startsWith("es"));
  if (!es.length) return null;
  const tier = (v) => (LATAM_PRIMARY.test(v.lang) ? 3 : LATAM_OTHER.test(v.lang) ? 2 : 0);
  const rank = (v) => tier(v) * 2 + (v.localService ? 1 : 0);
  return [...es].sort((a, b) => rank(b) - rank(a))[0];
}

function pickVoice() {
  return chooseSpanishVoice(window.speechSynthesis?.getVoices?.() ?? []);
}

// Apps that gate UI on a voice (Cuentos, Calcula — no clips yet) subscribe
// here so they can re-render when a voice turns up after first paint.
const voiceListeners = new Set();

function refreshVoice() {
  const had = cachedVoice !== null;
  cachedVoice = pickVoice();
  voicesReady = true;
  if (had !== (cachedVoice !== null)) {
    for (const cb of voiceListeners) { try { cb(); } catch { /* never break audio */ } }
  }
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  refreshVoice();
  // Chrome loads voices asynchronously.
  window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoice);
}

export function ttsAvailable() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  // Re-poll until a voice is found: Chrome returns [] on first call and
  // some browsers never fire voiceschanged (2026-12-02 audio fix).
  if (!voicesReady || cachedVoice === null) refreshVoice();
  return cachedVoice !== null;
}

/** Subscribe to the local-voice backend appearing/disappearing. */
export function onVoicesChange(cb) {
  voiceListeners.add(cb);
  return () => voiceListeners.delete(cb);
}

/** Resolves once the browser has reported its voices (or after timeoutMs) —
 *  await at boot so the first render already knows whether TTS exists. */
export function voicesSettled(timeoutMs = 1200) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!synth) return Promise.resolve();
  if ((synth.getVoices?.() ?? []).length) { refreshVoice(); return Promise.resolve(); }
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", done);
      refreshVoice();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener?.("voiceschanged", done);
  });
}

// ---------------- clip backend (M12) ----------------

let clipIndex = null; // { base, map: spokenText → relative mp3 path }
let currentClip = null;

/** Load the clip manifest (call once at boot; resolves even offline). */
export async function initClips(base = "audio/") {
  try {
    const res = await fetch(`${base}manifest.json`);
    if (res.ok) clipIndex = { base, map: await res.json() };
  } catch { /* offline or clips absent — Web Speech remains the fallback */ }
}

export function clipsAvailable() {
  return clipIndex !== null;
}

/** The loaded manifest map (spoken text → clip files), or null. Descargas
 *  (M25.3) derives per-group download lists from it. */
export function clipMap() {
  return clipIndex?.map ?? null;
}

/** Whether a specific spoken text has a pre-generated clip. Stretch-tense
 *  surfaces (M26) gate per-text: their clips don't exist until the owner's
 *  ElevenLabs run, and a 🔊 button that plays nothing breaks rule 1. */
export function hasClip(text) {
  return !!clipIndex?.map[text];
}

/** Either backend works → audio UI may render. */
export function audioAvailable() {
  return clipsAvailable() || ttsAvailable();
}

let pendingResolve = null;
// Chrome bug: an utterance with no live JS reference can be garbage-
// collected mid-speech and never fire "end" — hold the current one.
let currentUtterance = null;

/** Speak Spanish text: clip first, Web Speech fallback. Returns a Promise
 *  that resolves when playback finishes (or immediately if no audio). */
export function speak(text, rate = 0.85) {
  if (pendingResolve) { pendingResolve(); pendingResolve = null; }
  currentClip?.pause();
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  // Cancel only when something is queued or playing (or to stop): an
  // unconditional cancel() right before speak() can make Chrome drop the
  // next utterance. speak("") still stops everything.
  if (synth && (!text || synth.speaking || synth.pending)) synth.cancel?.();

  if (!text) return Promise.resolve();
  // dual-generated speeds (owner, 2026-07-08): 🐢 plays a REAL slower
  // recording (0.70) rather than a playbackRate trick; normal is 0.85
  const rel = clipIndex?.map[text]?.[rate <= 0.5 ? "s" : "n"];
  if (rel) {
    const clip = new Audio(clipIndex.base + rel);
    currentClip = clip;
    return new Promise(resolve => {
      pendingResolve = resolve;
      const done = () => { if (pendingResolve === resolve) pendingResolve = null; resolve(); };
      clip.addEventListener("ended", done, { once: true });
      clip.addEventListener("error", done, { once: true });
      clip.play().catch(done);
    });
  }
  if (!ttsAvailable()) return Promise.resolve();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = cachedVoice;
  u.lang = cachedVoice.lang;
  u.rate = rate;
  currentUtterance = u;
  return new Promise(resolve => {
    pendingResolve = resolve;
    // Watchdog: if "end" never arrives (Chrome/Safari quirks), resolve
    // anyway so sequences like the Calcula chant never stall.
    const watchdog = setTimeout(() => done(), Math.max(4000, (text.length * 160) / Math.max(rate, 0.3)));
    const done = () => {
      clearTimeout(watchdog);
      if (currentUtterance === u) currentUtterance = null;
      if (pendingResolve === resolve) pendingResolve = null;
      resolve();
    };
    u.addEventListener("end", done, { once: true });
    u.addEventListener("error", done, { once: true });
    synth.resume?.(); // Chrome can be left in a paused state
    synth.speak(u);
  });
}

// ---------------- tiny synthesized game SFX (M18.1 "Chispa") ----------------
// WebAudio oscillator blips for game juice — no files, no manifest entries.
// The context is created lazily inside a user-gesture call chain (iOS unlock
// rule) and every call is fail-safe: sound is juice, never the only signal.

let sfxCtx = null;

function sfxContext() {
  if (sfxCtx) return sfxCtx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  sfxCtx = new AC();
  return sfxCtx;
}

/** Short celebratory blip. kind: "match" (two rising notes) | "run" (three). */
export function chirp(kind = "match") {
  try {
    const c = sfxContext();
    if (!c) return;
    if (c.state === "suspended") c.resume();
    const notes = kind === "run" ? [523.25, 659.25, 783.99] : [523.25, 783.99];
    notes.forEach((freq, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      const t0 = c.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.2);
    });
  } catch { /* decorative only — never break gameplay */ }
}
