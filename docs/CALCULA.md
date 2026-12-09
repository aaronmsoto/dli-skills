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
  anxiety in others, especially early and when public or graded (Boaler,
  Williams & Confer 2015 *Fluency Without Fear*; Ramirez et al. 2013) —
  while the WWC practice guide (Fuchs et al. 2021, Rec. 6, strong evidence)
  supports brief 1–5 min timed activities *after* a concept is taught,
  framed as meet-or-beat with accuracy as the goal and immediate
  correction of errors. Mitigations we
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
| **Ruta sugerida** (0/1 → 10/5 → 2/9 → 3/4 → 6/7/8 → 11/12) on the picker | ✅ v1 | WWC sequencing; a suggestion, never a lock |
| **“Dilo en voz alta”** before each flash-card flip | ✅ v1 | Can-Do 2026 Interpersonal NM example (“2 times 3 is 6”); oral production, no mic |
| **Three-way self-rating** ¡Lo sé! / Lo calculo / Todavía no | ✅ v1 | Separates recall from strategy use (Baroody phases; IM grade 3) |
| **Corrige tus errores** after a timed test | ✅ v1 | WWC Rec. 6: immediate correction with a strategy |
| **Meet-or-beat history chart** (last 10 runs per setting) | ✅ v1 | WWC graphing example; self-referenced progress |
| **Missing-factor items** (3 × __ = 12) | ⏸️ D (with ÷) | Grade-3 standard (3.OA.A.4/B.6); natural bridge to ÷ |
| **“Construye el número”** word tiles (*cincuenta · y · seis*) | ⏸️ E | Presentational NM production without spelling load; reuse Conjuga Práctica tiles |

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
  `mul|3,4|60`), so “3s in 1 min” has its own personal best; each
  signature also keeps `history` (last 10 runs: correct, total, ms, at)
  for the meet-or-beat chart.
- **Leitner boxes** 0–4; a right answer moves a fact up one box, a miss
  moves it to box 1 (never below 1 once seen — informative, not punitive);
  due after 0/0/1/3/7 days by box (a miss is due again the same day,
  so 🔁 Repasa brings it back today); a first-ever correct answer starts
  at box 2, a first-ever miss at box 1. Flash-card “¡Lo sé!” counts as right;
  “Lo calculo” (worked it out with a strategy) counts as right but caps
  the box at 3 — only instant recall or timed fluency reaches box 4;
  “Todavía no” is a miss.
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
- Register (verified against SDCOE's Spanish CCSS and Latin American
  texts): model sentence “tres por cuatro es igual a doce”; recited chant
  form “tres por uno, tres; tres por dos, seis…”; skip count “tres, seis,
  nueve…”; “la tabla del tres”, “las tablas de multiplicar”, “producto”,
  “factor”, **“matriz”** for arrays; “¿Cuánto es…?”; future ÷ “entre”;
  no vosotros; numbers as standalone cardinals (“veintiuno”).
- Spelling note for adults (owner Q, 2026-12-03): number words follow the
  current RAE/ASALE norm, identical across Latin America, the US and Spain
  — one word for 16–19 and 21–29 (*dieciséis*, *veintiuno*; the older
  *diez y seis*, *veinte y uno* are no longer recommended) with required
  accents on *dieciséis, veintidós, veintitrés, veintiséis*. Regional
  difference is pronunciation only, so device voices prefer Latin American
  Spanish (`chooseSpanishVoice` in js/audio.js).

## 7. Activities & scoring tracks (rule 3)

| Key | Name | Track | Round |
|---|---|---|---|
| `estudia` | 📖 Estudia la tabla | unscored | the 13 facts as a table with dot-array on tap, strategy card, commutative hints, Spanish chant (skip count with highlight), tap-to-hear |
| `tarjetas` | 🃏 Tarjetas | unscored (feeds Leitner) | flip card (front `3 × 4` + prompt “🗣️ Dilo en voz alta: tres por cuatro es…”, back `12 · doce` + full phrase); self-rate ¡Lo sé! / Lo calculo / Todavía no; due cards first; printable cut-out sheet |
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
  2 min · 3 min · 5 min · **Sin reloj / Modo calma**; default = 1 min
  per chosen table, capped at 5 — the WWC 1–5 min window, ~13 facts per
  minute), an **answer mode** (✏️ keypad — default; ✅ options;
  🔤 palabras), and a clock display: **barra** (default: a shrinking bar,
  no digits, no sounds) · **segundos** · **escondido**. A soft nudge (never
  a block) appears when a chosen table has no Estudia/Elige history yet:
  “¿Estudiamos primero la tabla del 7?”.
- **Question set:** every fact of every chosen table exactly once,
  shuffled (3s → 13 questions; 3s+4s → 26). The round ends when all are
  answered or time runs out (unanswered = not counted, shown as “sin
  tiempo”). No penalty for skipping (⏭️ Pasa); skipped facts return at
  the end if time remains.
- **Feedback during the test:** a ✓ flash on a right answer; on a miss
  the correct numeral shows for ~1 s (immediate correction, WWC) before
  the next item; the full Spanish echo is on the results screen. Misses
  update Leitner.
- **Results:** headline is **accuracy** (correct / total), then time
  used; a **meet-or-beat** line against the personal best for that exact
  signature (tables + limit) and a small private chart of the last 10
  runs; then **“✏️ Corrige tus errores”** — re-answer each miss, untimed,
  with its strategy card and the Spanish echo `3 × 4 = 12 · tres por
  cuatro es igual a doce` (tap-to-hear) — and “🃏 Practica estas”
  (flash cards of just the misses). Facts-per-minute appears only in the
  Informe (adult view).
- **Anxiety guardrails:** opt-in only; private; no ranks; the clock is a
  shrinking bar plus seconds (hideable); last 10 s never flash red; copy
  is self-referenced (“¡Tu mejor marca!” / “Sigue practicando: tu mejor
  marca es 11 de 13.”).

## 9. Routes, navigation & site integration

| Route | Screen | Chrome |
|---|---|---|
| `#/` | **Inicio** — Lola, ⭐ total, operation tabs (× only in v1; future ops appear as tabs), **table picker 0–12** (cards with ⭐/9 and a mini mastery bar; a “Ruta sugerida” toggle orders/badges the cards 0, 1, 10, 5, 2, 9, 3, 4, 6, 7, 8, 11, 12), 🔁 Repasa hoy (due facts), entry cards for ⏱️ Contrarreloj and 🗺️ Mapa | ☰ only |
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

## 12b. Implementation notes (phase A build, 2026-12-01)

- Default timed limit = 1 min per chosen table **rounded up to an offered
  limit** (so 4 tables → 5 min), capped at 5.
- “Ruta sugerida” is a per-device setting stored with the shared site
  settings (`conjuga.v1` → `calculaRuta`), default off (numeric order).
- The study nudge fires for a table with no Calcula history (no stars and
  no fact seen) — Estudia visits are not stored.
- Tarjetas: only a card's first rating in a session is recorded; a
  “Todavía no” card returns at most twice; flash cards record no response
  time (so they can raise a fact to box 4 but never make it “fluent”).
- Mapa cells are links (they navigate) with non-colour cues 🌱/🌿/🌳 and a
  dashed border for new facts; aria-labels carry the words.
- No operation tab row while × is the only operation (it appears with ÷).
- “Corrige tus errores” re-answers in the run's answer mode and records
  nothing new (misses were recorded during the run).
- A miss's hint uses the most useful rule for that fact (×0, ×1, ×10
  rules) before the table's general strategy.
- Not built in v1: the reverse 🔤 direction (words → numeral).
- Spaced repetition uses `DUE_DAYS = [0, 0, 1, 3, 7]` by box.

## 12c. UX evaluation fix round (2026-12-01)

Audits: `docs/audits/2026-12-01-calcula-nielsen.md` (NH-1…17) and
`docs/audits/2026-12-01-calcula-walkthrough.md` (CW-1…18); all applied.
Binding changes:
- **Strategy copy names its operations** (CW-1): no line may read as
  “+1” (“Por tres: el doble y suma el número otra vez.”); unit tests check
  each table's wording against its `derive` and ban “y uno más”.
- **Per-fact hints** `factHint(fact)` (rules for ×0/×1/×10/×11, else the
  table strategy worked for that fact: “3 × 8: 8 + 8 = 16, 16 + 8 = 24”),
  used in miss feedback, the card back, Corrige tus errores and 💡 Pista
  (Pista hides the final result so it never gives away a scored answer).
- **Leitner promotes only a new or due fact** (same-day repetition updates
  counts and timing but not the box); misses still drop to box 1 at once.
- **Timed results** report accuracy over *answered* items, then
  “Respondiste x de y en m:ss · ⏳ n sin tiempo”; an expired run leads
  with what the learner did; 0 answered records nothing (no 🏆, best or
  history); after expiry or <60 % a “🌿 Prueba sin reloj” rerun is offered;
  the best reads “N bien en X min”; the chart appears from 2 runs.
- **The clock pauses** during ✓/miss feedback and the leave dialog;
  “🏁 Terminar” is always available; leaving mid-run asks first (browser
  Back is not intercepted).
- **Setup** preselects a table (last played → first played Ruta table →
  ×2), keeps a sticky summary + ▶️ ¡Empezar! bar on small screens, and
  Enter starts; the time bar is amber with a “⏱️ Tiempo” label.
- **Rounds** keep “Pregunta n de 13” fixed (retries shown as “↺ +1 para
  practicar”); a “Todavía no” card returns ≥3 cards later.
- **Inicio**: “▶️ Sigue con la tabla del N” card, ¡Empieza aquí! only when
  nothing is played, “🌿 x/13 practicados · 🌳 n” labels, a ⏱️/🗺️/📄
  entry row; `calcula.v1` gains `visits` (Estudia/Tarjetas, unscored) so
  the study nudge knows a table was studied.
- **Mapa** shows the better mastery of a×b / b×a with a 🔄 marker; sticky
  headers + swipe hint at ≤480px. **Informe** lists “🌱 Datos difíciles”.
- Tarjetas reveal by fade (no flip, no height jump); 3px focus rings;
  focus moves to the h1 on route changes; key hints hidden on touch.

## 13. Phases
- **A (this build):** everything above for ×, site integration, docs.
- **B:** UX evaluation + fixes (same method as Cuentos).
- **C [owner]:** Worker redeploy (calcula-* pages); ElevenLabs clips for
  the 169 fact phrases + number words (`tools/generate-audio.mjs --calcula`;
  built 2026-12-09, `--dry-run` shows ≈ 19.2k credits for 736 clips).
- **D:** ÷ División as fact families (+ missing-factor items).
- **E:** Spanish word problems (SME-written), Lola flight reward.
