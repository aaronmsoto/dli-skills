/**
 * Every Spanish text 📚 Cuentos and 🔢 Calcula can speak, derived from the
 * same data and helpers the apps use (dev-only; read by
 * tools/generate-audio.mjs --cuentos / --calcula and tests/audio-texts.test.mjs).
 * Each entry says whether the app also offers 🐢 Despacio (rate 0.5 → the
 * "s" clip) for that text. Keep in sync with the say()/speak() call sites:
 *
 * Cuentos (cuentos/js/app.js, reader.js)
 *   - paragraph 🔊 + 🐢 (paragraphText)          → normal + slow
 *   - ▶️ read-along and 📍 evidence quotes (sentences) → normal
 *   - 🎧 Escucha targets (level.listen sentences)  → normal + slow
 *   - glossary bubble 🔊 (the surface text tapped)  → normal
 *   - 🔤 Palabras feedback word, key-word chips     → normal
 * Calcula (calcula/js/app.js, reloj.js)
 *   - frase(): echo lines, table rows, Tarjetas, Contrarreloj → normal
 *   - 🎶 Canta la tabla sentence ("tres por cuatro, doce")    → normal
 *   - skip-count chips (palabra(product))                      → normal
 *   - 🎧 Escucha pregunta() ("¿Cuánto es tres por cuatro?")    → normal + slow
 * Both: "Hola" (the 🔊 unmute greeting; already in the manifest).
 */
import { STORIES } from "../cuentos/js/stories.js";
import { glossSegments, paragraphText } from "../cuentos/js/reader.js";
import { refText } from "../cuentos/js/activities.js";
import { TABLES, tableFacts } from "../calcula/js/facts.js";
import { palabra, frase, pregunta } from "../calcula/js/numeros.js";

/** Collects texts in first-use order; slow is sticky (any slow use wins). */
function collector() {
  const map = new Map();
  const add = (text, slow = false) => {
    if (!text) return;
    map.set(text, (map.get(text) ?? false) || slow);
  };
  const list = () => [...map].map(([text, slow]) => ({ text, slow }));
  return { add, list };
}

/** All stories, or only `ids` (story ids) — clip runs can go one story at a time. */
export function cuentosTexts(ids = null) {
  const { add, list } = collector();
  add("Hola");
  for (const story of STORIES.filter((s) => !ids || ids.includes(s.id))) {
    for (const k of story.keyWords ?? []) add(k.es);
    for (const level of story.levels) {
      for (const para of level.paragraphs) {
        add(paragraphText(para), true);
        for (const sentence of para) {
          add(sentence);
          for (const seg of glossSegments(sentence, level.glossary)) if (seg.key) add(seg.text);
        }
      }
      for (const ref of level.listen) add(refText(level, ref), true);
      for (const v of level.vocab ?? []) add(v.word);
    }
  }
  return list();
}

/** The 🎶 chant line (calcula/js/app.js renderTabla). */
export const chantLine = (f) => `${palabra(f.a)} por ${palabra(f.b)}, ${palabra(f.answer)}`;

export function calculaTexts(op = "mul") {
  const { add, list } = collector();
  add("Hola");
  for (const t of TABLES) {
    for (const f of tableFacts(op, t)) {
      add(frase(f));
      add(chantLine(f));
      add(palabra(f.answer));
      add(pregunta(f), true);
    }
  }
  return list();
}
