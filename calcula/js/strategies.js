/**
 * Calcula — per-table strategy cards (docs/CALCULA.md §3, §7 Estudia).
 * Data only. Spanish-first `es`, short English `en` (each ≤ 90 chars),
 * a worked-example `tip`, and `derive(b)` — the strategy written as
 * arithmetic, so tests/calcula-facts.test.mjs can PROVE each strategy
 * gives t × b for every b in 0..12 (derived-fact strategies: doubles,
 * ×5 as half of ×10, ×9 = ×10 − n, etc. — Baroody; Woodward 2006).
 */
export const STRATEGIES = Object.freeze([
  { es: "Cualquier número por cero es cero.", en: "Any number times zero is zero.",
    tip: "0 × 7 = 0", derive: () => 0 },
  { es: "Por uno, el número no cambia.", en: "Times one, the number stays the same.",
    tip: "1 × 8 = 8", derive: (b) => b },
  { es: "Por dos es el doble: suma el número dos veces.", en: "Times two is a double: add the number to itself.",
    tip: "2 × 7 = 7 + 7 = 14", derive: (b) => b + b },
  { es: "Por tres: el doble y uno más.", en: "Times three: double it, then add one more group.",
    tip: "3 × 6: 6 + 6 = 12, 12 + 6 = 18", derive: (b) => (b + b) + b },
  { es: "Por cuatro: el doble del doble.", en: "Times four: double, then double again.",
    tip: "4 × 6: 6 + 6 = 12, 12 + 12 = 24", derive: (b) => { const d = b + b; return d + d; } },
  { es: "Por cinco: la mitad de por diez. Termina en 0 o en 5.", en: "Times five: half of times ten. It ends in 0 or 5.",
    tip: "5 × 8: 10 × 8 = 80, la mitad es 40", derive: (b) => (10 * b) / 2 },
  { es: "Por seis: por cinco y uno más.", en: "Times six: times five, plus one more group.",
    tip: "6 × 7: 5 × 7 = 35, 35 + 7 = 42", derive: (b) => 5 * b + b },
  { es: "Por siete: por cinco más por dos.", en: "Times seven: times five plus times two.",
    tip: "7 × 8: 5 × 8 = 40, 2 × 8 = 16, 40 + 16 = 56", derive: (b) => 5 * b + 2 * b },
  { es: "Por ocho: el doble del doble del doble.", en: "Times eight: double, double, and double again.",
    tip: "8 × 3: 3 + 3 = 6, 6 + 6 = 12, 12 + 12 = 24", derive: (b) => { const d = b + b; const q = d + d; return q + q; } },
  { es: "Por nueve: por diez y quita el número.", en: "Times nine: times ten, then take away the number.",
    tip: "9 × 7: 10 × 7 = 70, 70 − 7 = 63. De 9 × 1 a 9 × 10, las cifras suman 9.",
    derive: (b) => 10 * b - b },
  { es: "Por diez: agrega un cero.", en: "Times ten: add a zero at the end.",
    tip: "10 × 6 = 60", derive: (b) => Number(`${b}0`) },
  { es: "Por once (hasta 9): el número se repite: 11 × 3 = 33.", en: "Times eleven (up to 9): the digit repeats: 11 × 3 = 33.",
    tip: "Después: por diez más el número. 11 × 12: 120 + 12 = 132",
    derive: (b) => (b <= 9 ? Number(`${b}${b}`) : 10 * b + b) },
  { es: "Por doce: por diez más por dos.", en: "Times twelve: times ten plus times two.",
    tip: "12 × 4: 10 × 4 = 40, 2 × 4 = 8, 40 + 8 = 48", derive: (b) => 10 * b + 2 * b },
].map(Object.freeze));

/**
 * Commutativity callout for fact a × b, shown only when it helps: a ≠ b
 * and the swapped fact b × a lives in a SMALLER (easier, usually already
 * studied) table, i.e. b < a. Returns { es, en } or null.
 * commutativeHint(4, 3) → "Ya sabes 3 × 4 = 12: ¡es lo mismo que 4 × 3!"
 */
export function commutativeHint(a, b) {
  if (!(Number.isInteger(a) && Number.isInteger(b)) || a === b || b > a) return null;
  const p = a * b;
  return {
    es: `Ya sabes ${b} × ${a} = ${p}: ¡es lo mismo que ${a} × ${b}!`,
    en: `You already know ${b} × ${a} = ${p}: ${a} × ${b} is the same!`,
  };
}
