# Calcula — cognitive walkthrough (pre-owner-review, 2026-12-01)

Method: `cognitive-walkthrough` skill; real app at `d877327`, Chromium,
360×740 touch primary + 1024×768 keyboard; voiceless and stubbed voice;
clock via `window.__calculaNow`; next-day via backdated `at`. Personas:
"Sofía" (8, 3rd-grade DLI, knows 2/5/10s, shaky on 3/4s, slow Spanish
reader, no adult) and "Mr. G" (DLI teacher, 3-minute rotations).
Estimated solo success T1–T6 ≈ 80–85 %; Contrarreloj ≈ 60 % before fixes.

## Prioritized issues
- **CW-1 High (content accuracy)** Strategy copy for 3 and 6 reads as "+1"
  in Spanish ("el doble y uno más", "por cinco y uno más") → a novice
  computes 3×4 = 9. Fix: "Por tres: el doble y suma el número otra vez." /
  "Por seis: por cinco y suma el número otra vez."; test es text vs derive.
- **CW-2 High** Contrarreloj time bar looks identical to the progress bar
  but shrinks → distinct amber style, ⏱️ icon, visible "Tiempo / Time".
- **CW-3 High** Setup start button at y≈1293 (360px), 25 Tabs by keyboard
  → sticky summary + ▶️ ¡Empezar! bar; Enter starts.
- **CW-4 Med** No Modo calma path after a stressful run; expired headline
  "5 de 26 · 19%" → "¡Contestaste 6! 5 bien ✓" + "🌿 Prueba sin reloj".
- **CW-5 Med** Hints give the table rule, not the fact → per-fact worked
  line from `derive` ("3 × 8: 8 + 8 = 16, 16 + 8 = 24") in feedback, Pista,
  card back, Corrige; optional tinted matrix rows.
- **CW-6 Med (bug)** Corrige tus errores uses `strategyCard(f.a)` (4×0 →
  "doble del doble") → use `factTip(f)`; show "Antes escribiste 1".
- **CW-7 Med** No "Sigue aquí"; "¡Empieza aquí!" pulls to ×0; "11/13
  aprendidos" counts growing facts → keep-going card; honest label.
- **CW-8 Med** Escribe at 360 leaves the page scrolled (progress hidden)
  → scroll the header back into view on each item.
- **CW-9 Med** Study nudge ignores Estudia visits → record an unscored
  Estudia visit and count it.
- **CW-10 Med** Informe lacks "Datos difíciles"; Informe hard to find →
  trouble-facts section + 📄 Informe card on Inicio.
- **CW-11 Low** Printed cards shuffled, no Nombre line, print hidden in
  Tarjetas → ordered sheet, Nombre, print entry on Tabla, rename Estudia's.
- **CW-12 Low** "Todavía no" on the last card repeats at once; counters
  grow (13/13 → 15/15) → spacing ≥3 cards; "13 + 1 ↺".
- **CW-13 Low** "✅ Opciones" chip looks selected → 🔢 Opciones.
- **CW-14 Low** Results actions below the fold at 360 → primary next
  under the stars / smaller Lola.
- **CW-15 Low** Tappable-looking chips (Tabla facts, skip counts) do
  nothing → make them tap-to-hear / links, or flatten.
- **CW-16 Low** Mapa commutative mismatch (same as NH-7).
- **CW-17 Low** Weak 1px focus on secondary buttons; focus to h1 on route
  change; hide "Espacio" kbd on touch.
- **CW-18 Low** Estudia commutative note hard-codes "× 4" (4s show "4 × 4
  = 4 × 4"); "Ya sabes 0 × 3" wording; Palabras kicker under ℹ️ at 360;
  Números en palabras is buried in ☰ › Ajustes.

## Works well
Corrective feedback ("escribiste 11", Spanish echo, 🔊, "Esta vuelve al
final"); understanding-first study (matrix, skip-count words, chant;
clean voiceless degradation); clear next-step chaining; Contrarreloj
guardrails; teacher tools (cut-and-fold print, Mapa, adult-only
Datos/min, scoped Borrar, full keyboard play).
