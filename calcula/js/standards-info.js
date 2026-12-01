/**
 * Calcula — single source of truth for the per-screen ℹ️ standards panels
 * (mirrors cuentos/js/standards-info.js). Keys are unit-tested
 * (tests/calcula-standards.test.mjs).
 *
 * Shape: kid = one short Spanish-first line a learner can read;
 * en = concise English mapping for parents/teachers; cites = references.
 * Calcula framing (docs/CALCULA.md §10): NBPTS ECYA-WL + NCSSFL-ACTFL
 * Can-Dos, plus grade-3 Common Core Mathematics (3.OA) for Calcula only.
 */
const OA1 = "CCSS Math 3.OA.A.1 (products as equal groups and arrays)";
const OA5 = "CCSS Math 3.OA.B.5 (properties: commutative, ×0, ×1)";
const OA7 = "CCSS Math 3.OA.C.7 (fluency: know products from memory)";

export const STANDARDS_INFO = {
  estudia: {
    kid: "Mira la tabla, cuenta los puntos y aprende un truco para recordarla.",
    en: "Meaning before memory: each fact as an array of dots, a skip-count chant in Spanish, a derived-fact strategy, and commutativity callouts (3 × 4 = 4 × 3). Unscored on purpose.",
    cites: [OA1, OA5, "NBPTS ECYA-WL Std IV (scaffolded exposure over time)"],
  },
  tarjetas: {
    kid: "Piensa la respuesta, voltea la tarjeta y di si ya la sabes.",
    en: "Self-rated flash cards feed each fact's spaced-repetition box (Leitner): cards you don't know yet come back sooner. Unscored — honest self-rating is the point.",
    cites: [OA7, "NBPTS ECYA-WL Std IV (practice distributed over time)"],
  },
  elige: {
    kid: "¿Cuánto es? Elige la respuesta correcta.",
    en: "Recognition first: four numeric options whose distractors are the classic slips (next row, next table, adding instead of multiplying). A miss shows the right answer with its Spanish sentence and returns once at the end.",
    cites: [OA7, "NBPTS ECYA-WL Std VII (corrective feedback)"],
  },
  escribe: {
    kid: "Escribe la respuesta con los números.",
    en: "Production: type the product on the keypad (or keyboard). Retrieval from memory is the strongest fluency builder; misses get the answer and the Spanish sentence, never a penalty.",
    cites: [OA7, "NBPTS ECYA-WL Std VII (corrective feedback)"],
  },
  palabras: {
    kid: "Lee los números en español y elige la respuesta.",
    en: "Spanish number words as real content: pick the written answer (doce, cuarenta y dos, ciento cuarenta y cuatro). Builds reading of the classroom math register alongside the fact.",
    cites: ["NCSSFL-ACTFL Interpretive Reading (Novice Mid–High)", OA7, "NBPTS ECYA-WL Std IV"],
  },
  escucha: {
    kid: "Escucha la pregunta en español y elige el número.",
    en: "Interpretive LISTENING: “¿Cuánto es siete por ocho?” is heard, not shown. Earns 🎧 badges on a separate track — progress never requires hearing, so every ⭐ stays reachable without audio.",
    cites: ["NCSSFL-ACTFL Interpretive Listening (Novice Mid–High)", "accessibility: 🎧 badges never required for ⭐"],
  },
  reloj: {
    kid: "Tú eliges las tablas y el tiempo. ¡Compite contra tu mejor marca!",
    en: "Optional timed practice with anxiety guardrails: opt-in only, private, compared only with the learner's own personal best (no ranks), an untimed Modo calma and a hideable clock. The clock pauses while feedback (✓ or the correct answer) is on screen, so corrections never cost time. Never required for stars or mastery.",
    cites: [OA7, "NBPTS ECYA-WL Std VII (progress reflection)"],
  },
  repasa: {
    kid: "Repasa las tablas que necesitan más práctica hoy.",
    en: "Mixed review of the facts that are due (spaced repetition by Leitner box), then the weakest ones. Short, daily, and focused where the learner needs it.",
    cites: [OA7, "NBPTS ECYA-WL Std IV (practice distributed over time)"],
  },
  mapa: {
    kid: "Tu mapa de la multiplicación: los colores muestran lo que ya sabes.",
    en: "The 13 × 13 multiplication chart fills in as facts move from new to learning, growing and fluent (accurate AND quick). It shows commutative pairs, so 169 facts become 91 to learn.",
    cites: [OA5, "NBPTS ECYA-WL Std VII (progress reflection)"],
  },
  report: {
    kid: "Tu progreso en matemáticas, listo para compartir.",
    en: "A printable snapshot of stars per table and activity, 🎧 badges, timed personal bests, fact mastery and the trouble facts to practise next. No accounts, no personal data; progress lives only on this device. Shared station: print the report, then erase progress for the next reader.",
    cites: ["NBPTS ECYA-WL Std VII (progress over time)", "COPPA/FERPA-friendly by design"],
  },
};
