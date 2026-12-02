# Conjuga — Product & Technical Specification (v0.1)

## 1. Purpose

A publicly available, registration-free web app that helps **novice** learners
in **K-5 Spanish Dual Language Immersion (DLI)** programs build accuracy with
**Spanish verb conjugation** across **present, preterite, and imperfect**
(indicative), covering the **100 most common Spanish verbs**, practiced
**5 verbs at a time**.

Grounded in:
- NBPTS World Languages Standards (ECYA-WL) — teaching practice
- NCSSFL-ACTFL Can-Do Statements — learner proficiency levels (Novice band)

See docs/STANDARDS.md for the alignment detail.

## 2. Audience & proficiency target

- Primary: grade 2-5 students in Spanish DLI programs (NCSSFL-ACTFL Novice Low →
  Novice High band; DLI contact hours push many toward Novice High early).
- Secondary: teachers (practice station) and families (home support).
- Reading level: short bilingual instructions; Spanish-forward UI.

## 3. Scope decisions (v0.1)

| Decision | Choice | Rationale |
|---|---|---|
| "Past" tense | Pretérito indefinido (preterite) | Standard novice progression alongside imperfect; enables the completed-vs-ongoing contrast central to storytelling |
| Mood | Indicative only | Novice scope |
| Persons | All 6; **vosotros hidden by default** (toggle) | US DLI convention; data retained for flexibility |
| Verb list | 100 highest-frequency verbs from standard Spanish frequency lists, in rank order | Highest payoff per practice minute; front-loads the irregular core (ser/estar/tener/hacer/ir) |
| gustar | Replaced with comer | Novices learn *me gusta* as a chunk; drilling *yo gusto* teaches an unnatural pattern |
| Grouping | 20 fixed groups of 5, by frequency rank | "5 at a time" requirement; predictable, spiraling progression |
| Tense framing | ☀️ ahora / ⭐ ayer, una vez / 🌙 antes, muchas veces | Kid-accessible semantic anchors for the preterite/imperfect contrast |
| Platform | Static site (vanilla ES modules), GitHub Pages | Free, no app server (the §5.7 beacon Worker is the sole, separate server piece), no accounts, works on school Chromebooks/iPads |
| Persistence | localStorage only | Zero personal data collection; aggregate identifier-free visit counts only (§5.7) |

## 4. Functional requirements

### 4.1 Home
- Grid of 20 verb groups showing the 5 infinitives and stars earned (x/27:
  3 tenses × 3 game modes × 3 stars).
- Global star total; settings (vosotros toggle, erase progress); link to
  standards page.

### 4.2 Group screen
- The 5 verbs with English glosses.
- Step 1: pick a tense (Presente / Pretérito / Imperfecto) — each card shows
  icon, semantic hint, and an example sentence.
- Step 2: pick an activity — Estudia, 🧱 Práctica (unscored), Elige,
  Escribe, Empareja (+ 🎧 Escucha when a voice exists) — stars shown for
  the scored games in the selected tense. Layout: 3 columns on
  tablet/desktop (2 rows of 3 when all six show), 2 columns under 560px
  (3 rows of 2); the ⚔️ reto card keeps its own full-width row.

### 4.3 Activities
- **Estudia (study):** one table — rows = persons, columns = the 5 verbs —
  for the selected tense, with example sentence and quick links into the games.
- **Elige (multiple choice), 10 questions:** prompt = person + blank +
  infinitive + gloss + tense chip; 4 options = answer + 3 distractors chosen
  in priority order: (1) naive regularization of irregular forms (e.g. \*teno),
  (2) same person in another tense, (3) other persons in the same tense.
  Keyboard 1-4. Correct → praise + auto-advance (~1s); incorrect → show correct
  answer, require explicit "Siguiente" (learner reads the correction).
- **Escribe (typed production), 10 questions:** free-typed answer, on-screen
  accent keys (á é í ó ú ñ), Enter submits. If the only error is accents, one
  penalty-free retry with the hint "¡Casi! Revisa la tilde". Case and
  surrounding whitespace are ignored.
- **Empareja (matching):** 6 pairs (person + infinitive ↔ conjugated form),
  two shuffled columns; wrong pair shakes and both cards return; score = pairs
  matched on the first attempt.
- Every round samples targets so **each of the 5 verbs appears at least once**;
  remaining slots cover distinct (verb, person) cells; vosotros excluded when
  toggled off.

### 4.3b Contrast challenge (⚔️ ¿Pretérito o imperfecto?)
One per group (recorded under `past.contrast`): 10 questions mixing both past
tenses. A time-cue expression (preterite: *ayer, anoche, una vez, de repente,
el año pasado*; imperfect: *siempre, todos los días, muchas veces, de niño/a,
antes, cada verano*) signals the tense; the learner picks between the two past
forms of the same verb+person (these never coincide in Spanish — verified by
test across all 100 verbs). **Known simplification:** real tense choice is
aspect-driven, not word-driven; cue words are the standard novice scaffold and
the mode is framed as "una vez ⭐ o muchas veces 🌙". Sentence-context items
(roadmap) will supersede this.

### 4.3c Audio (clips + TTS fallback, M12)
Two backends, tried in order (js/audio.js):
1. **Pre-generated clips** — one mp3 per exact spoken text
   (audio/manifest.json), recorded ONCE by the owner with ElevenLabs
   (voice rixsIpPlTphvsJd2mI03; tools/generate-audio.mjs, key in a
   git-ignored .env only). Served as static assets like images: **no
   text ever leaves the device at runtime**, nothing is recorded or
   sent. FOUR clips per form (owner decisions 2026-07-08): text variants
   person-prefixed for say/sayForm and bare for 🎧 Escucha (the prompt
   must not reveal the person), × dual-generated speeds — 🔊 normal 0.85
   and 🐢 despacio 0.70, real recordings rather than playbackRate.
2. **Web Speech API** — device-local voice, works offline; rate 0.85
   (0.5 slow); prefers local es-MX/es-US/es-419.
UI gates on `audioAvailable()` (either backend): 🎧 Escucha therefore
works on voiceless-but-online devices (school Chromebooks). When neither
backend exists (offline + no Spanish voice), every audio control hides.
Auto-speaks the correct form after each question resolves, on match
success, and on study/hint/práctica taps; 🔊/🔇 persists in settings and
silences both backends.

### 4.3d Spaced repetition (🔁 Repasa hoy)
Every recorded result stores a timestamp. An activity is due again after
0 / 1 / 3 / 7 days for 0 / 1 / 2 / 3 stars. The home screen shows the 5 most
overdue activities as one-tap links. Entries saved before this feature (no
timestamp) are never marked due — backward compatible, no schema version bump.

### 4.3e Printables (🖨️)
A print stylesheet (`@media print`) renders study tables cleanly (nav, buttons
and footer hidden; bordered black-and-white tables). `#/informe` is a
printable progress report: name/date line, total stars, and a 20-row grid
(stars per tense ×9, reto ×3, total ×30 per group).

### 4.3f Mascot — Lola la Lechuza (M6)
A silent, gender-neutral barn-owl companion implementing the JiJi (ST Math)
principles (docs/MASCOT.md is the binding spec): character-as-feedback
(hop on correct, curious head-tilt on miss — never punitive), forward
motion as progress (she glides along the round's progress bar toward a
nest; "¡Ayuda a Lola a llegar a su nido!"), signature ~270° head turns and
a single 360° head-spin reserved for 3-star results, watching pose while
the learner types. Inline SVG + CSS only, aria-hidden, dark-mode palette
tokens, full prefers-reduced-motion static fallback, hidden in print,
budget-tested (tests/payload.test.mjs).

### 4.3g Listening mode (🎧 Escucha, M3 — recognition v1)
Per group × tense, shown whenever an audio backend exists — recorded
clips online or a device Spanish voice (M12; direct routes redirect
otherwise). The target form is spoken, never shown; the learner picks
from 4 written options built by the existing distractor engine — which
naturally forces person-ending discrimination (tiene/tienes/tienen) and
the stress-as-tense contrast (hablo/habló). Unlimited 🔊 replay plus 🐢
slow replay (rate 0.65); listening prompts bypass the mute setting
(entering the mode is explicit audio intent).
**Badges, not stars:** results record under `<set>.<tense>.listen` on a
parallel 🎧 track (same 60/80/100% tiers) shown on group cards, home,
results, review queue, and the report — never counted in star totals.
The split is an ACCESSIBILITY guarantee (owner reframe 2026-07-15, M19):
progress never requires hearing, so deaf/hard-of-hearing learners and
muted or audio-less devices can reach every star; nest tiers (4.3l) never
depend on listen results. Full badges in a group (9/9) add a 🪶 pluma to
that group's nest item. Typed variant deferred (owner decision) pending
SME input.

### 4.3h Hint mode (🔍 Pistas, M7 — from direct K-5 user feedback)
A 🔍 Pista button on quiz prompt cards (Elige, Escribe, ⚔️ Contrast) opens
a mini Estudia panel: the current verb's column (persons → forms),
engine-generated, vosotros-filtered. Contrast shows BOTH past columns so
choosing the tense remains the learner's job. The panel resets each
question; Lola holds a magnifying glass to her eye (is-hint pose) while it
is open. No scoring penalty (NBPTS Std IV scaffolding — the learner still
maps person → row); a footer checkbox "🔍 Pistas / Hints" (default CHECKED)
turns the feature off everywhere. Deliberately absent from Empareja (the
board is already visible) and 🎧 Escucha (a visible column would undermine
the listening task).

### 4.3i Práctica (🧱 rebuild the table, M8 — unscored, from direct K-5 user feedback)
A practice-based extension of the Estudia interface (a recent DLI graduate's
favorite classroom activity: teacher gives the root word and the forms,
students match each form to its person). The Estudia-style table renders
with the active verb's column EMPTY; that verb's forms sit shuffled in a
bank of big tap targets. Tap a word, then its person row: correct fills the
cell (which becomes tap-to-hear, per the standard vocalization rules) and
speaks person + form; incorrect shakes and invites a retry — the activity
cannot be failed. Columns advance verb by verb through the group; finishing
the table earns a Lola celebration and links onward to the games.
UNSCORED by owner decision: no stars, no badges, no recordResult of any
kind (the ladder is Estudia → Práctica → Elige → Escribe → Empareja).
Duplicate forms (imperfect yo/él) match by string equality, so either tile
fits either matching row. No 🔍 hint button — the activity IS the chart.
Entry points: first action link on the study screen; an unscored card on
the group screen. Icon is 🧱 (Empareja already owns 🧩). On narrow
screens the persons column stays frozen (position: sticky) while the
verb columns scroll — same guarantee on Estudia and the informe.

### 4.3j Footer — a component constant (M9 F1-F3)
`renderFooter()` renders on EVERY screen (home, group, Estudia, Práctica,
all game rounds, contrast, results, informe): settings toggles (vosotros,
🔍 Pistas), progress reset, informe + about links, external links to the
two standards documents we cite — NBPTS ECYA-WL (nbpts.org PDF) and the
NCSSFL-ACTFL Can-Do Statements (actfl.org PDF) — with `rel="noopener"`,
plus the site-name line "Dual-Language Immersion (DLI) Skills" and the
owner-specified
credit lines (Lucia Perales, EdD · Aaron Soto, MHCID · DLI consultants
"A1"/"A2" — pseudonyms only, a privacy invariant). Hidden in print.
Settings toggles re-render the current screen — EXCEPT during an active
round (play/contrast/práctica), where the toggle saves, shows "✓ Guardado
— se aplica al continuar", and applies as play continues (hints: next
question; vosotros: next round) so a mid-round tap never discards
progress (NN-1 fix, owner option b, 2026-07-08).

### 4.1b Start-here cue (NN-3 fix, owner option a, 2026-07-08)
The first group with zero stars AND zero badges wears a "¡Empieza aquí! /
Start here" ribbon on the home grid; it advances as groups are started
and disappears when none are fresh.

### 4.3k Site menu (☰, M11 — overhauled M30.2, owner-directed 2026-07-19)
A top-right hamburger on every screen (WAI-ARIA APG
disclosure-navigation: normal tab stops, no role=menu/roving arrows).
TEXT-ONLY rows (owner: no icons): Inicio, Informe, Descargas, Instalar
la app, Acerca de / Standards, Documentación, and an expandable
**Ajustes / Settings** sub-group (aria-expanded + ▾/▴ caret). M30.4
(owner-directed): settings order is **Vosotros → Pistas → Sonido → Tema
→ Borrar**; the first three are role="switch" rows (label left, visible
track+thumb right — state is position + tint, never color alone); Tema
stacks its Auto/Claro/Oscuro options under the label, **Auto default**
(owner 2026-07-19, reversing the 2026-07-09 Light default — unset theme
follows the OS; the inline head loaders match). Mirrors the footer
controls via the same mid-round-safe apply semantics. The drawer is
SHARED code (js/menu.js): the app wires hooks in js/app.js; about.html
and docs/ mount it via js/static-menu.js for consistent sitewide nav
(no beacon on static pages). A visual-only scrim
(pointer-events: none) dims the page while open; outside clicks close
via the document listener. Dialog handoff: any menu row that opens an
overlay (Instalar) CLOSES the menu first, and overlays layer at z 70 >
panel 45 > scrim 44 (the M30 install-under-menu fix). Focus: open →
first row; every close path (Esc, outside click, row navigation) →
back to ☰. 44px min rows; the panel scrolls beyond max-height; no
motion added (reduced-motion parity). Hidden in print. Back-navigation
stays top-left in the crumbs.

### 4.3l Gamification — celebration layers (M18-M21, owner-directed 2026-07-15)
Design source: docs/games-proposal.html (research → 8 candidates → three
adversarial critics → finalists; owner picked Ideas 1+2). All layers are
UNSCORED and fully DERIVED from existing `best` data — no `recordResult`,
no new storage, no currencies (see the amended non-goals in GOAL.md).
Shared guardrails: rewards deterministic and effort-earned; informational
surprises, never announced contracts; nothing decays or resets; no
timers/streaks/leaderboards; celebration access never gates on perfection
(flair scales instead); the Prodigy test (more fun = more Spanish).
- **Empareja con Chispa (M18.1):** juice pass on the matching game —
  pick-lift/match-pop CSS (reduced-motion stripped), synthesized WebAudio
  chirps (`chirp()` in audio.js, gesture-created, sound-setting gated),
  up-only "N parejas" count, run celebrations only when they happen
  ("¡3 seguidas!" — no visible reset, ever). F1: the review queue's
  watering line (garden metaphor as invitation, never a backlog count).
- **El Nido de Lola (M18.2):** `#/nido` (module js/nido.js) — the nest
  grows from mastery: first star in a group = brizna, every star activity
  ≥1★ = ramita (NO perfection gate), 30/30 = flor upgrade; 🎧 9/9 = 🪶
  pluma (M19). Never empty slots or "X/20" counters — a mirror of growth,
  not a checklist. Semantic focusable list first, decorative procedural
  SVG scene aria-hidden, tap-to-hear nouns gated on `audioAvailable()`.
  Results screens fire tier-crossing ceremonies (upgrade-only, never
  re-fired; brizna/pluma stay quiet discoveries); home cards carry
  🌾/🪵/🌼/🪶 status glyphs.
- **El Vuelo de Lola (M18.3, rebuilt M21 "La Travesía"):** lazy module
  js/vuelo.js (idle-prefetched; offline degrade), offered on every
  star-track results screen ("¡Vuela con Lola!", always skippable). Six
  prompts sampled from the round's own verbs; anchored ≥64px cloud
  buttons (5 at 3★ — flair scales, access doesn't); NO failure state.
  A journey strip traverses Lola puff-by-puff to the nest (progress is
  physical; arrival is the landing). LISTEN-FIRST when audio can play
  (backend + sound on): the prompt is heard, not read, with an ABC toggle
  revealing the text (deaf/HoH equity hatch); text prompts otherwise.
  Atmosphere: parallax drift behind targets + a sky that warms toward
  sunset per `data-step` — all motion inside prefers-reduced-motion:
  no-preference; the reduced game is identical.
- **Testing flag:** `?m18demo=1` (querystring before the hash) forces the
  celebration surfaces with sample data and suppresses ALL progress
  writes — owner verification on production without grinding stars.
  Unlinked; pattern follows the retired `?redesign=1` gate.

### 4.3m Stretch constructions (⏭️🔄 Tiempos nuevos, M26 — unscored-first)
Two periphrastic constructions extend the tense set WITHOUT touching the
star grid: `ir a + infinitive` ("voy a hablar") and the present
progressive `estar + gerundio` ("estoy hablando"). Engine:
`STRETCH_TENSES`/`conjugateStretch`/`gerund` in js/conjugator.js, kept
SEPARATE from `TENSES` so no scored surface can sample them (test-locked;
STARS_PER_SET stays 30). The gerund derives -ir stem changes from the
existing `pret3` flags (RAE: the gerund shares the third-person-preterite
vowel), takes -yendo after vowel stems, and uses per-verb `ger` overrides
only for diciendo/viniendo/pudiendo (+ ir → yendo). Surfaces: set-screen
"Tiempos nuevos" cards (star-free) → Estudia chart + unscored Práctica
rebuild only; play routes reject stretch tenses. Audio: tap-to-hear
speaks person-prefixed phrases; affordances gate per-text via
`hasClip()`/TTS until the owner's `tools/generate-audio.mjs --stretch`
run exists (rule 1 — no silent buttons). Whether stretch joins the star
grid is a LATER owner decision recorded in GOAL M26.

### 4.3n Teacher mode (🍎 class packs + QR stations, M29)
`#/pack/<setId>`: one print flow per group — a QR station card
(committed SVGs in qr/, generated once by tools/generate-qr.mjs with the
vendored MIT encoder tools/vendor/qrcode-generator.cjs; links to the
live `/conjuga/#/set/<n>` since M31 B/C — cards printed earlier encode
`/#/set/<n>`, which the homepage shim forwards), five blank practice sheets (core + stretch tenses, M5
Nombre/Fecha headers, 2.4em write-in cells), and the five answer keys
at the back (tap-to-hear on screen under the standard audio gates).
`break-after: page` = one sheet per page; chrome and screen helpers hide
in print. Entry: a quiet "Para maestros" line on the set screen (not a
card on the kids' grid) + the about.html teacher section. No accounts:
each classroom device keeps its own localStorage progress.

### 4.4 Results & progression
- Score, star award (≥60% ★, ≥80% ★★, 100% ★★★), encouraging message
  (never shaming), review list of missed items (person + correct form + verb +
  tense), actions: retry / next mode / back to group.
- M18+: the results screen also hosts the flight invitation (4.3l) and
  nest tier-crossing ceremonies; both derived, neither affects scoring.
- Best score and stars persist per (group, tense, mode).

### 4.5 Non-functional
- **Visual system (M16 "Prado", FLIP 2026-07-09):** the app ships the Prado
  redesign as its default look — `css/tokens.css` + `css/redesign.css` layer
  over the structural `css/styles.css`, gated on `:root[data-redesign]` which
  the inline head loader now sets unconditionally (the `?redesign=1` preview
  trigger is retired). A ☰-menu theme selector offers Auto / Light / Dark with
  **Light as the default**; full token spec in [docs/DESIGN.md](DESIGN.md).
- **Accessibility:** WCAG-minded — ARIA live region for feedback, focus-visible
  styles, keyboard play, ≥44px targets, dark mode, prefers-reduced-motion.
- **Performance:** no network calls after load beyond lazy same-origin audio and §5.7's beacon; total payload < 100 KB GZIPPED — the wire-transfer measure (owner, 2026-07-08; ~37 KB at changeover).
- **Privacy:** no cookies, no third-party analytics, no PII; the only
  permitted request beyond same-origin assets is §5.7's identifier-free
  aggregate beacon.
- **Browser support:** evergreen browsers (ES2020 modules).

### 4.6 📚 Cuentos — reading-comprehension sibling app (M31, 2026-10-30)

Binding spec: [docs/CUENTOS.md](CUENTOS.md). Summary of what ships in
phase A:
- **Where:** `/cuentos/` — its own `index.html`, `cuentos/js/*`,
  `cuentos/css/cuentos.css`; shares the root `css/` tokens, `js/menu.js`
  (☰ + `el()`), `js/mascot.js` (Lola), `js/audio.js`, and the settings in
  `conjuga.v1`. Progress lives in **`cuentos.v1`** (`best` per
  `<story>.<nivel>.<activity>`, `reads` per `<story>.<nivel>`). Own payload
  budget: 150 KB gzip over `cuentos/**`.
- **Content:** 5 public-domain stories retold at 3 levels each
  (🌱 60–100 words/present · 🌳 130–190/past · 🌲 210–290), with a
  per-level glossary, key words, prediction stops (levels 2–3), and the
  question sets below. Data modules in `cuentos/js/data/<id>.js`, gated by
  `tests/cuentos-data.test.mjs`. Attribution on the story screen,
  `#/creditos`, and about.html.
- **Screens:** Biblioteca shelf → story screen (level picker + activities)
  → 📖 Lee (tap-word glossary, per-paragraph 🔊/🐢, read-along, prediction
  stops, links to every activity) → activity rounds → results; plus
  `#/informe` and `#/creditos`. Standard chrome everywhere (crumbs, ☰ with
  Pistas/Sonido/Tema/Borrar — no Vosotros — ℹ️ beside the heading, shared
  footer with NBPTS → NCSSFL-ACTFL → Common Core en Español).
- **Scoring tracks (rule 3):** ⭐ ❓ Preguntas · ✅ ¿Verdad o mentira? ·
  🧩 Ordena · 🔤 Palabras · 🗺️ Mapa (5 × 3 stars × 3 levels = 45 per
  story); 🎧 Escucha = badges only, renders only when `speakable()`;
  📖 Lee unscored. Feedback is informative: a miss shows the answer and
  highlights the evidence sentence.
- **Audio:** TTS fallback only until the owner's ElevenLabs run (phase D);
  `speakable(text) = ttsAvailable() || hasClip(text)` gates every control.
- **Deferred to owner-gated phases:** story clips (D), more stories (E).
  The site homepage (B) and the move of Conjuga to `/conjuga/` with a
  redirect shim for printed QR cards (C) shipped 2026-10-30 — see §4.7.

### 4.7 🏠 Site homepage (M31 B/C, 2026-10-30)
`/` (root `index.html`) is a static app chooser — no framework, no app
bundle: the shared Prado stylesheets + `css/home.css`, the shared ☰
drawer via `js/static-menu.js` (`data-root="."`; rows Inicio · Informe →
`conjuga/#/informe` · Conjuga · Cuentos · Descargas → `conjuga/#/descargas`
· Instalar · Acerca de · Documentación · Ajustes), and `js/home.js`, which
mounts Lola (decorative, `aria-hidden`) and fills each card's progress
line read-only from the apps' own keys: `conjuga.v1` `best[*].stars`
excluding `.listen`, `cuentos.v1` excluding `.escucha` (badges never count —
rule 3); 0 → "¡Empieza aquí! / Start here"; every read is try/catch-guarded.
Hero: h1 "DLIskills.com", "Dual-Language Immersion (DLI) Skills", Lola's
greeting "¿Qué practicamos hoy?". Two whole-card links (≥44px, visible
focus ring): 🦉 Conjuga → `conjuga/`, 📚 Cuentos → `cuentos/`; a "Para
maestros y familias" line links about.html and docs/. Footer = Conjuga's
footer markup minus the in-app controls (site name, Acerca de ·
Documentación, NBPTS → NCSSFL-ACTFL, A1/A2 credits; no Common Core — that
citation is Cuentos-only). No ℹ️ (rule 5: none on home screens). The
redirect shim (§5.3) is the FIRST script in `<head>`. Conjuga's own home
line "part of DLIskills.com · Inicio / Site home" links back to `../`, and
Conjuga's ☰ gains "DLIskills · Inicio / Site home" and "Cuentos / Stories".
Analytics: the homepage sends page `site`, Cuentos sends `cuentos-*` pages;
Conjuga's names are unchanged; the Worker allowlist/dashboard update needs
an owner redeploy (server/README.md).

### 4.8 🔢 Calcula — multiplication facts in Spanish (M32, 2026-12-01)

Binding spec: [docs/CALCULA.md](CALCULA.md). Third app at `/calcula/`,
sharing the site chrome, Lola, audio, tokens and settings like Cuentos;
progress in `calcula.v1`. Learners pick a table (0–12); activities:
📖 Estudia (13-row table with Spanish phrases, dot arrays, strategy card,
chant), 🃏 Tarjetas (Leitner, Dilo en voz alta, 3-way self-rating),
✅ Elige / ✏️ Escribe / 🔤 En palabras (⭐, 9 per table), 🎧 Escucha
(badges), 🔁 Repasa (due facts), ⏱️ Contrarreloj (multi-table, 1–5 min or
Modo calma, accuracy-first meet-or-beat results, Corrige tus errores —
never stars), 🗺️ Mapa (13×13 fluency chart), Informe. A pure Spanish
number-words engine (`numeros.js`, hand-verified 0–144) and a
division-ready operation registry (`facts.js`). Homepage card, ☰ rows in
every app, about.html section, beacon pages `calcula-*` (Worker redeploy
needed, as for M31 F).

## 5. Technical design

### 5.1 Conjugation engine (js/conjugator.js)
Regular paradigms are computed from the infinitive; irregular behavior is
declared per verb (js/verbs.js) via flags:

- `pres` / `pret` / `imp` — full 6-form overrides (ser, estar, ir, ver, dar, oír, hacer-preterite)
- `presYo` — irregular yo (tengo, hago, salgo, sé, …)
- `presStem` — boot stem change `e>ie | o>ue | u>ue | e>i` (persons yo/tú/él/ellos)
- `pretStem` — strong preterite stem (tuv, dij, quis, …) with unstressed endings; j-stems take -eron
- `pret3` — -ir third-person vowel change `e>i | o>u` (pidió, murió)

Automatic orthography (no flags needed): -car/-gar/-zar → -qué/-gué/-cé (yo
preterite); vowel-stem -er/-ir → y-insertion with accented weak endings (leyó,
cayó, oyó) excluding silent-u digraphs (seguir); -guir → -go, -ger/-gir → -jo,
vowel+-cer/-cir → -zco (yo present).

### 5.2 Testing (tests/conjugator.test.mjs)
35 Node-test cases: the top-10 verbs fully verified in all 3 tenses; one test
per irregularity class; structural invariants (exactly 100 unique verbs, ranks
1-100, 20×5 sets, every form matches `^[a-záéíóúñü]+$`). Expected values
hand-verified against RAE conjugation tables.

### 5.3 State & routing
Site layout (M31 B/C, 2026-10-30): `/` is the static site homepage (§4.7),
Conjuga lives at `/conjuga/`, Cuentos at `/cuentos/`. Conjuga uses hash
routing (`/conjuga/#/set/3`, `#/study/3/present`, `#/play/3/present/choice`) —
back button works, no server config needed on Pages. **Legacy links:** the
first `<script>` in the root `index.html` forwards any `/#/<route>` (and
any later in-page `#/…` hashchange) to `conjuga/` + `location.search` +
hash via `location.replace` — printed QR station cards
(`https://dliskills.com/#/set/N`), bookmarks and `/?m18demo=1#/…` keep
working; plain `/` never redirects. App pages resolve site-level assets
one level up (`../css/`, `../js/`, `../audio/`, `../sw.js`). Selected tense is kept in
sessionStorage; mastery in localStorage under versioned key `conjuga.v1`.

### 5.4 Deployment
GitHub Actions workflow publishes the repository root to GitHub Pages on push
to `main` (and manually via workflow_dispatch). No build step. The root
`index.html` is the site homepage; `conjuga/index.html` and
`cuentos/index.html` are the app shells (Pages serves `dir/` → `dir/index.html`).

### 5.5 PWA/offline (M25 — designed and SHIPPED 2026-07-19, iterations M25.1-M25.4)
Hand-written `sw.js` (no build step, ever — Workbox excluded): NETWORK-FIRST
with cache fallback for the entire ~59 KB gz shell (freshness beats speed on
a no-hash site; stale-while-revalidate risks version skew between unhashed
JS modules), a hand-bumped `VERSION` constant naming the shell cache,
`skipWaiting()+clients.claim()`. CACHE-FIRST only for named per-group audio
caches (`audio-g01`…`audio-g20`, ~2 MB each; full corpus 39.4 MB) populated
exclusively by the Descargas UI (sequential fetch+cache.put with progress,
per-group delete, `navigator.storage.estimate()` readout, `persist()` on
first download, iOS eviction warning). Navigation fallback serves cached
shell with `ignoreSearch: true` ONLY when offline — per app since M31 B/C:
`/conjuga/…` → `conjuga/index.html`, `/cuentos/…` → `cuentos/index.html`,
anything else → the homepage `index.html` (whose shim forwards legacy
`/#/…` links) — `?m18demo=1` and
all querystrings pass through untouched online. SW registration is gated on
`!navigator.webdriver && !sessionStorage.getItem("conjuga.noSW")` so the e2e
harness's manifest-204 stubs stay deterministic; one dedicated e2e block
registers, asserts, unregisters. `manifest.webmanifest` + real icon files
(192/512 + maskable) generated once by a repo tool script. Precaching
`audio/manifest.json` makes 🎧 Escucha fully offline for downloaded groups
(closes the M19-documented offline+voiceless gap).
**M31 B/C (2026-10-30):** both apps register `../sw.js`, so the worker's
scope stays the whole origin; `VERSION` → `shell-v6` precaches the
homepage (`index.html`, `css/home.css`, `js/home.js`) plus `conjuga/` and
`conjuga/index.html`. The manifest is now SITE-level (`name` "DLI Skills —
Conjuga · Cuentos", `short_name` "DLIskills", `start_url`/`scope` "." =
the homepage) with `id: "./"` unchanged so existing installs keep their
identity. Descargas cache keys are unchanged (`/audio/clips/…`; the app
passes `../audio/` as the clip base), so pre-move downloads stay valid.

### 5.6 Forward design — anonymous sync (M27, planned 2026-07-19)
No accounts, no identities, no PII. Device A `POST`s the localStorage blob
(full profile ≈ 21 KB; zero personal information by construction) and gets a
4-word kid-friendly Spanish code (1,024-word list → 40 bits entropy). Device
B redeems (`GET`), merges CLIENT-SIDE per-key max — the same semantics
`recordResult` already uses (best score/stars/plays maxima), so merge is
conflict-free — then `PUT`s the merged superset. Server (Cloudflare Worker +
D1/SQLite, source in-repo under `server/`, deployed only by the owner via
wrangler) stores `sha256(code)`, blob (64 KB cap, schema-validated), and
`updated_at` ONLY — IPs are never written. Rate limit ~10 redeems/min/IP;
codes expire 180 days after last write (owner-tunable). Loops develop and
e2e against a stubbed endpoint; no secrets in CI. Adult email-OTP is a
deferred phase-2 note; Google/Apple OAuth rejected (child account minimums,
shared classroom devices). BLOCKED until the owner signs the privacy
amendment described in GOAL.md M27.

### 5.7 Aggregate analytics beacon (M28 — SHIPPED 2026-07-19, live at api.dliskills.com (Workers Custom Domain; workers.dev fallback))
Standalone in-repo Cloudflare Worker (`server/worker.js`; if M27 ever
unpauses, its sync endpoints join this Worker). `POST /beacon` (text/plain
JSON via sendBeacon — no preflight) increments `(UTC date, page, event)`
counters in D1. **Events (final):** `view` on every screen render (pages:
Conjuga — home, set, study, practica, play, contrast, report, nido,
descargas, pack; site homepage — `site`; Cuentos — cuentos-home,
cuentos-story, cuentos-lee, cuentos-juego, cuentos-report,
cuentos-creditos; M31 2026-10-30 — Conjuga's names are route screens,
not URL paths, so the /conjuga/ move keeps the historical series
intact; the dashboard rolls views up per app from the name prefix),
`dl` on a completed Descargas group download, `install` on opening
the install panel. **Anonymous uniques (owner-approved 2026-07-19, both
windows):** per view the Worker stores sha256(salt+ip+ua)-truncated
tokens under independent DAILY and MONTHLY rotating salts kept in D1 and
destroyed on rotation — DAU/MAU without any reversible or cross-window
identifier; raw IP/UA are transient in memory and unit tests sweep SQL
parameters to prove they never persist. No per-IP rate limiting (would
require storing IPs); no third-party script; notice-disclosure satisfied
by the amended about.html text. Client `js/beacon.js` no-ops on
localhost/127.*, webdriver, `conjuga.noSW`, and Global Privacy Control.
`GET /aggregates` public JSON; `GET /` = owner dashboard on the Worker.
Accepted trade-off: no bot filtering — order-of-magnitude signal only.
Sessions/visit-duration deliberately NOT tracked (would require activity
trails). True all-time uniques impossible by design (no persistent IDs).

## 6. Validation performed

v0.1:
- `npm test`: 35/35 passing.
- Playwright end-to-end drive of every screen: home (20 groups), group screen,
  study tables (soy/fui/era spot checks), full 10-question Elige round,
  Escribe correct-answer + accent-retry flows, full Empareja solve (6/6),
  results + star persistence, about page — zero console errors.

v0.2 (contrast mode, TTS, review queue, printables):
- `npm test`: 40/40 (adds contrast-generator invariants, the
  preterite≠imperfect check across all 600 past forms, review-interval logic).
- Playwright: full 10/10 contrast round via cue→tense solving; review queue
  appears when a stored result is backdated 8 days, links into the game, and
  is absent for fresh sessions; report renders 20 rows with correct star math;
  print media hides nav; TTS fallback (no voice → no controls) and stubbed-
  voice path ("yo soy" spoken; mute stops speech) — zero console errors.

## 7. Out of scope (roadmap)

Sentence-context items (M2); story-retell beyond Cuentos' sequencing/map activities;
listening-comprehension mode (hear → pick/type); more tenses (perífrasis
ir a + inf., present progressive); other program languages (the engine/data
split was designed to generalize); cross-student teacher dashboards (requires
accounts — excluded by the privacy design; the printable report is the
substitute).
