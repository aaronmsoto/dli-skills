/**
 * Calcula progress (docs/CALCULA.md §4.2, §7, §8): calcula.v1 schema,
 * shared starsFor, ⭐ totals (9/table, 117), 🎧 isolation, per-fact
 * Leitner memory, ⏱️ personal bests, robustness, and "Borrar" clearing
 * ONLY calcula.v1. localStorage is stubbed BEFORE the module loads.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
mem.set("conjuga.v1", JSON.stringify({ settings: { sound: false, hints: true }, best: { "1.present.choice": { score: 10, total: 10, stars: 3, plays: 1, at: 1 } } }));
mem.set("cuentos.v1", JSON.stringify({ best: { "x.1.preguntas": { score: 5, total: 5, stars: 3 } }, reads: {} }));
mem.set("calcula.v1", "{not json");

const store = await import("../calcula/js/storage.js");
const { timedSignature, DAY } = await import("../calcula/js/facts.js");
const saved = () => JSON.parse(mem.get("calcula.v1"));
const NOW = Date.UTC(2026, 11, 1);

test("corrupt storage starts fresh", () => {
  assert.equal(store.totalStars("mul"), 0);
  assert.deepEqual(store.getFacts(), {});
  mem.set("calcula.v1", JSON.stringify({ best: [], facts: "x", timed: null, visits: 7 }));
  store.reload();
  assert.equal(store.totalStars("mul"), 0);
  assert.deepEqual(store.getFacts(), {});
  assert.equal(store.getTimed("mul|3|60"), null);
});

test("recordResult writes calcula.v1 with shared starsFor; keeps best", () => {
  const r = store.recordResult("mul", 3, "elige", 11, 13, NOW); // 84.6% → 2
  assert.equal(r.stars, 2);
  const e = saved().best["mul.3.elige"];
  assert.deepEqual(e, { score: 11, total: 13, stars: 2, plays: 1, at: NOW });
  store.recordResult("mul", 3, "elige", 5, 13, NOW);
  assert.equal(store.getBest("mul", 3, "elige").stars, 2);
  assert.equal(store.getBest("mul", 3, "elige").plays, 2);
  store.recordResult("mul", 3, "elige", 13, 13, NOW);
  assert.equal(store.getBest("mul", 3, "elige").stars, 3);
});

test("unscored / timed activities can't record stars (rule 3)", () => {
  for (const act of ["estudia", "tarjetas", "reloj", "nope"]) {
    assert.throws(() => store.recordResult("mul", 3, act, 13, 13));
  }
});

test("tableStars / totalStars count Elige+Escribe+Palabras only; 🎧 separate", () => {
  store.recordResult("mul", 3, "escribe", 13, 13);
  store.recordResult("mul", 3, "palabras", 8, 13); // 61.5% → 1
  store.recordResult("mul", 7, "palabras", 13, 13);
  store.recordResult("mul", 3, "escucha", 13, 13);
  assert.equal(store.tableStars("mul", 3), 3 + 3 + 1);
  assert.equal(store.totalStars("mul"), 7 + 3);
  assert.equal(store.badges("mul", 3), 3);
  assert.equal(store.badges("mul", 4), 0);
});

test("recordFact applies Leitner + timing and persists", () => {
  const e1 = store.recordFact("mul", 7, 8, { correct: false, ms: 5000 }, NOW);
  assert.equal(e1.box, 1);
  assert.equal(saved().facts["mul:7x8"].wrong, 1);
  const e2 = store.recordFact("mul", 7, 8, { correct: true, ms: 2500 }, NOW + DAY);
  assert.deepEqual({ box: e2.box, seen: e2.seen, right: e2.right, ms: e2.ms }, { box: 2, seen: 2, right: 1, ms: 2500 });
  assert.deepEqual(store.getFact("mul", 7, 8), e2);
  store.recordFact("mul", 3, 4, { correct: true, ms: 1500 }, NOW); // box 2
  assert.throws(() => store.recordFact("div", 12, 3, { correct: true }));
  const facts = store.getFacts();
  facts["mul:7x8"] = null; // a copy — the store is untouched
  assert.ok(store.getFact("mul", 7, 8));
});

test("dueFacts by Leitner interval", () => {
  // both facts sit in box 2 (due 1 day after their last answer):
  // 3×4 answered at NOW, 7×8 at NOW + 1 day
  const ids = (t) => store.dueFacts(t).map((f) => `${f.a}x${f.b}`).sort();
  assert.deepEqual(ids(NOW + DAY - 1), []);
  assert.deepEqual(ids(NOW + DAY), ["3x4"]);
  assert.deepEqual(ids(NOW + 2 * DAY), ["3x4", "7x8"]);
  store.recordFact("mul", 6, 7, { correct: false, ms: 4000 }, NOW + 2 * DAY); // miss → box 1, due the same day
  assert.deepEqual(ids(NOW + 2 * DAY), ["3x4", "6x7", "7x8"]);
});

test("recordTimed: more correct wins; tie → less time; first run is a best", () => {
  const sig = timedSignature("mul", [3, 4], 60);
  let r = store.recordTimed(sig, { correct: 20, total: 26, ms: 60000 }, NOW);
  assert.deepEqual([r.isNewBest, r.isFirst], [true, true]);
  r = store.recordTimed(sig, { correct: 18, total: 26, ms: 40000 }, NOW + 1);
  assert.deepEqual([r.isNewBest, r.isFirst], [false, false]);
  assert.equal(r.best.correct, 20);
  assert.equal(r.best.plays, 2);
  r = store.recordTimed(sig, { correct: 20, total: 26, ms: 55000 }, NOW + 2);
  assert.equal(r.isNewBest, true, "tie on correct, faster");
  const { history, ...bestOnly } = store.getTimed(sig);
  assert.deepEqual(bestOnly, { correct: 20, total: 26, ms: 55000, at: NOW + 2, plays: 3 });
  assert.equal(history.length, 3);
  r = store.recordTimed(sig, { correct: 20, total: 26, ms: 58000 }, NOW + 3);
  assert.equal(r.isNewBest, false, "tie on correct, slower");
  assert.equal(store.getTimed("mul|3|calma"), null);
  assert.deepEqual(Object.keys(store.allTimed()), [sig]);
  assert.equal(saved().timed[sig].correct, 20);
});

test("recordTimed keeps the last 10 runs per signature (oldest first), best or not", () => {
  const sig = timedSignature("mul", [7], 60);
  assert.deepEqual(store.timedHistory(sig), []);
  for (let i = 0; i < 12; i++) store.recordTimed(sig, { correct: i % 5, total: 13, ms: 60000 - i }, NOW + i);
  const h = store.timedHistory(sig);
  assert.equal(h.length, 10);
  assert.deepEqual(h[0], { correct: 2, total: 13, ms: 59998, at: NOW + 2 });
  assert.deepEqual(h[9], { correct: 1, total: 13, ms: 59989, at: NOW + 11 });
  assert.equal(store.getTimed(sig).correct, 4, "best is still the best run");
  assert.equal(store.getTimed(sig).plays, 12);
  assert.equal(saved().timed[sig].history.length, 10);
  // the copy is defensive
  h[0].correct = 99;
  assert.equal(store.timedHistory(sig)[0].correct, 2);
});

test("recordFact passes the Lo calculo cap through", () => {
  for (let i = 0; i < 5; i++) store.recordFact("mul", 9, 9, { correct: true, cap: 3 }, NOW + i * 7 * DAY);
  assert.equal(store.getFact("mul", 9, 9).box, 3);
  store.recordFact("mul", 9, 9, { correct: true }, NOW + 5 * 7 * DAY);
  assert.equal(store.getFact("mul", 9, 9).box, 4);
});

test("NH-1: three right rounds on the same day leave a new fact at box 2", () => {
  for (let i = 0; i < 3; i++) store.recordFact("mul", 8, 7, { correct: true, ms: 1500 }, NOW + i * 60_000);
  const e = store.getFact("mul", 8, 7);
  assert.equal(e.box, 2);
  assert.equal(e.right, 3);
  store.recordFact("mul", 8, 7, { correct: true, ms: 1500 }, NOW + 120_000 + DAY);
  assert.equal(store.getFact("mul", 8, 7).box, 3, "promotes once it is due (next day)");
});

test("recordVisit: unscored Estudia/Tarjetas visits only; never stars", () => {
  assert.equal(store.getVisit("mul", 4, "estudia"), null);
  const v = store.recordVisit("mul", 4, "estudia", NOW);
  assert.deepEqual(v, { n: 1, at: NOW });
  store.recordVisit("mul", 4, "estudia", NOW + 5);
  assert.deepEqual(saved().visits["mul.4.estudia"], { n: 2, at: NOW + 5 });
  store.recordVisit("mul", 4, "tarjetas", NOW);
  assert.equal(store.getVisit("mul", 4, "tarjetas").n, 1);
  for (const act of ["elige", "escribe", "palabras", "escucha", "reloj", "nope"]) {
    assert.throws(() => store.recordVisit("mul", 4, act, NOW), act);
  }
  assert.throws(() => store.recordVisit("mul", 13, "estudia", NOW));
  assert.throws(() => store.recordResult("mul", 4, "estudia", 13, 13), "recordResult still refuses estudia");
  assert.equal(store.tableStars("mul", 4), 0, "a visit is never a star");
});

test("recordTimed keeps `answered` in the run when given", () => {
  const sig = timedSignature("mul", [11], 60);
  const r = store.recordTimed(sig, { correct: 5, total: 13, ms: 60000, answered: 6 }, NOW);
  assert.equal(r.best.answered, 6);
  assert.deepEqual(store.timedHistory(sig), [{ correct: 5, total: 13, ms: 60000, answered: 6, at: NOW }]);
});

test("settings come from the shared conjuga.v1", () => {
  assert.equal(store.getSettings().sound, false);
  assert.equal(store.starsFor(13, 13), 3);
});

test("reload re-reads storage", () => {
  mem.set("calcula.v1", JSON.stringify({ best: { "mul.5.elige": { score: 13, total: 13, stars: 3 } } }));
  store.reload();
  assert.equal(store.tableStars("mul", 5), 3);
  assert.equal(store.tableStars("mul", 3), 0);
});

test("resetProgress clears ONLY calcula.v1", () => {
  store.recordResult("mul", 2, "elige", 13, 13);
  store.resetProgress();
  assert.equal(mem.has("calcula.v1"), false);
  assert.equal(store.totalStars("mul"), 0);
  assert.deepEqual(store.getFacts(), {});
  assert.ok(mem.has("conjuga.v1"));
  assert.ok(mem.has("cuentos.v1"));
  assert.equal(JSON.parse(mem.get("conjuga.v1")).best["1.present.choice"].stars, 3);
});
