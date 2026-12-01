# CALCULA.md — binding spec for 🔢 Calcula (math facts, in Spanish)

Status: **design v1, 2026-12-01** (owner-directed; decisions marked
**[OWNER?]** are defaults chosen so the build could proceed — confirm or
redirect in review). Calcula is the third DLIskills.com app, a sibling of
🦉 Conjuga and 📚 Cuentos. Everything in CLAUDE.md (golden rules, standing
product rules, chrome, privacy, no-build static site) applies unchanged
unless this file says otherwise.

## 1. Purpose & audience

Multiplication-fact fluency for **0×0 through 12×12**, learned and
practiced **in Spanish**, for K-5 DLI learners (target: grades 3–4, the
grades where US curricula expect fact fluency — CCSS 3.OA.C.7). In DLI
classrooms math is very often taught in the partner language, so the
Spanish layer is not decoration: hearing and reading *“siete por ocho es
igual a cincuenta y seis”* is exactly the classroom register these
learners need, and Spanish number words to 144 are real, assessable
content (Interpretive Listening/Reading, Novice Mid–High).

Design pillars (each defensible against the research in §3):
1. **Understand → strategize → memorize.** Every table starts with
   meaning (arrays, skip counting) and a strategy, before speed.
2. **One table at a time, by the learner's choice** (“la tabla del 3”,
   3×0 … 3×12), plus mixed review later.
3. **Spanish everywhere it helps:** every answer is repeated in Spanish
   (spoken when audio exists, always written), and a dedicated activity
   asks for the *written Spanish* answer.
4. **Speed is opt-in and self-referenced.** The timed test is a tool the
   learner chooses, with their own personal best as the only comparison,
   a calm no-clock option, and the clock hideable.
5. **Fact-level memory.** Each of the 169 facts has its own spaced-
   repetition state, so practice goes where the learner is weakest.

## 2. Owner input → design (traceability)

| Owner ask (2026-12-01) | Where it lives |
|---|---|
| Multiplication facts 0–12 | §5 fact model: 13 tables × 13 facts = 169 facts (91 distinct up to order) |
| Spanish component | §6 Spanish layer: spoken/written answer echo, 🔤 Palabras activity, number-words engine 0–144, Spanish skip-count chant |
| Learning + practice methods incl. flash cards | §7 activities: 📖 Estudia, 🃏 Tarjetas, ✅ Elige, ✏️ Escribe, 🔤 Palabras, 🎧 Escucha |
| Choose one number to focus on (3s = 3×0 … 3×12) | Table picker on home; every activity is scoped to one table |
| Answers repeated in Spanish | Feedback line `3 × 4 = 12 · tres por cuatro es igual a doce` + `sayFact()` |
| Quizzes choosing a written Spanish answer | 🔤 Palabras (numeral → pick *“doce”*; and the reverse direction at harder levels) |
| Selectable timed test: one or more numbers + time limit (e.g. 3s in 1 min = 13 random questions) | ⏱️ Contrarreloj (§8) |
| Division / other operations later | §4 operation registry + §9 navigation; ÷ is designed now as fact families of × |

## 3. Research grounding & ideation

### 3.1 What the evidence says (summary; full citations in docs/STANDARDS.md §6)
- **Fluency = accuracy + efficiency + flexibility**, built *through*
  strategies and conceptual models, then consolidated by distributed
  retrieval practice (NCTM 2014 *Procedural Fluency* position; Baroody
  2006 three-phase model: counting → reasoning strategies → mastery).
- **Derived-fact strategies** (doubles, ×5 as half of ×10, ×9 = ×10 − n,
  commutativity) speed acquisition and transfer better than rote drill
  alone (Woodward 2006; Baroody et al.).
- **Retrieval practice with spacing** (Leitner-style boxes) is among the
  most robust learning effects (Roediger & Karpicke 2006; Cepeda et al.
  2006) — hence per-fact scheduling.
- **Timed testing** improves speed for some learners but induces math
  anxiety in others, especially early and when public or graded (Boaler
  2014 *Fluency Without Fear*; Ramirez et al. 2013). Mitigations we
  adopt: learner-chosen, private, personal-best only, untimed and
  hidden-clock options, never required for stars or mastery.
- **Bilingual math:** emergent bilinguals benefit from hearing and
  producing math in both languages; number words are a known Spanish
  literacy hurdle (dieciséis, veintidós, ciento cuarenta y cuatro).

### 3.2 Ideas considered — enhance, support, or pivot

| Idea | Verdict | Why |
|---|---|---|
| **Strategy cards per table** (“×9: ×10 y quita uno”) | ✅ v1 (Estudia) | Strongest research support; tiny content cost |
| **Arrays / dot grids** for each fact | ✅ v1 (Estudia, tap a row) | Conceptual model; makes ×0 and ×1 obvious |
| **Spanish skip-count chant** (*tres, seis, nueve…*) with read-along highlight | ✅ v1 (Estudia) | Spanish listening + the bridge from counting to facts |
| **Commutativity callouts** (“ya sabes 4×3 = 3×4”) | ✅ v1 | Halves the work: 169 facts → 91 to learn |
| **Fluency map 13×13** (the multiplication chart that fills in) | ✅ v1 (🗺️ Mapa) | Motivating, honest progress picture; teacher-readable |
| **Leitner flash cards with self-rating** | ✅ v1 (🃏 Tarjetas) | The owner's ask + retrieval practice |
| **Timed test vs. own best** | ✅ v1 (⏱️) | Owner's ask, with anxiety mitigations |
| **“Modo calma” (no clock)** inside the timed tool | ✅ v1 | Same practice set, zero time pressure |
| **Prompt in words** (*siete por ocho*) instead of digits | ✅ v1 setting + Palabras direction B | Raises Spanish reading load on demand |
| **Type the Spanish word** (spell *cincuenta y seis*) | ⏸️ later | Too hard as a fluency task; candidate “Reto de ortografía” |
| **Word problems in Spanish** (crossover with Cuentos) | ⏸️ later (E) | High value; needs SME-written items |
| **Missing-factor items** (3 × __ = 12) | ⏸️ ships with ÷ | It *is* division; introduce with fact families |
| **Leaderboards / class competition** | ❌ rejected | Public speed comparison is the anxiety driver; also needs accounts |
| **Daily streak pressure** | ❌ rejected | Loss-aversion mechanics conflict with “never punitive” |
| **Lola game: Lola flies home as facts get faster** | ⏸️ later | Reuse El Vuelo once the core loop is proven |

## 4. Architecture

```
calcula/
  index.html            app shell (same inline theme loader; ../css/*)
  css/calcula.css       Calcula-only styles (class prefix .ca-), Prado tokens
  js/app.js             hash router + screens (DOM via el() from ../../js/menu.js)
  js/numeros.js         PURE Spanish number-words engine 0–1000 (tested to 144 exhaustively)
  js/facts.js           PURE operation registry, fact generation, distractors,
                        round builders, Leitner scheduling, timed-test sampler
  js/strategies.js      per-table strategy copy (es/en) — data, unit-tested shape
  js/storage.js         calcula.v1 progress; settings via shared ../../js/storage.js
  js/standards-info.js  per-screen ℹ️ copy (single source of truth)
```
Shared (relative imports, same as Cuentos): `js/menu.js` (☰ + `el()`),
`js/mascot.js` (Lola), `js/audio.js` (TTS/clips — `speak`), `js/storage.js`
(settings only), `js/beacon.js`, root `css/`. Own payload budget:
**100 KB gzip for `calcula/**`** (`tests/calcula-payload.test.mjs`) **[OWNER?]**.

### 4.1 Operation registry (division-ready)
```js
export const OPS = {
  mul: { key: "mul", symbol: "×", es: "Multiplicación", word: "por",
         tables: [0..12], facts(t) → [{op:"mul", a:t, b:0..12, answer:t*b}] },
  // div ships later as fact families of mul:
  // div: { key: "div", symbol: "÷", es: "División", word: "entre",
  //        tables: [1..12], facts(t) → [{op:"div", a:t*b, b:t, answer:b}] },
};
```
Everything downstream (rounds, storage keys, mapa, timed test) takes an
`op` key, so ÷ (and +/− if ever wanted) is a registry entry + copy + an
extra card, not a rewrite. Spanish operator words: `por` (×),
`entre` (÷), `más` (+), `menos` (−); equality phrase `es igual a`.

### 4.2 Data model
- **Fact id:** `"mul:3x4"` (op, a, b). 3×4 and 4×3 are distinct facts
  (the table view is directional) but the Mapa shows the commutative
  pair and Estudia calls it out.
- **Storage key `calcula.v1`:**
```js
{
  best:  { "mul.3.elige": { score, total, stars, plays, at } , … },   // ⭐ / 🎧
  facts: { "mul:3x4": { box: 0..4, seen, right, wrong, at, ms } , … }, // per-fact memory
  timed: { "<signature>": { correct, total, ms, at, plays } , … },     // ⏱️ personal bests
}
```
  `ms` = rolling median response time for that fact (fluency signal).
  `timed` signature = `${op}|${sorted tables}|${seconds}` (e.g.
  `mul|3,4|60`), so “3s in 1 min” has its own personal best.
- **Leitner boxes** 0–4; a right answer moves a fact up one box, a miss
  moves it to box 1 (never below 1 once seen — informative, not punitive);
  due after 0/1/2/4/7 days. Flash-card “¡Lo sé!” counts as right;
  “Todavía no” as a miss.
- **Mastery** (Mapa colour) per fact: `new` (unseen) · `learning`
  (box ≤ 1) · `growing` (box 2–3) · `fluent` (box 4 **and** median ≤ 3 s).

## 5. Fact sets
- Table *t* (0–12) = the 13 facts t×0 … t×12 in order (owner's
  definition: “3x0 all the way to 3x12”).
- Rounds sample **every fact in the table once** (13 items), shuffled —
  mirrors Conjuga's “every verb appears ≥ 1×”.
- Multiple-choice distractors, most-plausible first (unit-tested):
  neighbouring row `t×(b±1)`, neighbouring table `(t±1)×b`, the additive
  confusion `t+b`, then nearby products; never negative, never equal to
  the answer, unique, and for ×0/×1 never fewer than 3 options.

## 6. Spanish layer
- **`numeros.js`** — `palabra(n)` for 0–1000 (RAE norms: *uno*,
  *dieciséis*, *veintidós*, *veintitrés*, *veintiséis*, *treinta y uno*,
  *cien* but *ciento uno*, *ciento cuarenta y cuatro*), **exhaustively
  hand-verified 0–144** in tests (golden rule 1 applies to this engine
  exactly as it does to the conjugator).
- **`frase(fact)`** → `"tres por cuatro es igual a doce"`; `pregunta(fact)`
  → `"¿Cuánto es tres por cuatro?"`.
- **Answer echo** after every item (right or wrong): a feedback line
  `3 × 4 = 12` + `tres por cuatro es igual a doce`, spoken via
  `sayFact()` when audio is available and sound is on (rule 1 analogue:
  every displayed fact is tap-to-hear).
- **Setting “Números en palabras”** (☰ switch, Calcula-only): prompts
  show *siete por ocho* instead of 7 × 8.
- Register: Latin American classroom Spanish; “la tabla del 3”,
  “por”, “es igual a”; no vosotros.

## 7. Activities & scoring tracks (rule 3)

| Key | Name | Track | Round |
|---|---|---|---|
| `estudia` | 📖 Estudia la tabla | unscored | the 13 facts as a table with dot-array on tap, strategy card, commutative hints, Spanish chant (skip count with highlight), tap-to-hear |
| `tarjetas` | 🃏 Tarjetas | unscored (feeds Leitner) | flip card (front `3 × 4`, back `12 · doce` + phrase); self-rate ¡Lo sé! / Todavía no; due cards first; printable sheet |
| `elige` | ✅ Elige | ⭐ | 13 items, 4 numeric options |
| `escribe` | ✏️ Escribe | ⭐ | 13 items, typed answer with on-screen keypad (0–9, ⌫, ✓) — production |
| `palabras` | 🔤 En palabras | ⭐ | 13 items: show `3 × 4 = ?`, pick the written Spanish answer (*doce / trece / catorce*); prompt shows digits; with “Números en palabras” on, the prompt is words too |
| `escucha` | 🎧 Escucha | 🎧 badges | hear *“¿cuánto es tres por cuatro?”*, type/pick the numeral; renders only when audio is available; never in star totals |
| `reloj` | ⏱️ Contrarreloj | ⏱️ personal bests | §8 — never stars |

**Stars [OWNER?]:** 3 star activities × 3 stars × 13 tables = **117 ⭐**
(9 per table). Stars use the shared `starsFor` (100 % / ≥80 % / ≥60 %).
Escribe accepts only the numeral; Elige/Palabras are recognition.
Feedback is corrective: a miss shows the right answer + the Spanish
phrase and re-queues that fact once at the end of the round (unscored
retry — retrieval right after correction).

## 8. ⏱️ Contrarreloj (timed practice test)
- **Setup screen:** pick **one or more tables** (0–12 chips, plus
  shortcuts “0–5”, “6–12”, “Todas”), a **time limit** (30 s · 1 min ·
  2 min · 3 min · 5 min · **Sin reloj / Modo calma**), an **answer mode**
  (✏️ keypad — default; ✅ options; 🔤 palabras), and **“Esconder el reloj”**.
- **Question set:** every fact of every chosen table exactly once,
  shuffled (3s → 13 questions; 3s+4s → 26). The round ends when all are
  answered or time runs out (unanswered = not counted, shown as “sin
  tiempo”). No penalty for skipping (⏭️ Pasa); skipped facts return at
  the end if time remains.
- **Feedback during the test:** minimal (✓/✗ flash + count) — the
  Spanish answer echo is shown on the results screen to keep speed tests
  fast; misses still update Leitner.
- **Results:** correct / total, time used, facts per minute, a **personal
  best** badge when beaten for that exact signature (tables + limit),
  the list of misses with `3 × 4 = 12 · tres por cuatro es igual a doce`
  (tap-to-hear), and “🃏 Practica estas” (flash cards of just the misses).
- **Anxiety guardrails:** opt-in only; private; no ranks; the clock is a
  shrinking bar plus seconds (hideable); last 10 s never flash red; copy
  is self-referenced (“¡Tu mejor marca!” / “Sigue practicando: tu mejor
  marca es 11 de 13.”).

## 9. Routes, navigation & site integration

| Route | Screen | Chrome |
|---|---|---|
| `#/` | **Inicio** — Lola, ⭐ total, operation tabs (× only in v1; future ops appear as tabs), **table picker 0–12** (cards with ⭐/9 and a mini mastery bar), 🔁 Repasa hoy (due facts), entry cards for ⏱️ Contrarreloj and 🗺️ Mapa | ☰ only |
| `#/tabla/<t>` | **Tabla** screen — the 6 activity cards for table *t* + mini mastery row | crumbs + ☰ |
| `#/estudia/<t>` · `#/tarjetas/<t>` · `#/juego/<t>/<act>` | activities | crumbs + ☰ + ℹ️ |
| `#/repasa` | mixed review of due facts (Leitner) — Elige/Escribe mix, ⭐-less | crumbs + ☰ + ℹ️ |
| `#/reloj` · `#/reloj/jugar` | ⏱️ setup · run (+ results) | crumbs + ☰ + ℹ️ |
| `#/mapa` | 🗺️ 13×13 fluency chart; tap a cell → that table | crumbs + ☰ + ℹ️ |
| `#/informe` | printable report: ⭐ per table/activity, timed bests, mastery counts | crumbs + ☰ + ℹ️ |

Future operations: route prefix stays op-free in v1 (`#/tabla/3` = ×);
÷ will use `#/div/tabla/3` etc. with `mul` as the implicit default, so
v1 links never break.

**Site:** homepage gets a third app card **🔢 Calcula** (`calcula/`,
⭐ line from `calcula.v1`); Conjuga's and Cuentos' ☰ menus and the
static pages gain a “Calcula / Matemáticas” row; about.html gets a
Calcula section; docs hub one line. Beacon pages: `calcula-home`,
`calcula-tabla`, `calcula-estudia`, `calcula-tarjetas`, `calcula-juego`,
`calcula-repasa`, `calcula-reloj`, `calcula-mapa`, `calcula-report`
(Worker allowlist extended; needs the same owner redeploy as M31 F).

**☰ settings in Calcula:** Pistas (strategy hint button in rounds),
Sonido, **Números en palabras**, Tema, Borrar (Calcula-only reset).

## 10. Standards framing **[OWNER?]**
NBPTS ECYA-WL + NCSSFL-ACTFL (Spanish number words & math register:
Interpretive Listening/Reading Novice Mid–High) as always, plus — as the
owner approved for Cuentos — the grade-3 Common Core **Mathematics**
standards, cited for Calcula only: **3.OA.A.1** (interpret products as
equal groups/arrays), **3.OA.B.5** (properties: commutative, ×0, ×1),
**3.OA.C.7** (fluently multiply within 100; know from memory all
products of two one-digit numbers). Tables 10–12 extend beyond 3.OA.C.7
(common US practice). Spanish edition: Common Core en Español (SDCOE)
Matemáticas.

## 11. Accessibility & K-5
≥ 44 px targets (keypad keys ≥ 56 px); every timed feature has an
untimed path (rule 3 accessibility spirit: progress never requires speed
or hearing — ⭐ come from untimed Elige/Escribe/Palabras); ARIA live for
feedback and the timer's start/end (not every second); reduced motion:
no card-flip animation, no bar animation; dark mode via tokens; the
keypad works with a physical keyboard (digits, Backspace, Enter).

## 12. Tests
- `tests/calcula-numeros.test.mjs` — hand-verified words 0–144 (all) +
  spot checks to 1000; `frase()` / `pregunta()`.
- `tests/calcula-facts.test.mjs` — registry, 13-fact tables, distractor
  rules, round builders, Leitner transitions, timed sampler (each fact
  once, multi-table), mastery classification, signature format.
- `tests/calcula-storage.test.mjs`, `tests/calcula-standards.test.mjs`,
  `tests/calcula-payload.test.mjs`.
- `tests/e2e/calcula.mjs` — every screen and activity to results,
  keypad + keyboard, timed test with a fake clock (expiry + completion +
  personal best), Mapa, Informe, voiceless + stubbed-voice, dark, 360 px,
  axe zero critical/serious; chained into `npm run e2e`.

## 13. Phases
- **A (this build):** everything above for ×, site integration, docs.
- **B:** UX evaluation + fixes (same method as Cuentos).
- **C [owner]:** Worker redeploy (calcula-* pages); ElevenLabs clips for
  the 169 fact phrases + number words (`tools/generate-audio.mjs --calcula`).
- **D:** ÷ División as fact families (+ missing-factor items).
- **E:** Spanish word problems (SME-written), Lola flight reward.
