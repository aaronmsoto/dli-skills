/**
 * Calcula fact engine (docs/CALCULA.md §4–§8, §12): registry, tables,
 * distractors over ALL 169 facts, round builders, Leitner, mastery,
 * repasa ordering, timed sampler + signatures, and strategy truth checks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as F from "../calcula/js/facts.js";
import { palabra, pregunta } from "../calcula/js/numeros.js";
import { STRATEGIES, commutativeHint, factHint } from "../calcula/js/strategies.js";

const { DAY } = F;
const SEEDS = [1, 2, 3, 42, 2026];
const ALL = F.TABLES.flatMap((t) => F.tableFacts("mul", t));
const NOW = Date.UTC(2026, 11, 1);

// ------------------------------------------------------------ registry & tables

test("registry: mul active, div is only a design stub", () => {
  assert.deepEqual(Object.keys(F.OPS), ["mul"]);
  assert.equal(F.OPS.mul.symbol, "×");
  assert.equal(F.OPS.mul.word, "por");
  assert.deepEqual(F.TABLES, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.throws(() => F.tableFacts("div", 3));
  assert.throws(() => F.tableFacts("mul", 13), RangeError);
});

test("tableFacts: 13 facts t×0 … t×12 in order", () => {
  const f = F.tableFacts("mul", 3);
  assert.equal(f.length, 13);
  assert.deepEqual(f[0], { op: "mul", a: 3, b: 0, answer: 0 });
  assert.deepEqual(f[4], { op: "mul", a: 3, b: 4, answer: 12 });
  assert.deepEqual(f[12], { op: "mul", a: 3, b: 12, answer: 36 });
  assert.deepEqual(f.map((x) => x.b), F.FACTORS);
  assert.equal(ALL.length, 169);
});

test("factId / parseFactId round-trip", () => {
  assert.equal(F.factId("mul", 3, 4), "mul:3x4");
  assert.equal(F.factId({ op: "mul", a: 12, b: 0 }), "mul:12x0");
  for (const f of ALL) assert.deepEqual(F.parseFactId(F.factId(f)), f);
  assert.equal(F.parseFactId("div:12x3"), null);
  assert.equal(F.parseFactId("garbage"), null);
});

test("mulberry32 is deterministic; shuffle is a permutation and pure", () => {
  const r1 = F.mulberry32(7), r2 = F.mulberry32(7);
  for (let i = 0; i < 5; i++) assert.equal(r1(), r2());
  const src = [1, 2, 3, 4, 5, 6];
  const out = F.shuffle(src, F.mulberry32(3));
  assert.deepEqual([...out].sort(), src);
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6]);
});

// ------------------------------------------------------------ distractors

test("distractors over all 169 facts: 3, unique, non-negative integers, never the answer", () => {
  for (const f of ALL) {
    const d = F.distractors(f);
    assert.equal(d.length, 3, F.factId(f));
    assert.equal(new Set(d).size, 3, F.factId(f));
    for (const v of d) {
      assert.ok(Number.isInteger(v) && v >= 0, `${F.factId(f)} → ${v}`);
      assert.notEqual(v, f.answer, F.factId(f));
    }
  }
});

test("distractor priority: neighbouring row, then neighbouring table, then t+b", () => {
  // 3×4 = 12: 3×5=15, 3×3=9, 4×4=16 (then 2×4=8, 3+4=7)
  assert.deepEqual(F.distractors({ op: "mul", a: 3, b: 4, answer: 12 }, 5), [15, 9, 16, 8, 7]);
  // 7×8 = 56: 63, 49, 64
  assert.deepEqual(F.distractors({ op: "mul", a: 7, b: 8, answer: 56 }), [63, 49, 64]);
  // 3×0 = 0: 3×1=3, (4×0=0 is the answer, 2×0 too), 3+0=3 dup → nearby products 1, 2
  assert.deepEqual(F.distractors({ op: "mul", a: 3, b: 0, answer: 0 }), [3, 1, 2]);
  // 0×0 = 0: only 0×1=0, 1×0=0 … all equal the answer → nearby 1, 2, 3
  assert.deepEqual(F.distractors({ op: "mul", a: 0, b: 0, answer: 0 }), [1, 2, 3]);
  // 1×5 = 5: 6, 4, 10
  assert.deepEqual(F.distractors({ op: "mul", a: 1, b: 5, answer: 5 }), [6, 4, 10]);
  // when the first candidates exist they always lead the list
  for (const f of ALL) {
    const d = F.distractors(f, 5);
    const first = [f.a * (f.b + 1), f.b >= 1 ? f.a * (f.b - 1) : -1].filter((v) => v >= 0 && v !== f.answer);
    assert.deepEqual(d.slice(0, new Set(first).size), [...new Set(first)], F.factId(f));
  }
});

// ------------------------------------------------------------ round builders

function checkMcRound(items, t, kind) {
  assert.equal(items.length, 13);
  assert.deepEqual(items.map((i) => i.fact.b).sort((x, y) => x - y), F.FACTORS, "each fact once");
  for (const it of items) {
    assert.equal(it.fact.a, t);
    assert.equal(it.id, F.factId(it.fact));
    assert.equal(it.prompt, `${t} × ${it.fact.b}`);
    assert.equal(it.options.length, 4);
    assert.equal(new Set(it.options).size, 4);
    assert.equal(it.values[it.answer], it.fact.answer, "answer index tracks the shuffle");
    if (kind === "palabras") {
      assert.deepEqual(it.options, it.values.map(palabra));
      assert.equal(it.answerText, palabra(it.fact.answer));
    } else {
      assert.equal(it.options[it.answer], it.fact.answer);
    }
    if (kind === "escucha") assert.equal(it.speak, pregunta(it.fact));
  }
}

test("buildElige / buildPalabras / buildEscucha for every table and several seeds", () => {
  for (const seed of SEEDS) {
    for (const t of F.TABLES) {
      checkMcRound(F.buildElige("mul", t, F.mulberry32(seed)), t, "elige");
      checkMcRound(F.buildPalabras("mul", t, F.mulberry32(seed)), t, "palabras");
      checkMcRound(F.buildEscucha("mul", t, F.mulberry32(seed)), t, "escucha");
    }
  }
});

test("answer position varies across a round (options really shuffled)", () => {
  const pos = new Set(F.buildElige("mul", 7, F.mulberry32(1)).map((i) => i.answer));
  assert.ok(pos.size >= 2);
});

test("buildEscribe: 13 shuffled facts with the numeric answer", () => {
  const items = F.buildEscribe("mul", 9, F.mulberry32(5));
  assert.equal(items.length, 13);
  assert.deepEqual(items.map((i) => i.fact.b).sort((x, y) => x - y), F.FACTORS);
  for (const it of items) assert.equal(it.answer, 9 * it.fact.b);
  const order = items.map((i) => i.fact.b).join();
  assert.notEqual(order, F.FACTORS.join(), "shuffled");
  assert.deepEqual(F.buildEscribe("mul", 9, F.mulberry32(5)), items, "seed-reproducible");
});

test("makeItem rejects unknown kinds", () => {
  assert.throws(() => F.makeItem(ALL[0], "nope"));
});

// ------------------------------------------------------------ Leitner

test("nextBox transitions", () => {
  assert.equal(F.nextBox(0, true), 2, "unseen + right → 2");
  assert.equal(F.nextBox(0, false), 1, "unseen + miss → 1");
  assert.equal(F.nextBox(1, true), 2);
  assert.equal(F.nextBox(2, true), 3);
  assert.equal(F.nextBox(3, true), 4);
  assert.equal(F.nextBox(4, true), 4, "capped at 4");
  for (const b of [1, 2, 3, 4]) assert.equal(F.nextBox(b, false), 1, "miss → 1, never 0");
  assert.equal(F.nextBox(undefined, true), 2);
  assert.deepEqual(F.DUE_DAYS, [0, 0, 1, 3, 7], "a miss (box 1) is due again the same day");
});

test("isFactDue by box", () => {
  assert.equal(F.isFactDue(null, NOW), false);
  assert.equal(F.isFactDue({ box: 0, at: NOW }, NOW + 100 * DAY), false, "unseen never due");
  assert.equal(F.isFactDue({ box: 2, seen: 1 }, NOW), false, "no `at` → never due");
  // DUE_DAYS is indexed by box: box 1 → same day, 2 → 1 day, 3 → 3, 4 → 7
  for (const box of [1, 2, 3, 4]) {
    const wait = F.DUE_DAYS[box] * DAY;
    assert.equal(F.isFactDue({ box, at: NOW }, NOW + wait - 1), false, `box ${box} early`);
    assert.equal(F.isFactDue({ box, at: NOW }, NOW + wait), true, `box ${box} on time`);
  }
  assert.equal(F.isFactDue({ box: 3, at: NOW }, NOW + 2 * DAY), false);
  assert.equal(F.isFactDue({ box: 4, at: NOW }, NOW + 7 * DAY), true);
});

test("median", () => {
  assert.equal(F.median([]), null);
  assert.equal(F.median([5]), 5);
  assert.equal(F.median([3, 1, 2]), 2);
  assert.equal(F.median([4, 1, 3, 2]), 3); // (2+3)/2 = 2.5 → 3
});

test("updateFact returns a new entry with counts, box, at, rolling median of last 5", () => {
  const e0 = null;
  const e1 = F.updateFact(e0, { correct: true, ms: 4000 }, NOW);
  assert.deepEqual(e1, { box: 2, seen: 1, right: 1, wrong: 0, at: NOW, msLog: [4000], ms: 4000 });
  const e2 = F.updateFact(e1, { correct: false, ms: 900 }, NOW + 1);
  assert.equal(e2.box, 1);
  assert.equal(e2.wrong, 1);
  assert.deepEqual(e2.msLog, [4000], "misses don't enter the timing log");
  assert.notEqual(e2, e1);
  assert.equal(e1.box, 2, "input not mutated");
  let e = e2;
  // one right answer per review interval (each is due when answered)
  let t = NOW + 2;
  for (const ms of [1000, 2000, 3000, 5000, 6000]) {
    t += F.DUE_DAYS[e.box] * DAY;
    e = F.updateFact(e, { correct: true, ms }, t);
  }
  assert.deepEqual(e.msLog, [1000, 2000, 3000, 5000, 6000], "keeps the last 5");
  assert.equal(e.ms, 3000);
  assert.equal(e.box, 4);
  assert.equal(e.seen, 7);
  assert.equal(e.right, 6);
  const noMs = F.updateFact(null, { correct: true }, NOW);
  assert.equal(noMs.ms, null);
});

test("mastery thresholds", () => {
  assert.equal(F.mastery(null), "new");
  assert.equal(F.mastery({ seen: 0, box: 0 }), "new");
  assert.equal(F.mastery({ seen: 1, box: 1, ms: 1000 }), "learning");
  assert.equal(F.mastery({ seen: 2, box: 2 }), "growing");
  assert.equal(F.mastery({ seen: 3, box: 3, ms: 1000 }), "growing");
  assert.equal(F.mastery({ seen: 4, box: 4, ms: 3000 }), "fluent");
  assert.equal(F.mastery({ seen: 4, box: 4, ms: 3001 }), "growing", "box 4 but slow");
  assert.equal(F.mastery({ seen: 4, box: 4, ms: null }), "growing", "box 4, no timing");
});

test("tableMastery counts sum to 13", () => {
  const s = {
    "mul:3x0": { seen: 1, box: 1 },
    "mul:3x1": { seen: 1, box: 2 },
    "mul:3x2": { seen: 5, box: 4, ms: 1200 },
    "mul:4x2": { seen: 5, box: 4, ms: 1200 },
  };
  assert.deepEqual(F.tableMastery(s, "mul", 3), { new: 10, learning: 1, growing: 1, fluent: 1 });
  assert.deepEqual(F.tableMastery({}, "mul", 0), { new: 13, learning: 0, growing: 0, fluent: 0 });
});

// ------------------------------------------------------------ repasa

test("repasa: due first (lowest box, most overdue), then weakest; unseen never", () => {
  const s = {
    "mul:3x4": { seen: 3, right: 3, box: 4, at: NOW, ms: 1000 },            // not due, strong
    "mul:7x8": { seen: 4, right: 1, box: 2, at: NOW, ms: 5000 },            // not due, weak
    "mul:6x7": { seen: 2, right: 1, box: 1, at: NOW - DAY },                // due (box 1)
    "mul:9x9": { seen: 2, right: 2, box: 2, at: NOW - 3 * DAY },            // due (box 2, overdue 1d)
    "mul:2x2": { seen: 2, right: 2, box: 2, at: NOW - 5 * DAY },            // due (box 2, overdue 3d)
    "mul:5x5": { seen: 0, box: 0 },                                         // unseen
  };
  const order = F.repasaPriority(s, NOW).map((r) => r.id);
  assert.deepEqual(order, ["mul:6x7", "mul:2x2", "mul:9x9", "mul:7x8", "mul:3x4"]);
  const r = F.buildRepasa(s, NOW, 3, F.mulberry32(1));
  assert.deepEqual(r.map(F.factId).sort(), ["mul:2x2", "mul:6x7", "mul:9x9"]);
  assert.equal(F.buildRepasa({}, NOW).length, 0);
  // nothing due but something seen → never empty
  const one = F.buildRepasa({ "mul:3x4": { seen: 1, right: 1, box: 4, at: NOW } }, NOW);
  assert.deepEqual(one, [{ op: "mul", a: 3, b: 4, answer: 12 }]);
  assert.equal(F.buildRepasa(Object.fromEntries(ALL.map((f) => [F.factId(f), { seen: 1, box: 1, at: NOW }])), NOW).length, 13, "default limit 13");
});

// ------------------------------------------------------------ timed

test("buildTimed: every fact of every chosen table once, shuffled; duplicates ignored", () => {
  const one = F.buildTimed("mul", [3], F.mulberry32(1));
  assert.equal(one.length, 13);
  const two = F.buildTimed("mul", [4, 3], F.mulberry32(1));
  assert.equal(two.length, 26);
  const ids = two.map(F.factId);
  assert.equal(new Set(ids).size, 26);
  for (const t of [3, 4]) for (const f of F.tableFacts("mul", t)) assert.ok(ids.includes(F.factId(f)));
  assert.equal(F.buildTimed("mul", [3, 3, "3"], F.mulberry32(1)).length, 13, "dedupe");
  assert.equal(F.buildTimed("mul", F.TABLES).length, 169);
  assert.notDeepEqual(F.buildTimed("mul", [3], F.mulberry32(2)), F.tableFacts("mul", 3));
  assert.throws(() => F.buildTimed("mul", []), RangeError);
  assert.throws(() => F.buildTimed("mul", [13]), RangeError);
});

test("timedSignature format", () => {
  assert.equal(F.timedSignature("mul", [4, 3], 60), "mul|3,4|60");
  assert.equal(F.timedSignature("mul", [3], null), "mul|3|calma");
  assert.equal(F.timedSignature("mul", [12, 3, 3, 10], 30), "mul|3,10,12|30", "numeric sort, dedupe");
  assert.throws(() => F.timedSignature("mul", [3], 0), RangeError);
  assert.throws(() => F.timedSignature("mul", [3], 1.5), RangeError);
  assert.deepEqual(F.parseSignature("mul|3,10|calma"), { op: "mul", tables: [3, 10], seconds: null });
  assert.deepEqual(F.parseSignature("mul|3|60"), { op: "mul", tables: [3], seconds: 60 });
  assert.equal(F.parseSignature("bad"), null);
  assert.deepEqual(F.TIME_LIMITS, [60, 120, 180, 300, null], "WWC 1–5 min + Modo calma");
});

test("defaultSeconds: 1 min per chosen table, capped at 5 min; every default is offered", () => {
  assert.equal(F.defaultSeconds([3]), 60);
  assert.equal(F.defaultSeconds([3, 4]), 120);
  assert.equal(F.defaultSeconds([4, 3, 3]), 120, "duplicates ignored");
  assert.equal(F.defaultSeconds([1, 2, 3]), 180);
  assert.equal(F.defaultSeconds([1, 2, 3, 4]), 300, "4 min isn't offered → round up to 5");
  assert.equal(F.defaultSeconds([1, 2, 3, 4, 5]), 300);
  assert.equal(F.defaultSeconds(F.TABLES), 300, "capped at 5 min");
  for (let n = 1; n <= 13; n++) assert.ok(F.TIME_LIMITS.includes(F.defaultSeconds(F.TABLES.slice(0, n))), `n=${n}`);
});

test("RUTA sugerida is a permutation of the 13 tables in the spec order", () => {
  assert.deepEqual(F.RUTA, [0, 1, 10, 5, 2, 9, 3, 4, 6, 7, 8, 11, 12]);
  assert.deepEqual([...F.RUTA].sort((x, y) => x - y), [...F.TABLES]);
});

test("updateFact cap: Tarjetas 'Lo calculo' is right but never above box 3", () => {
  let t = 1_000_000;
  let e = F.updateFact(null, { correct: true, cap: F.CALCULO_CAP }, t);
  assert.equal(e.box, 2, "first right → 2 (under the cap)");
  assert.equal(e.right, 1);
  t += 7 * DAY;
  e = F.updateFact(e, { correct: true, cap: 3 }, t);
  assert.equal(e.box, 3);
  t += 7 * DAY;
  e = F.updateFact(e, { correct: true, cap: 3 }, t);
  assert.equal(e.box, 3, "stays at 3");
  t += 7 * DAY;
  e = F.updateFact(e, { correct: true }, t);
  assert.equal(e.box, 4, "¡Lo sé! (no cap) reaches 4");
  e = F.updateFact(e, { correct: true, cap: 3 }, t);
  assert.equal(e.box, 3, "Lo calculo on a box-4 fact → 3 (even when not due)");
  e = F.updateFact(e, { correct: false, cap: 3 }, t);
  assert.equal(e.box, 1, "a miss is still box 1");
  assert.equal(F.updateFact(null, { correct: true, cap: 0 }, NOW).box, 2, "invalid cap ignored");
});

// ------------------------------------------------------------ activities

test("ACTIVITIES metadata and star constants", () => {
  assert.deepEqual(F.ACTIVITIES.map((a) => a.key), ["estudia", "tarjetas", "elige", "escribe", "palabras", "escucha", "reloj"]);
  const track = Object.fromEntries(F.ACTIVITIES.map((a) => [a.key, a.track]));
  assert.deepEqual(track, { estudia: "none", tarjetas: "none", elige: "stars", escribe: "stars", palabras: "stars", escucha: "badges", reloj: "timed" });
  assert.deepEqual(F.STAR_ACTS, F.ACTIVITIES.filter((a) => a.track === "stars").map((a) => a.key));
  assert.equal(F.STARS_PER_TABLE, F.STAR_ACTS.length * 3);
  assert.equal(F.TOTAL_STARS, F.STARS_PER_TABLE * F.TABLES.length);
  assert.equal(F.TOTAL_STARS, 117);
  for (const a of F.ACTIVITIES) assert.ok(a.icon && a.es && a.en);
});

// ------------------------------------------------------------ strategies

test("STRATEGIES: one per table, short es/en, derive(b) === t × b for every b", () => {
  assert.equal(STRATEGIES.length, 13);
  STRATEGIES.forEach((s, t) => {
    assert.ok(s.es.length <= 90 && s.en.length <= 90, `table ${t} copy too long`);
    assert.ok(s.tip.length > 0);
    for (const b of F.FACTORS) assert.equal(s.derive(b), t * b, `strategy ${t} fails for b=${b}`);
  });
});

test("strategy claims hold independently of derive()", () => {
  for (const b of F.FACTORS) {
    assert.equal(0 * b, 0);
    assert.equal(1 * b, b);
    assert.equal(2 * b, b + b);
    assert.equal(3 * b, 2 * b + b);
    assert.equal(4 * b, 2 * (2 * b));
    assert.equal(5 * b, (10 * b) / 2);
    assert.ok(["0", "5"].includes(String(5 * b).slice(-1)), "×5 ends in 0 or 5");
    assert.equal(6 * b, 5 * b + b);
    assert.equal(7 * b, 5 * b + 2 * b);
    assert.equal(8 * b, 2 * (2 * (2 * b)));
    assert.equal(9 * b, 10 * b - b);
    assert.equal(String(10 * b), b === 0 ? "0" : `${b}0`);
    assert.equal(11 * b, 10 * b + b);
    assert.equal(12 * b, 10 * b + 2 * b);
  }
  for (let b = 1; b <= 9; b++) assert.equal(String(11 * b), `${b}${b}`, "×11 digit repeats up to 9");
  for (let b = 1; b <= 10; b++) {
    const digits = String(9 * b).split("").map(Number);
    assert.equal(digits.reduce((x, y) => x + y, 0), 9, `9 × ${b} digits sum to 9`);
  }
});

test("every equation written in strategy copy is arithmetically true", () => {
  const ops = { "×": (x, y) => x * y, "+": (x, y) => x + y, "−": (x, y) => x - y };
  let checked = 0;
  for (const s of STRATEGIES) {
    for (const text of [s.es, s.en, s.tip]) {
      // chains like "2 × 7 = 7 + 7 = 14": every side must evaluate equal
      for (const m of text.matchAll(/\d+(?: [×+−] \d+)?(?: = \d+(?: [×+−] \d+)?)+/g)) {
        const vals = m[0].split(" = ").map((side) => {
          const [x, op, y] = side.split(" ");
          return op ? ops[op](Number(x), Number(y)) : Number(x);
        });
        for (const v of vals) assert.equal(v, vals[0], m[0]);
        checked++;
      }
    }
  }
  assert.ok(checked >= 20, `checked ${checked} equations`);
});

test("commutativeHint only when a ≠ b and the swapped table is smaller", () => {
  assert.deepEqual(commutativeHint(4, 3), {
    es: "Ya sabes 3 × 4 = 12: ¡es lo mismo que 4 × 3!",
    en: "You already know 3 × 4 = 12: 4 × 3 is the same!",
  });
  assert.equal(commutativeHint(3, 4), null, "swapped table is bigger");
  assert.equal(commutativeHint(5, 5), null);
  assert.deepEqual(commutativeHint(7, 0), { es: "Es lo mismo que 0 × 7.", en: "Same as 0 × 7." });
  for (const f of ALL) {
    const h = commutativeHint(f.a, f.b);
    assert.equal(h !== null, f.b < f.a, F.factId(f));
  }
});

// ------------------------------------------------------------ Leitner: classic promotion (NH-1)

test("NH-1: a right answer promotes only a new or DUE fact; same-day repeats keep the box", () => {
  let e = F.updateFact(null, { correct: true, ms: 2000 }, NOW);
  assert.equal(e.box, 2, "new → 2");
  // two more right rounds the SAME day (Elige → Escribe → Palabras)
  e = F.updateFact(e, { correct: true, ms: 1500 }, NOW + 60_000);
  e = F.updateFact(e, { correct: true, ms: 1200 }, NOW + 120_000);
  assert.equal(e.box, 2, "three right rounds in one day leave the fact at box 2");
  assert.equal(e.right, 3, "counts still update");
  assert.deepEqual(e.msLog, [2000, 1500, 1200], "timing log still updates");
  assert.equal(e.at, NOW + 120_000);
  assert.equal(F.mastery(e), "growing", "never 🌳 on the first day");
  // tomorrow it is due → promotes once
  e = F.updateFact(e, { correct: true, ms: 1000 }, NOW + 120_000 + DAY);
  assert.equal(e.box, 3);
  e = F.updateFact(e, { correct: true, ms: 1000 }, NOW + 120_000 + DAY + 5);
  assert.equal(e.box, 3, "not due again until 3 days later");
  // a miss still drops at once, even when not due
  e = F.updateFact(e, { correct: false }, NOW + 120_000 + DAY + 10);
  assert.equal(e.box, 1);
  // box 1 is due the same day → a right answer climbs back to 2 at once
  e = F.updateFact(e, { correct: true }, NOW + 120_000 + DAY + 20);
  assert.equal(e.box, 2);
});

// ------------------------------------------------------------ strategy copy (CW-1)

// For every table: the phrases (es / en) that name what derive(b) does.
const STRATEGY_PHRASES = {
  0: { es: ["por cero es cero"], en: ["times zero is zero"] },
  1: { es: ["no cambia"], en: ["stays the same"] },
  2: { es: ["el doble", "suma el número a sí mismo"], en: ["double", "add the number to itself"] },
  3: { es: ["el doble", "suma el número otra vez"], en: ["double", "add the number once more"] },
  4: { es: ["el doble del doble"], en: ["double, then double again"] },
  5: { es: ["la mitad", "por diez"], en: ["half", "times ten"] },
  6: { es: ["por cinco", "suma el número otra vez"], en: ["times five", "add the number once more"] },
  7: { es: ["por cinco", "suma otra vez el doble del número"], en: ["times five", "add double the number"] },
  8: { es: ["el doble del doble del doble"], en: ["double", "double again", "double once more"] },
  9: { es: ["por diez", "resta el número"], en: ["times ten", "take away the number"] },
  10: { es: ["un cero al final"], en: ["a zero at the end"] },
  11: { es: ["se repite"], en: ["repeats"] },
  12: { es: ["por diez", "suma otra vez el doble del número"], en: ["times ten", "add double the number"] },
};

test("CW-1: every strategy line names the operations its derive(b) performs", () => {
  STRATEGIES.forEach((s, t) => {
    for (const lang of ["es", "en"]) {
      for (const phrase of STRATEGY_PHRASES[t][lang]) {
        assert.ok(s[lang].toLowerCase().includes(phrase), `table ${t} ${lang}: "${s[lang]}" should say "${phrase}"`);
      }
    }
  });
});

test("CW-1: no strategy line can be read as '+1'", () => {
  for (const s of STRATEGIES) {
    for (const text of [s.es, s.tip]) {
      assert.ok(!/y uno más|más uno|\+ ?1\b/i.test(text), `ambiguous "+1" wording: ${text}`);
    }
    assert.ok(!/plus one|one more group|\+ ?1\b/i.test(s.en), `ambiguous "+1" wording: ${s.en}`);
  }
});

// ------------------------------------------------------------ factHint (CW-5 / CW-6)

test("factHint: worked steps are arithmetically true and end at the answer, for all 169 facts", () => {
  const ops = { "×": (x, y) => x * y, "+": (x, y) => x + y, "−": (x, y) => x - y, "÷": (x, y) => x / y };
  for (const f of ALL) {
    const h = factHint(f);
    assert.ok(h.es.startsWith(`${f.a} × ${f.b}`), `${F.factId(f)} leads with the fact: ${h.es}`);
    assert.ok(h.en.length > 0 && h.en.length <= 60, `${F.factId(f)} short English`);
    if (h.rule) {
      assert.equal(h.steps.length, 0);
      assert.ok(h.es.includes(`${f.a} × ${f.b} = ${f.answer}`), `${F.factId(f)} rule states the product: ${h.es}`);
    } else {
      assert.ok(h.steps.length >= 1);
      for (const s of h.steps) assert.equal(ops[s.op](s.x, s.y), s.r, `${F.factId(f)} step ${s.x} ${s.op} ${s.y}`);
      assert.equal(h.steps.at(-1).r, f.answer, `${F.factId(f)} final step is the answer`);
      assert.ok(h.es.endsWith(`= ${f.answer}`), `${F.factId(f)}: ${h.es}`);
    }
    // every "x op y = r" written in the text is true
    for (const m of h.es.matchAll(/(\d+) ([×+−÷]) (\d+) = (\d+)/g)) {
      assert.equal(ops[m[2]](Number(m[1]), Number(m[3])), Number(m[4]), `${F.factId(f)}: ${m[0]}`);
    }
  }
});

test("factHint: rules first (×0, ×1, ×10, ×11 up to 9), either way round; else table a's strategy", () => {
  assert.equal(factHint({ a: 4, b: 0, answer: 0 }).rule, "zero", "4 × 0 → the zero rule, never 'doble del doble'");
  assert.ok(factHint({ a: 4, b: 0, answer: 0 }).es.includes("cualquier número por cero es cero"));
  assert.ok(!factHint({ a: 4, b: 0, answer: 0 }).es.includes("doble"));
  assert.equal(factHint({ a: 0, b: 9, answer: 0 }).rule, "zero");
  assert.equal(factHint({ a: 7, b: 1, answer: 7 }).rule, "one");
  assert.equal(factHint({ a: 10, b: 6, answer: 60 }).rule, "ten");
  assert.equal(factHint({ a: 6, b: 10, answer: 60 }).rule, "ten");
  assert.equal(factHint({ a: 11, b: 3, answer: 33 }).rule, "eleven");
  assert.equal(factHint({ a: 11, b: 12, answer: 132 }).rule, null, "11 × 12 is worked, not the digit rule");
  assert.equal(factHint({ a: 3, b: 8, answer: 24 }).es, "3 × 8: el doble de 8 y suma 8 otra vez: 8 + 8 = 16, 16 + 8 = 24");
  assert.equal(factHint({ a: 3, b: 8, answer: 24 }).en, "double 8, then add 8 once more");
  assert.equal(factHint({ a: 7, b: 8, answer: 56 }).es, "7 × 8: 5 × 8 y suma otra vez 2 × 8: 5 × 8 = 40, 2 × 8 = 16, 40 + 16 = 56");
  assert.equal(factHint({ a: 9, b: 7, answer: 63 }).es, "9 × 7: 10 × 7 y resta 7: 10 × 7 = 70, 70 − 7 = 63");
});

test("factHint reveal:false (💡 Pista) hides the final result only", () => {
  for (const f of ALL) {
    const h = factHint(f, { reveal: false });
    assert.ok(/= \?/.test(h.es), `${F.factId(f)}: ${h.es}`);
    if (!h.rule) {
      assert.ok(h.es.endsWith("= ?"), `${F.factId(f)}: ${h.es}`);
      assert.equal((h.es.match(/\?/g) || []).length, 1);
    }
  }
  assert.equal(factHint({ a: 3, b: 8 }, { reveal: false }).es, "3 × 8: el doble de 8 y suma 8 otra vez: 8 + 8 = 16, 16 + 8 = ?");
});
