# Calcula — Nielsen heuristics audit (pre-owner-review, 2026-12-01)

Method: `nielsen-heuristics-audit` skill; real app in Playwright/Chromium
at 900×900, 360×740 touch, dark mode; voiceless and stubbed es-MX voice;
app clock skew for timed runs. Personas: P1 3rd grader (strong English
reader, beginning Spanish, classroom iPad/Chromebook); P2 DLI teacher
running stations. Totals: 0 catastrophic · 3 major · 9 minor · 5 cosmetic.

## Severity 3
- **NH-1 · H1/H2 · Same-day repetition marks a table "dominado".** Elige →
  Escribe → En palabras in one sitting moves facts box 0→2→3→4 (all 🌳 on
  Tabla, Mapa, Inicio, Informe); box 4 is then not due for 7 days. Fix:
  promote at most once per day (classic Leitner: only when due or new);
  misses still drop at once; optional: fluent requires ≥2 different days.
- **NH-2 · H2/H9 · Expired run headline counts unanswered items** ("3 de 39
  bien · 8%"; a 0-answered hidden-clock run shows 🏆 ¡Tu mejor marca!).
  Fix: accuracy over answered ("3 de 5 bien · 60%") + neutral line
  "Respondiste 5 de 39 en 3:00 · ⏳ 34 sin tiempo"; no 🏆/best/history when
  0 answered, with a kind Modo calma suggestion.
- **NH-3 · H5/H8 · Contrarreloj setup opens with no table and a disabled
  ¡Empezar! far below the fold** (y≈1148 at 360px). Fix: preselect last
  played / first played Ruta table / 2; inline hint by the Tablas heading;
  aria-disabled start that scrolls to the chips; sticky start row ≤480px.

## Severity 2
- **NH-4** Miss (1 s) and ✓ (0.35 s) flashes run on the clock → pause the
  clock during feedback; say so in ℹ️.
- **NH-5** Leaving a run discards it silently; Modo calma can't finish
  early → "🏁 Terminar" + leave-confirm dialog.
- **NH-6** Progress denominator grows after a miss (1/13 → 1/14) → keep
  "de 13", show retries as a separate "↺ +1 para practicar" chip.
- **NH-7** Mapa copy promises 91 facts but colours 169 directionally →
  mirror mastery (better of a×b, b×a) with a 🔄 marker + aria text.
- **NH-8** 13×13 Mapa at 360px shows only columns 0–5, no scroll cue →
  sticky row/col headers, right-edge fade, "👉 Desliza para ver más".
- **NH-9** Contrarreloj/Mapa entries sit under 13 table cards on phones →
  compact entry row under the hero, or denser cards.
- **NH-10** Estudia's practice row has 7 equally loud primary buttons →
  next step primary, others secondary, Contrarreloj dashed.
- **NH-11** Informe lacks "facts to practise"; shows 🎧 0/39 voiceless →
  add top-12 weak facts; hide badges when no audio and none earned.
- **NH-12** Borrar one tap away in every footer → teacher line in the
  Informe ℹ️ (footer kept per owner layout).

## Severity 1
- **NH-13** Tarjetas back "squished" in e2e = mid-animation capture of a
  rotateX flip (not a CSS bug); card height jumps; 360px rating pills →
  wait for animationend in e2e; opacity/translate reveal; pill radius.
- **NH-14** Card back dense on phones → tip behind a 💡 disclosure ≤480px.
- **NH-15** Escucha kicker clipped by ℹ️ at 360px → padding-right 44px.
- **NH-16** Keyboard hint chips (1–4, Espacio) on touch → hide on coarse pointers.
- **NH-17** First-run chart mostly empty → text line until 2 runs exist.

## Works well
Corrective feedback with Spanish echo, fact-specific 💡 and "Esta vuelve
al final"; timed guardrails (opt-in, ⭐ independent of the clock, Modo
calma, bar never red, study nudge, Corrige tus errores); chant with
highlight and words under skip counts; Dilo en voz alta + 3-way rating;
non-colour mastery cues; Borrar dialog; Contrarreloj de esta tabla
preselect; keypad + keyboard parity; dark mode; standard chrome.

## Verdict
No blockers; fix NH-1–NH-3 before owner sign-off, bundle NH-4/NH-5 with
NH-2 (same code), the rest are polish.
