/**
 * Calcula — PURE fact engine (docs/CALCULA.md §4–§8). No DOM, no storage,
 * no clock: anything time-based takes an injectable `now` (ms epoch), and
 * every random choice takes an optional seedable `rng` (mulberry32).
 * Unit-tested in tests/calcula-facts.test.mjs.
 *
 * Fact shape: { op, a, b, answer } — for mul, a = the table t, b = 0..12.
 * Fact id: "mul:3x4".
 *
 * Multiple-choice item shape (elige / palabras / escucha):
 *   { id, fact, prompt: "3 × 4", words: "tres por cuatro",
 *     options: [4 values], answer: index of the right option (tracks the
 *     shuffle), answerText, values: [the 4 numbers behind the options] }
 * Escucha items add `speak` (the pregunta() text to say aloud).
 */
import { palabra, numeral, expresion, pregunta, OP_WORDS, OP_SYMBOLS } from "./numeros.js";

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** The tables offered in v1: la tabla del 0 … la tabla del 12. */
export const TABLES = Object.freeze(range(0, 12));
/** b runs 0..12 in every table (owner: "3x0 all the way to 3x12"). */
export const FACTORS = TABLES;

/**
 * Operation registry (§4.1). Everything downstream takes an `op` key, so a
 * new operation is a registry entry + copy, not a rewrite.
 */
export const OPS = Object.freeze({
  mul: Object.freeze({
    key: "mul",
    symbol: OP_SYMBOLS.mul,
    es: "Multiplicación",
    en: "Multiplication",
    word: OP_WORDS.mul,
    tables: TABLES,
    facts: (t) => FACTORS.map((b) => ({ op: "mul", a: t, b, answer: t * b })),
  }),
  // DESIGN STUB — division ships later (phase D) as fact families of mul.
  // Deliberately NOT active: do not uncomment without its tests + copy.
  // div: {
  //   key: "div", symbol: OP_SYMBOLS.div, es: "División", en: "Division",
  //   word: OP_WORDS.div, tables: range(1, 12),
  //   facts: (t) => FACTORS.map((b) => ({ op: "div", a: t * b, b: t, answer: b })),
  // },
});

function opOf(op) {
  const o = OPS[op];
  if (!o) throw new Error(`unknown or inactive op: ${op}`);
  return o;
}

/** Arithmetic per op (used to rebuild facts from ids and distractors). */
const COMPUTE = { mul: (a, b) => a * b };

/** Build one fact object. */
export function makeFact(op, a, b) {
  opOf(op);
  return { op, a, b, answer: COMPUTE[op](a, b) };
}

/** "mul:3x4" — accepts (fact) or (op, a, b). */
export function factId(op, a, b) {
  if (op && typeof op === "object") ({ op, a, b } = op);
  return `${op}:${a}x${b}`;
}

/** Inverse of factId → fact, or null if malformed/inactive. */
export function parseFactId(id) {
  const m = /^([a-z]+):(\d+)x(\d+)$/.exec(String(id));
  if (!m || !OPS[m[1]]) return null;
  return makeFact(m[1], Number(m[2]), Number(m[3]));
}

/** The 13 facts of table t, in order t×0 … t×12. */
export function tableFacts(op, t) {
  const o = opOf(op);
  if (!o.tables.includes(t)) throw new RangeError(`no table ${t} for ${op}`);
  return o.facts(t);
}

// ------------------------------------------------------------ rng helpers

/** Deterministic PRNG (mulberry32) for tests and reproducible rounds. */
export function mulberry32(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates on a copy; `rng` defaults to Math.random. */
export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ------------------------------------------------------------ distractors

/** Every distinct product in the 0–12 grid, ascending (the "nearby products" pool). */
const PRODUCTS = [...new Set(TABLES.flatMap((a) => FACTORS.map((b) => a * b)))].sort((x, y) => x - y);

/**
 * Wrong answers for a mul fact, most plausible first (§5):
 * 1. neighbouring row t×(b+1), t×(b−1)
 * 2. neighbouring table (t+1)×b, (t−1)×b
 * 3. the additive confusion t+b
 * 4. nearby products from the 0–12 grid, closest first (ties → smaller)
 * Never negative (factors below 0 are skipped), never the answer, unique.
 * Deterministic; returns `n` values (default 3).
 */
export function distractors(fact, n = 3) {
  const { a: t, b, answer } = fact;
  const out = [];
  const push = (v) => {
    if (Number.isInteger(v) && v >= 0 && v !== answer && !out.includes(v)) out.push(v);
  };
  const prod = (x, y) => (x < 0 || y < 0 ? -1 : x * y);
  push(prod(t, b + 1));
  push(prod(t, b - 1));
  push(prod(t + 1, b));
  push(prod(t - 1, b));
  push(t + b);
  const near = [...PRODUCTS].sort((x, y) => Math.abs(x - answer) - Math.abs(y - answer) || x - y);
  for (const v of near) {
    if (out.length >= n) break;
    push(v);
  }
  return out.slice(0, n);
}

/** Answer + 3 distractors, shuffled: { values, answer: index }. */
export function numericOptions(fact, rng = Math.random) {
  const values = shuffle([fact.answer, ...distractors(fact, 3)], rng);
  return { values, answer: values.indexOf(fact.answer) };
}

// ------------------------------------------------------------ round builders

const base = (fact) => ({ id: factId(fact), fact, prompt: numeral(fact), words: expresion(fact) });

/** One item of a given kind for any fact (rounds, repasa, timed answer modes). */
export function makeItem(fact, kind, rng = Math.random) {
  if (kind === "escribe") return { ...base(fact), answer: fact.answer, answerText: String(fact.answer) };
  const { values, answer } = numericOptions(fact, rng);
  if (kind === "palabras") {
    const options = values.map(palabra);
    return { ...base(fact), values, options, answer, answerText: options[answer] };
  }
  const item = { ...base(fact), values, options: values, answer, answerText: String(fact.answer) };
  if (kind === "escucha") item.speak = pregunta(fact);
  else if (kind !== "elige") throw new Error(`unknown item kind: ${kind}`);
  return item;
}

const round = (op, t, kind, rng) => shuffle(tableFacts(op, t), rng).map((f) => makeItem(f, kind, rng));

/** ✅ Elige: 13 items, each fact once, shuffled; 4 numeric options. */
export const buildElige = (op, t, rng = Math.random) => round(op, t, "elige", rng);
/** 🔤 En palabras: as Elige, options are Spanish words (palabra). */
export const buildPalabras = (op, t, rng = Math.random) => round(op, t, "palabras", rng);
/** ✏️ Escribe: 13 shuffled facts; `answer` is the number to type. */
export const buildEscribe = (op, t, rng = Math.random) => round(op, t, "escribe", rng);
/** 🎧 Escucha: 13 items; say `speak` (= pregunta), pick from 4 numerals. */
export const buildEscucha = (op, t, rng = Math.random) => round(op, t, "escucha", rng);

// ------------------------------------------------------------ Leitner (§4.2)

export const DAY = 24 * 60 * 60 * 1000;
/** Days until a fact in box 0..4 is due again (box 0 = unseen, never due). */
// Box 1 (just missed) is due again the SAME day so 🔁 Repasa brings misses
// back today; then 1 / 3 / 7 days as the fact climbs (lead decision 2026-12-01).
export const DUE_DAYS = Object.freeze([0, 0, 1, 3, 7]);
export const MAX_BOX = 4;
export const FLUENT_MS = 3000;
export const MS_WINDOW = 5;

/**
 * Next Leitner box. A miss always → box 1 (never below 1 once seen).
 * A right answer moves up one box, capped at 4 — EXCEPT an unseen fact
 * (box 0) answered right jumps to box 2 ("growing"): knowing it cold on
 * first sight should not look the same as a miss (box 1, "learning").
 */
export function nextBox(box, correct) {
  const b = Math.max(0, Math.min(MAX_BOX, Number(box) || 0));
  if (!correct) return 1;
  return b === 0 ? 2 : Math.min(MAX_BOX, b + 1);
}

/** Is a seen fact due for review at `now`? Unseen/undated entries are never due. */
export function isFactDue(entry, now) {
  if (!entry || typeof entry.at !== "number" || !(entry.box >= 1)) return false;
  return now - entry.at >= DUE_DAYS[Math.min(MAX_BOX, entry.box)] * DAY;
}

/** Median of numbers (even count → mean of the middle two, rounded). */
export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/**
 * Apply one answer to a fact entry; returns a NEW entry
 * { box, seen, right, wrong, at, msLog, ms }. Only CORRECT answers with a
 * positive finite `ms` enter the timing log (a fast wrong answer is not
 * fluency); `ms` = median of the last 5 logged times, or null.
 * `cap` (optional, ≥1) caps the resulting box: 🃏 Tarjetas "Lo calculo"
 * (worked it out with a strategy) is right but capped at box 3 — only
 * instant recall or timed fluency reaches box 4 (§4.2).
 *
 * Classic Leitner promotion (audit NH-1, 2026-12-01): a correct answer
 * moves the box up ONLY when the fact is new (box 0) or currently DUE
 * (isFactDue(prev, now)); a correct answer on a fact that is not due yet
 * updates the counts, timing log and `at` but keeps the box — so three
 * right rounds in one sitting leave a new fact at box 2, not 4. A miss
 * still drops to box 1 at once.
 */
export function updateFact(entry, { correct, ms, cap } = {}, now) {
  const prev = entry || {};
  const log = Array.isArray(prev.msLog) ? prev.msLog.filter((x) => Number.isFinite(x) && x > 0) : [];
  if (correct && Number.isFinite(ms) && ms > 0) log.push(Math.round(ms));
  const msLog = log.slice(-MS_WINDOW);
  const prevBox = Math.max(0, Math.min(MAX_BOX, Number(prev.box) || 0));
  const promote = !correct || prevBox === 0 || isFactDue(prev, now);
  const box0 = promote ? nextBox(prevBox, !!correct) : prevBox;
  return {
    box: Number.isInteger(cap) && cap >= 1 ? Math.min(cap, box0) : box0,
    seen: (Number(prev.seen) || 0) + 1,
    right: (Number(prev.right) || 0) + (correct ? 1 : 0),
    wrong: (Number(prev.wrong) || 0) + (correct ? 0 : 1),
    at: now,
    msLog,
    ms: median(msLog),
  };
}

/**
 * Mapa colour (§4.2): new (unseen) · learning (box ≤ 1) · growing
 * (box 2–3, or box 4 without a fast-enough median) · fluent (box 4 AND
 * median ≤ 3000 ms).
 */
export function mastery(entry) {
  if (!entry || !(Number(entry.seen) > 0)) return "new";
  const box = Number(entry.box) || 0;
  if (box <= 1) return "learning";
  if (box >= MAX_BOX && typeof entry.ms === "number" && entry.ms <= FLUENT_MS) return "fluent";
  return "growing";
}

/** Mastery counts for one table: { new, learning, growing, fluent } (sum 13). */
export function tableMastery(factsState, op, t) {
  const counts = { new: 0, learning: 0, growing: 0, fluent: 0 };
  for (const f of tableFacts(op, t)) counts[mastery(factsState?.[factId(f)])]++;
  return counts;
}

/**
 * Review priority over every SEEN fact (unseen facts are never queued):
 * due facts first (lowest box, then most overdue), then the rest weakest
 * first (lowest box, lowest accuracy, slowest median, oldest). Returns
 * [{ id, fact, entry, due }].
 */
export function repasaPriority(factsState, now) {
  const rows = [];
  for (const [id, entry] of Object.entries(factsState || {})) {
    const fact = parseFactId(id);
    if (!fact || !entry || !(Number(entry.seen) > 0)) continue;
    const box = Number(entry.box) || 0;
    const due = isFactDue(entry, now);
    const overdue = due ? now - entry.at - DUE_DAYS[Math.min(MAX_BOX, box)] * DAY : 0;
    const acc = (Number(entry.right) || 0) / (Number(entry.seen) || 1);
    rows.push({ id, fact, entry, due, box, overdue, acc, ms: entry.ms ?? Infinity, at: entry.at ?? 0 });
  }
  rows.sort((x, y) =>
    (y.due - x.due) || (x.box - y.box) ||
    (x.due ? y.overdue - x.overdue : (x.acc - y.acc) || (y.ms - x.ms) || (x.at - y.at)) ||
    x.id.localeCompare(y.id));
  return rows.map(({ id, fact, entry, due }) => ({ id, fact, entry, due }));
}

/**
 * 🔁 Repasa: up to `limit` facts — due ones first, topped up with the
 * weakest seen facts, so it is never empty once any fact has been seen.
 * The chosen facts are then shuffled for play. Returns fact objects.
 */
export function buildRepasa(factsState, now, limit = 13, rng = Math.random) {
  return shuffle(repasaPriority(factsState, now).slice(0, limit).map((r) => r.fact), rng);
}

// ------------------------------------------------------------ ⏱️ Contrarreloj (§8)

/** Time limits offered on the setup screen, seconds; null = Modo calma
 *  (WWC 1–5 min window — 30 s was dropped in the research revision). */
export const TIME_LIMITS = Object.freeze([60, 120, 180, 300, null]);

/**
 * Default limit: 1 min per chosen table (~13 facts/min), capped at 5 min,
 * rounded UP to an offered limit (4 tables → 5 min: never less time than
 * the 1-min-per-table rule gives).
 */
export function defaultSeconds(tables) {
  const want = Math.max(1, new Set((tables || []).map(Number)).size) * 60;
  return TIME_LIMITS.find((s) => s != null && s >= want) ?? 300;
}

/** Ruta sugerida (§9, WWC sequencing): a suggestion, never a lock. */
export const RUTA = Object.freeze([0, 1, 10, 5, 2, 9, 3, 4, 6, 7, 8, 11, 12]);

/** Tarjetas "Lo calculo" box cap (§4.2). */
export const CALCULO_CAP = 3;
/** Contrarreloj history length per signature (meet-or-beat chart). */
export const HISTORY_RUNS = 10;

const cleanTables = (op, tables) => {
  const o = opOf(op);
  const list = [...new Set((tables || []).map(Number))].sort((x, y) => x - y);
  if (!list.length) throw new RangeError("choose at least one table");
  for (const t of list) if (!o.tables.includes(t)) throw new RangeError(`no table ${t} for ${op}`);
  return list;
};

/** Every fact of every chosen table exactly once (duplicates ignored), shuffled. */
export function buildTimed(op, tables, rng = Math.random) {
  return shuffle(cleanTables(op, tables).flatMap((t) => tableFacts(op, t)), rng);
}

/** Personal-best key: "mul|3,4|60" or "mul|3|calma" (tables sorted, deduped). */
export function timedSignature(op, tables, seconds) {
  const list = cleanTables(op, tables);
  if (seconds != null && !(Number.isInteger(seconds) && seconds > 0)) {
    throw new RangeError(`seconds must be a positive integer or null, got ${seconds}`);
  }
  return `${op}|${list.join(",")}|${seconds == null ? "calma" : seconds}`;
}

/** Parse a signature back: { op, tables, seconds|null } or null. */
export function parseSignature(sig) {
  const m = /^([a-z]+)\|(\d+(?:,\d+)*)\|(\d+|calma)$/.exec(String(sig));
  if (!m) return null;
  return { op: m[1], tables: m[2].split(",").map(Number), seconds: m[3] === "calma" ? null : Number(m[3]) };
}

// ------------------------------------------------------------ activities (§7)

/**
 * Activity metadata. `track` is the scoring track (CLAUDE.md rule 3):
 * "none" unscored · "stars" ⭐ (STARS_PER_TABLE denominator) · "badges"
 * 🎧 parallel track, never in ⭐ · "timed" ⏱️ personal bests only.
 * `perTable` = appears as a card on the Tabla screen.
 */
export const ACTIVITIES = Object.freeze([
  { key: "estudia", icon: "📖", es: "Estudia la tabla", en: "Study the table", track: "none", perTable: true },
  { key: "tarjetas", icon: "🃏", es: "Tarjetas", en: "Flash cards", track: "none", perTable: true },
  { key: "elige", icon: "✅", es: "Elige", en: "Pick the answer", track: "stars", perTable: true },
  { key: "escribe", icon: "✏️", es: "Escribe", en: "Type the answer", track: "stars", perTable: true },
  { key: "palabras", icon: "🔤", es: "En palabras", en: "Pick the Spanish word", track: "stars", perTable: true },
  { key: "escucha", icon: "🎧", es: "Escucha", en: "Listen & answer", track: "badges", perTable: true },
  { key: "reloj", icon: "⏱️", es: "Contrarreloj", en: "Timed practice", track: "timed", perTable: false },
]);
export const actMeta = (key) => ACTIVITIES.find((a) => a.key === key) || null;

export const STAR_ACTS = Object.freeze(["elige", "escribe", "palabras"]);
export const LISTEN_ACT = "escucha";
export const ITEMS_PER_ROUND = 13;
export const STARS_PER_TABLE = 9;
export const TOTAL_STARS = 117;
