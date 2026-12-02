/**
 * Calcula progress (docs/CALCULA.md §4.2) — localStorage key `calcula.v1`:
 *   { best:  { "<op>.<t>.<act>": { score, total, stars, plays, at } },  // ⭐ / 🎧
 *     facts: { "<op>:<a>x<b>": { box, seen, right, wrong, at, msLog, ms } },
 *     timed: { "<signature>": { correct, total, ms, at, plays, history } },  // ⏱️ bests + last 10 runs
 *     visits: { "<op>.<t>.<act>": { n, at } } }   // unscored 📖 Estudia / 🃏 Tarjetas visits (audit CW-9)
 * Settings (theme, sound, hints, …) live in the SHARED conjuga.v1 via
 * ../../js/storage.js; "Borrar" here clears ONLY calcula.v1.
 * No accounts, no server.
 */
import { starsFor, getSettings, setSetting } from "../../js/storage.js";
import { TABLES, STAR_ACTS, LISTEN_ACT, HISTORY_RUNS, factId, makeFact, parseFactId, updateFact, isFactDue, actMeta } from "./facts.js";

export { getSettings, setSetting, starsFor };

const KEY = "calcula.v1";
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const empty = () => ({ best: {}, facts: {}, timed: {}, visits: {} });

function load() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === "object") return { best: obj(d.best), facts: obj(d.facts), timed: obj(d.timed), visits: obj(d.visits) };
    }
  } catch {
    /* corrupted or unavailable storage — start fresh */
  }
  return empty();
}

let state = load();

function save() {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota — progress just won't persist */
  }
}

/** Re-read storage (tests, or another tab changed it). */
export function reload() {
  state = load();
}

// ------------------------------------------------------------ ⭐ / 🎧 rounds

/** Record a ⭐ or 🎧 round. Unscored/timed activities are refused (rule 3). */
export function recordResult(op, t, act, score, total, now = Date.now()) {
  const track = actMeta(act)?.track;
  if (track !== "stars" && track !== "badges") throw new Error(`${act} is not a scored activity`);
  const key = `${op}.${t}.${act}`;
  const prev = state.best[key] || { score: 0, total, stars: 0, plays: 0 };
  const stars = starsFor(score, total);
  state.best[key] = {
    score: Math.max(Number(prev.score) || 0, score),
    total,
    stars: Math.max(Number(prev.stars) || 0, stars),
    plays: (Number(prev.plays) || 0) + 1,
    at: now,
  };
  save();
  return { stars, best: state.best[key] };
}

/**
 * Record a visit to an UNSCORED activity (📖 Estudia, 🃏 Tarjetas) — no
 * stars, no badges, just "she has been here" for the study nudge, the
 * Estudia next-step and Inicio's "Sigue" card (audit CW-9). Scored and
 * timed activities are refused (they have their own records).
 */
export function recordVisit(op, t, act, now = Date.now()) {
  if (actMeta(act)?.track !== "none") throw new Error(`${act} is not an unscored activity`);
  if (!TABLES.includes(t)) throw new RangeError(`no table ${t}`);
  const key = `${op}.${t}.${act}`;
  const prev = state.visits[key];
  state.visits[key] = { n: (Number(prev?.n) || 0) + 1, at: now };
  save();
  return state.visits[key];
}

export function getVisit(op, t, act) {
  return state.visits[`${op}.${t}.${act}`] || null;
}

export function getBest(op, t, act) {
  return state.best[`${op}.${t}.${act}`] || null;
}

const starsOf = (op, t, act) => Number(getBest(op, t, act)?.stars) || 0;

/** ⭐ for one table (max 9 = Elige + Escribe + Palabras × 3). */
export function tableStars(op, t) {
  return STAR_ACTS.reduce((sum, act) => sum + starsOf(op, t, act), 0);
}

/** ⭐ across all tables (max 117). 🎧 never counts here. */
export function totalStars(op) {
  return TABLES.reduce((sum, t) => sum + tableStars(op, t), 0);
}

/** 🎧 badges for one table (0–3) — the parallel track. */
export function badges(op, t) {
  return starsOf(op, t, LISTEN_ACT);
}

// ------------------------------------------------------------ per-fact memory

/** The whole facts map (a copy — feed it to buildRepasa / tableMastery). */
export function getFacts() {
  return { ...state.facts };
}

export function getFact(op, a, b) {
  return state.facts[factId(op, a, b)] || null;
}

/** Apply one answer (Leitner + timing) to a fact; returns the new entry. */
export function recordFact(op, a, b, { correct, ms, cap } = {}, now = Date.now()) {
  makeFact(op, a, b); // validates the op
  const id = factId(op, a, b);
  state.facts[id] = updateFact(state.facts[id], { correct, ms, cap }, now);
  save();
  return state.facts[id];
}

/** Seen facts due for review at `now`, as fact objects. */
export function dueFacts(now = Date.now()) {
  const out = [];
  for (const [id, entry] of Object.entries(state.facts)) {
    const fact = parseFactId(id);
    if (fact && isFactDue(entry, now)) out.push(fact);
  }
  return out;
}

// ------------------------------------------------------------ ⏱️ personal bests

const better = (x, y) =>
  x.correct > y.correct || (x.correct === y.correct && (Number(x.ms) || Infinity) < (Number(y.ms) || Infinity));

/**
 * Record a Contrarreloj run for a signature (timedSignature()). Best =
 * more correct; tie → less time. Returns { best, isNewBest, isFirst } —
 * the first run of a signature is a new personal best by definition.
 * Every run (best or not) is appended to `history` — the last 10 runs
 * { correct, total, ms, at } (+ answered when given), oldest first — for
 * the meet-or-beat chart. Callers never record a run with 0 answered
 * (audit NH-2: no 🏆 / history for a run where nothing was tried).
 */
export function recordTimed(signature, { correct, total, ms, answered }, now = Date.now()) {
  const prev = state.timed[signature];
  const run = { correct: Number(correct) || 0, total: Number(total) || 0, ms: Number(ms) || 0 };
  if (Number.isFinite(answered)) run.answered = answered;
  const isFirst = !prev;
  const isNewBest = isFirst || better(run, prev);
  const plays = (Number(prev?.plays) || 0) + 1;
  const history = [...(Array.isArray(prev?.history) ? prev.history : []), { ...run, at: now }].slice(-HISTORY_RUNS);
  const { history: _old, ...prevBest } = prev || {};
  state.timed[signature] = isNewBest ? { ...run, at: now, plays, history } : { ...prevBest, plays, history };
  save();
  return { best: state.timed[signature], isNewBest, isFirst };
}

/** The last ≤10 runs of a signature, oldest first ([] when never played). */
export function timedHistory(signature) {
  const h = state.timed[signature]?.history;
  return Array.isArray(h) ? h.map((r) => ({ ...r })) : [];
}

export function getTimed(signature) {
  return state.timed[signature] || null;
}

/** All personal bests (Informe): { signature: entry }. */
export function allTimed() {
  return { ...state.timed };
}

/** Clears ONLY calcula.v1 — Conjuga/Cuentos progress and shared settings stay. */
export function resetProgress() {
  state = empty();
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch { /* nothing to clear */ }
}
