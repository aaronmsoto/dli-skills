/**
 * Calcula — PURE Spanish number-words engine (docs/CALCULA.md §6).
 * No DOM, no storage. Golden rule 1 applies: every form is hand-verified
 * in tests/calcula-numeros.test.mjs (0–144 exhaustively, spot checks to 1000).
 *
 * RAE norms: numbers are read as STANDALONE cardinals, so the app always
 * says "uno" / "veintiuno" / "treinta y uno" (never the apocopated "un",
 * which only precedes a noun). 16–29 are written as one word with the
 * required accents (dieciséis, veintidós, veintitrés, veintiséis);
 * from 31 on "y" joins tens and units; 100 is "cien" but 101–199 use
 * "ciento"; 500/700/900 are quinientos/setecientos/novecientos.
 */

// 0–29: single words (RAE: the one-word spellings 16–19 and 21–29).
const BASE = [
  "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** Spanish operator words (single source for the op registry in facts.js). */
export const OP_WORDS = Object.freeze({ mul: "por", div: "entre", add: "más", sub: "menos" });
/** Display symbols per operation. */
export const OP_SYMBOLS = Object.freeze({ mul: "×", div: "÷", add: "+", sub: "−" });
/** The equality phrase used in every spoken/written fact. */
export const IGUAL = "es igual a";

/** Spanish cardinal word for an integer 0–1000 (standalone form: "uno"). */
export function palabra(n) {
  if (!Number.isInteger(n) || n < 0 || n > 1000) {
    throw new RangeError(`palabra(): expected an integer 0–1000, got ${n}`);
  }
  if (n === 1000) return "mil";
  if (n === 100) return "cien";
  if (n < 30) return BASE[n];
  if (n < 100) {
    const u = n % 10;
    return u === 0 ? TENS[n / 10] : `${TENS[Math.floor(n / 10)]} y ${BASE[u]}`;
  }
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return rest === 0 ? HUNDREDS[h] : `${HUNDREDS[h]} ${palabra(rest)}`;
}

function parts(fact) {
  const word = OP_WORDS[fact?.op];
  if (!word) throw new Error(`unknown op: ${fact?.op}`);
  return { word, symbol: OP_SYMBOLS[fact.op] };
}

/** Operands in words: "tres por cuatro" (the "Números en palabras" prompt). */
export function expresion(fact) {
  const { word } = parts(fact);
  return `${palabra(fact.a)} ${word} ${palabra(fact.b)}`;
}

/** Full sentence: "tres por cuatro es igual a doce". */
export function frase(fact) {
  return `${expresion(fact)} ${IGUAL} ${palabra(fact.answer)}`;
}

/** Spoken question: "¿Cuánto es tres por cuatro?". */
export function pregunta(fact) {
  return `¿Cuánto es ${expresion(fact)}?`;
}

/** Numeral prompt: "3 × 4". */
export function numeral(fact) {
  const { symbol } = parts(fact);
  return `${fact.a} ${symbol} ${fact.b}`;
}

/** Numeral equation: "3 × 4 = 12". */
export function ecuacion(fact) {
  return `${numeral(fact)} = ${fact.answer}`;
}

/** Feedback/answer echo line: "3 × 4 = 12 · tres por cuatro es igual a doce". */
export function eco(fact) {
  return `${ecuacion(fact)} · ${frase(fact)}`;
}
