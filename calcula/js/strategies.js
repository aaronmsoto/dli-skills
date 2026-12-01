/**
 * Calcula — per-table strategy cards (docs/CALCULA.md §3, §7 Estudia).
 * Data only. Spanish-first `es`, short English `en` (each ≤ 90 chars),
 * a worked-example `tip`, and `derive(b)` — the strategy written as
 * arithmetic, so tests/calcula-facts.test.mjs can PROVE each strategy
 * gives t × b for every b in 0..12 (derived-fact strategies: doubles,
 * ×5 as half of ×10, ×9 = ×10 − n, etc. — Baroody; Woodward 2006).
 *
 * Copy rule (UX audit CW-1, 2026-12-01): every `es`/`en` line names the
 * operations derive(b) performs, explicitly — "suma el número otra vez",
 * never the ambiguous "y uno más" (a novice reads "+1" and gets 3 × 4 = 9).
 * The test suite checks each line against a per-table phrase map.
 */
export const STRATEGIES = Object.freeze([
  { es: "Cualquier número por cero es cero.", en: "Any number times zero is zero.",
    tip: "0 × 7 = 0", derive: () => 0 },
  { es: "Por uno, el número no cambia.", en: "Times one, the number stays the same.",
    tip: "1 × 8 = 8", derive: (b) => b },
  { es: "Por dos es el doble: suma el número a sí mismo.", en: "Times two is a double: add the number to itself.",
    tip: "2 × 7 = 7 + 7 = 14", derive: (b) => b + b },
  { es: "Por tres: el doble y suma el número otra vez.", en: "Times three: double it, then add the number once more.",
    tip: "3 × 6: 6 + 6 = 12, 12 + 6 = 18", derive: (b) => (b + b) + b },
  { es: "Por cuatro: el doble del doble.", en: "Times four: double, then double again.",
    tip: "4 × 6: 6 + 6 = 12, 12 + 12 = 24", derive: (b) => { const d = b + b; return d + d; } },
  { es: "Por cinco: la mitad de por diez. Termina en 0 o en 5.", en: "Times five: half of times ten. It ends in 0 or 5.",
    tip: "5 × 8: 10 × 8 = 80, la mitad es 40", derive: (b) => (10 * b) / 2 },
  { es: "Por seis: por cinco y suma el número otra vez.", en: "Times six: times five, then add the number once more.",
    tip: "6 × 7: 5 × 7 = 35, 35 + 7 = 42", derive: (b) => 5 * b + b },
  { es: "Por siete: por cinco y suma otra vez el doble del número.", en: "Times seven: times five, then add double the number.",
    tip: "7 × 8: 5 × 8 = 40, 2 × 8 = 16, 40 + 16 = 56", derive: (b) => 5 * b + 2 * b },
  { es: "Por ocho: el doble del doble del doble.", en: "Times eight: double, double again, and double once more.",
    tip: "8 × 3: 3 + 3 = 6, 6 + 6 = 12, 12 + 12 = 24", derive: (b) => { const d = b + b; const q = d + d; return q + q; } },
  { es: "Por nueve: por diez y resta el número una vez.", en: "Times nine: times ten, then take away the number once.",
    tip: "9 × 7: 10 × 7 = 70, 70 − 7 = 63. De 9 × 1 a 9 × 10, las cifras suman 9.",
    derive: (b) => 10 * b - b },
  { es: "Por diez: escribe un cero al final del número.", en: "Times ten: write a zero at the end of the number.",
    tip: "10 × 6 = 60", derive: (b) => Number(`${b}0`) },
  { es: "Por once (hasta 9): el número se repite: 11 × 3 = 33.", en: "Times eleven (up to 9): the digit repeats: 11 × 3 = 33.",
    tip: "Después: por diez y suma el número otra vez. 11 × 12: 120 + 12 = 132",
    derive: (b) => (b <= 9 ? Number(`${b}${b}`) : 10 * b + b) },
  { es: "Por doce: por diez y suma otra vez el doble del número.", en: "Times twelve: times ten, then add double the number.",
    tip: "12 × 4: 10 × 4 = 40, 2 × 4 = 8, 40 + 8 = 48", derive: (b) => 10 * b + 2 * b },
].map(Object.freeze));

/**
 * Commutativity callout for fact a × b, shown only when it helps: a ≠ b
 * and the swapped fact b × a lives in a SMALLER (easier, usually already
 * studied) table, i.e. b < a. Returns { es, en } or null.
 * commutativeHint(4, 3) → "Ya sabes 3 × 4 = 12: ¡es lo mismo que 4 × 3!"
 * ×0 reads plainly (audit CW-18): commutativeHint(3, 0) → "Es lo mismo que 0 × 3."
 */
export function commutativeHint(a, b) {
  if (!(Number.isInteger(a) && Number.isInteger(b)) || a === b || b > a) return null;
  if (b === 0) return { es: `Es lo mismo que 0 × ${a}.`, en: `Same as 0 × ${a}.` };
  const p = a * b;
  return {
    es: `Ya sabes ${b} × ${a} = ${p}: ¡es lo mismo que ${a} × ${b}!`,
    en: `You already know ${b} × ${a} = ${p}: ${a} × ${b} is the same!`,
  };
}

// ------------------------------------------------------------ per-fact worked hint

const OPS = { "×": (x, y) => x * y, "+": (x, y) => x + y, "−": (x, y) => x - y, "÷": (x, y) => x / y };
const step = (x, op, y) => ({ x, op, y, r: OPS[op](x, y) });

/**
 * The table strategy of `t`, instantiated for `b`, as arithmetic steps
 * plus a short Spanish/English lead naming the operations. Tables 0, 1, 10
 * (and 11 up to 9) are rules, handled in factHint before this is reached.
 */
function worked(t, b) {
  const d = b + b;
  switch (t) {
    case 2: return { es: `el doble de ${b}`, en: `double ${b}`, steps: [step(b, "+", b)] };
    case 3: return { es: `el doble de ${b} y suma ${b} otra vez`, en: `double ${b}, then add ${b} once more`,
      steps: [step(b, "+", b), step(d, "+", b)] };
    case 4: return { es: `el doble de ${b} y otra vez el doble`, en: `double ${b}, then double again`,
      steps: [step(b, "+", b), step(d, "+", d)] };
    case 5: return { es: `la mitad de 10 × ${b}`, en: `half of 10 × ${b}`,
      steps: [step(10, "×", b), step(10 * b, "÷", 2)] };
    case 6: return { es: `5 × ${b} y suma ${b} otra vez`, en: `5 × ${b}, then add ${b} once more`,
      steps: [step(5, "×", b), step(5 * b, "+", b)] };
    case 7: return { es: `5 × ${b} y suma otra vez 2 × ${b}`, en: `5 × ${b}, then add 2 × ${b}`,
      steps: [step(5, "×", b), step(2, "×", b), step(5 * b, "+", 2 * b)] };
    case 8: return { es: `el doble del doble del doble de ${b}`, en: `double ${b} three times`,
      steps: [step(b, "+", b), step(d, "+", d), step(2 * d, "+", 2 * d)] };
    case 9: return { es: `10 × ${b} y resta ${b}`, en: `10 × ${b}, then take away ${b}`,
      steps: [step(10, "×", b), step(10 * b, "−", b)] };
    case 11: return { es: `10 × ${b} y suma ${b} otra vez`, en: `10 × ${b}, then add ${b} once more`,
      steps: [step(10, "×", b), step(10 * b, "+", b)] };
    case 12: return { es: `10 × ${b} y suma otra vez 2 × ${b}`, en: `10 × ${b}, then add 2 × ${b}`,
      steps: [step(10, "×", b), step(2, "×", b), step(10 * b, "+", 2 * b)] };
    default: return null;
  }
}

/**
 * Per-fact worked hint (audit CW-5/CW-6) for a mul fact { a, b, answer }:
 * the most useful RULE first (×0, ×1, ×10, ×11 with b ≤ 9 — they work
 * either way round), else table a's strategy instantiated for b, e.g.
 *   factHint(3 × 8) → { es: "3 × 8: el doble de 8 y suma 8 otra vez: 8 + 8 = 16, 16 + 8 = 24",
 *                       en: "double 8, then add 8 once more", steps: [...], rule }
 * `reveal: false` (💡 Pista, before answering) replaces the FINAL result
 * with "?" so the hint scaffolds without giving the answer away.
 * Returns { es, en, steps, rule } — `steps` [{ x, op, y, r }] are the
 * arithmetic the text shows (unit-tested true for all 169 facts).
 */
export function factHint(fact, { reveal = true } = {}) {
  const { a, b } = fact;
  const p = a * b;
  const head = `${a} × ${b}`;
  const ans = reveal ? String(p) : "?";
  if (a === 0 || b === 0) {
    return { rule: "zero", steps: [], es: `${head} = ${ans}: cualquier número por cero es cero.`, en: "Any number times zero is zero." };
  }
  if (a === 1 || b === 1) {
    const n = a === 1 ? b : a;
    return { rule: "one", steps: [], es: `${head} = ${ans}: por uno, el ${n} no cambia.`, en: `Times one, ${n} stays the same.` };
  }
  if (a === 10 || b === 10) {
    const n = a === 10 ? b : a;
    return { rule: "ten", steps: [], es: `${head} = ${ans}: escribe un cero al final del ${n}.`, en: `Times ten: write a zero after ${n}.` };
  }
  if ((a === 11 && b <= 9) || (b === 11 && a <= 9)) {
    const n = a === 11 ? b : a;
    return { rule: "eleven", steps: [], es: `${head} = ${ans}: por once, el ${n} se repite.`, en: `Times eleven: the ${n} repeats.` };
  }
  const w = worked(a, b);
  const shown = w.steps.map((s, i) => `${s.x} ${s.op} ${s.y} = ${!reveal && i === w.steps.length - 1 ? "?" : s.r}`);
  return { rule: null, steps: w.steps, es: `${head}: ${w.es}: ${shown.join(", ")}`, en: w.en };
}
