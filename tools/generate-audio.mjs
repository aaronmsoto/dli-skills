/**
 * M12 audio generation (dev-only tooling — like Playwright/axe, never an
 * app dependency, never run in CI). Generates the static Spanish clips
 * the app plays, using the owner's ElevenLabs account.
 *
 * Secrets: reads ELEVENLABS_API_KEY (and optional ELEVENLABS_VOICE_ID /
 * ELEVENLABS_MODEL) from the environment or a local .env file. The key
 * must NEVER be committed, printed, or reach CI — .env is git-ignored.
 *
 * Usage:
 *   node tools/generate-audio.mjs --samples          # audition set only
 *   node tools/generate-audio.mjs --sets 1,2         # specific groups
 *   node tools/generate-audio.mjs --sets all         # full dataset
 *   node tools/generate-audio.mjs --stretch          # M26 stretch phrases (all verbs)
 *   node tools/generate-audio.mjs --cuentos          # 📚 Cuentos (stories, glossary, Escucha)
 *   node tools/generate-audio.mjs --cuentos --story leon-raton   # one story (comma list ok)
 *   node tools/generate-audio.mjs --calcula          # 🔢 Calcula (169 × facts + number words)
 *   add --dry-run to any mode: list what is missing and the credit cost, call nothing
 *
 * Cuentos/Calcula texts come from tools/audio-texts.mjs. They get the slow
 * "s" clip only where the app offers 🐢 Despacio (paragraphs, Escucha);
 * pass --both-speeds to render "s" for every text anyway.
 *
 * Output: audio/clips/<slug>-<hash>.mp3 + audio/manifest.json mapping
 * EXACT spoken text → clip path. Two variants per form: person-prefixed
 * ("yo hablo") for say/sayForm paths, and bare ("hablo") for 🎧 Escucha
 * (whose prompt must not reveal the person). Identical texts dedupe
 * naturally (ser/ir preterite "fue" is one clip). Idempotent: existing
 * manifest entries with a present file are skipped, so re-runs only fill
 * gaps. Sequential requests with backoff (free/starter concurrency).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SETS } from "../js/verbs.js";
import { conjugate, conjugateStretch, TENSES, STRETCH_TENSES } from "../js/conjugator.js";
import { cuentosTexts, calculaTexts } from "./audio-texts.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = join(ROOT, "audio");
const CLIPS = join(OUT, "clips");
const MANIFEST = join(OUT, "manifest.json");

// ---- env (.env fallback; never log values) ----
function loadEnv() {
  try {
    for (const line of readFileSync(join(ROOT, ".env"), "utf8").split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch { /* no .env — rely on the environment */ }
}
loadEnv();
const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID || "rixsIpPlTphvsJd2mI03"; // owner-chosen, 2026-07-08
const MODEL = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";
const FORMAT = process.env.ELEVENLABS_FORMAT || "mp3_22050_32"; // compact; short phrases
// Dual-generated speeds (owner decision 2026-07-08): the UI's 🔊 normal
// and 🐢 despacio play REAL clips at different paces — no playbackRate
// tricks. 0.70 is ElevenLabs' floor.
const SPEEDS = { n: 0.85, s: 0.70 };

// Must match SPEECH_PERSONS in js/app.js (short spoken person words).
const SPEECH_PERSONS = ["yo", "tú", "él", "nosotros", "vosotros", "ellos"];

// ---- what to say ----
function phrasesForSets(setIds) {
  const texts = new Set();
  for (const id of setIds) {
    for (const verb of SETS[id - 1].verbs) {
      for (const tense of TENSES) {
        const forms = conjugate(verb, tense);
        for (let p = 0; p < 6; p++) {
          texts.add(`${SPEECH_PERSONS[p]} ${forms[p]}`); // say/sayForm paths
          texts.add(forms[p]); // bare form for 🎧 Escucha
        }
      }
    }
  }
  return [...texts];
}

// M26 stretch constructions (Estudia/Práctica tap-to-hear). Person-prefixed
// ONLY: sayForm speaks "yo voy a hablar"; there is no stretch Escucha, so
// no bare variants. The js/app.js stretchSpeakable probe checks
// `yo <first form>` — these texts satisfy it once generated.
function stretchPhrases() {
  const texts = new Set();
  for (const set of SETS) {
    for (const verb of set.verbs) {
      for (const tense of STRETCH_TENSES) {
        const forms = conjugateStretch(verb, tense);
        for (let p = 0; p < 6; p++) texts.add(`${SPEECH_PERSONS[p]} ${forms[p]}`);
      }
    }
  }
  return [...texts];
}

// Audition set: everyday + tricky (accents, diphthongs, irregulars).
const SAMPLES = [
  "yo hablo", "tú tenías", "él hizo", "nosotros fuimos",
  "ellos leyeron", "yo empecé", "habló", "oían",
  "Hola", // the 🔊 toggle's unmute greeting
];

// M18.2/M19 nest nouns (El Nido tap-to-hear): the EXACT strings js/nido.js
// speaks — single items and the "tier y pluma" combinations. Keep in sync
// with TIER_NAMES/PLUMA in js/nido.js; run with --nest.
const NEST_PHRASES = [
  "la brizna", "la ramita", "la flor", "la pluma",
  "la brizna y la pluma", "la ramita y la pluma", "la flor y la pluma",
];

// ---- filenames: diacritic-stripped slug + hash (hablo vs habló) ----
function slug(text) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
function hashTag(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h.toString(36);
}
// Slug capped at 60 chars (Cuentos paragraphs would exceed NAME_MAX);
// the hash is of the FULL text, so names stay unique. Every pre-cap clip's
// slug is shorter, so existing filenames are unchanged.
const fileFor = (text, v) => `clips/${slug(text).slice(0, 60).replace(/-$/, "")}-${hashTag(text)}-${v}.mp3`;

// ---- generation ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tts(text, speed) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=${FORMAT}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "xi-api-key": KEY, "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: MODEL, voice_settings: { speed } }),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (res.status === 429 || res.status >= 500) {
      await sleep(1500 * attempt);
      continue;
    }
    throw new Error(`TTS ${res.status} for "${text}": ${(await res.text()).slice(0, 200)}`);
  }
  throw new Error(`TTS retries exhausted for "${text}"`);
}

async function run() {
  const args = process.argv.slice(2);
  const samplesOnly = args.includes("--samples");
  const nestOnly = args.includes("--nest");
  const stretchOnly = args.includes("--stretch");
  const setsArg = args.includes("--sets") ? args[args.indexOf("--sets") + 1] : null;
  const dryRun = args.includes("--dry-run");
  const bothSpeeds = args.includes("--both-speeds");
  const storyArg = args.includes("--story") ? args[args.indexOf("--story") + 1] : null;
  const ALL = Object.keys(SPEEDS);
  /** [text, variants[]] — Conjuga modes always get both speeds. */
  let jobs = null;
  let texts;
  if (samplesOnly) {
    texts = SAMPLES;
  } else if (nestOnly) {
    texts = NEST_PHRASES;
  } else if (stretchOnly) {
    texts = stretchPhrases();
  } else if (args.includes("--cuentos") || args.includes("--calcula")) {
    const ids = storyArg ? storyArg.split(",") : null;
    const list = args.includes("--cuentos") ? cuentosTexts(ids) : calculaTexts();
    if (ids && list.length <= 1) {
      console.error(`--story: no texts for "${storyArg}" (use story ids, e.g. leon-raton)`);
      process.exit(1);
    }
    jobs = list.map(({ text, slow }) => [text, slow || bothSpeeds ? ALL : ["n"]]);
  } else if (setsArg) {
    const ids = setsArg === "all" ? SETS.map((s) => s.id) : setsArg.split(",").map(Number);
    texts = phrasesForSets(ids);
  } else {
    console.error("Pass --samples, --nest, --stretch, --cuentos, --calcula, or --sets 1,2 | --sets all");
    process.exit(1);
  }

  jobs ??= texts.map((t) => [t, ALL]);
  // manifest: text → { n: path, s?: path } (normal 0.85 / slow 0.70)
  const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};
  const todo = [];
  let wanted = 0;
  for (const [text, variants] of jobs) {
    for (const v of variants) {
      wanted++;
      if (!(manifest[text]?.[v] && existsSync(join(OUT, manifest[text][v])))) todo.push([text, v]);
    }
  }
  const skipped = wanted - todo.length;
  if (dryRun) {
    const cost = todo.reduce((n, [t]) => n + t.length, 0);
    const slow = todo.filter(([, v]) => v === "s").length;
    console.log(`dry run: ${jobs.length} texts, ${todo.length} clips missing (${todo.length - slow} normal, ${slow} slow), ${skipped} present`);
    console.log(`would use ≈ ${cost} credits (1 per character, ${MODEL})`);
    for (const [t, v] of todo.slice(0, 8)) console.log(`  ${v}  ${t.length > 90 ? t.slice(0, 87) + "…" : t}`);
    return;
  }
  if (!KEY) {
    console.error("ELEVENLABS_API_KEY missing (env or .env). Aborting — nothing generated.");
    process.exit(1);
  }
  mkdirSync(CLIPS, { recursive: true });
  let made = 0, chars = 0;
  // small worker pool (Creator tier supports concurrency); manifest
  // checkpoints after every clip so an interrupted run resumes cleanly
  const POOL = Number(process.env.ELEVEN_CONCURRENCY || 4);
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const [text, v] = todo[next++];
      const audio = await tts(text, SPEEDS[v]);
      if (audio.length < 500) throw new Error(`suspiciously small clip for "${text}" (${audio.length}B)`);
      const rel = fileFor(text, v);
      writeFileSync(join(OUT, rel), audio);
      manifest[text] = { ...manifest[text], [v]: rel };
      made++;
      chars += text.length;
      writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + "\n");
      if (made % 200 === 0) console.log(`…${made}/${todo.length}`);
      await sleep(120);
    }
  }
  await Promise.all(Array.from({ length: POOL }, worker));
  console.log(`done: ${made} generated (${chars} credits ≈ chars), ${skipped} already present, manifest ${Object.keys(manifest).length} texts`);
}

run().catch((e) => { console.error(e.message); process.exit(1); });
