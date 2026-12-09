/**
 * tools/audio-texts.mjs lists every text 📚 Cuentos and 🔢 Calcula can
 * speak (the --cuentos / --calcula clip runs). These checks keep the lists
 * honest and keep a clip run all-or-nothing per app: once any clip for an
 * app is committed, every text that app can speak must have one, so a
 * half-finished run never ships (rule 1: no silent 🔊 on voiceless devices).
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cuentosTexts, calculaTexts, chantLine } from "../tools/audio-texts.mjs";
import { tableFacts } from "../calcula/js/facts.js";
import { STORIES } from "../cuentos/js/stories.js";
import { frase, pregunta, palabra } from "../calcula/js/numeros.js";

const manifest = JSON.parse(readFileSync(new URL("../audio/manifest.json", import.meta.url), "utf8"));

// Coverage is all-or-nothing per Calcula (one run) and per Cuentos STORY
// (clip runs go one story at a time: --cuentos --story <id>).
const coverageUnits = [
  ["calcula", calculaTexts(), "--calcula"],
  ...STORIES.map((s) => [`cuentos/${s.id}`, cuentosTexts([s.id]), `--cuentos --story ${s.id}`]),
];
for (const [name, list, flags] of coverageUnits) {
  test(`${name}: clip coverage is all-or-nothing`, () => {
    const own = list.filter((x) => x.text !== "Hola");
    const have = own.filter((x) => manifest[x.text]?.n).length;
    // A few short texts can already exist as Conjuga forms (or another story's); a real run covers far more.
    if (have <= own.length * 0.1) return;
    const holes = own.filter((x) => !manifest[x.text]?.n || (x.slow && !manifest[x.text]?.s));
    assert.deepEqual(holes.slice(0, 5).map((x) => x.text), [],
      `${holes.length} ${name} texts lack clips — run: node tools/generate-audio.mjs ${flags}`);
  });
}

test("cuentosTexts(ids) filters by story id and keeps the full list's order", () => {
  const all = cuentosTexts().map((x) => x.text);
  const one = cuentosTexts([STORIES[0].id]).map((x) => x.text);
  assert.ok(one.length > 50 && one.length < all.length);
  assert.deepEqual(one, all.slice(0, one.length));
  assert.equal(cuentosTexts(["no-such-story"]).length, 1); // just "Hola"
});

for (const [name, list] of [["cuentos", cuentosTexts()], ["calcula", calculaTexts()]]) {
  test(`${name}: spoken texts are unique, NFC, trimmed`, () => {
    const texts = list.map((x) => x.text);
    assert.equal(new Set(texts).size, texts.length);
    for (const t of texts) {
      assert.equal(t, t.normalize("NFC"), `non-NFC: ${t}`);
      assert.equal(t, t.trim(), `untrimmed: ${JSON.stringify(t)}`);
    }
  });
}

test("calcula: lists the four spoken forms of all 169 × facts, Escucha with 🐢", () => {
  const byText = new Map(calculaTexts().map((x) => [x.text, x.slow]));
  let facts = 0;
  for (let t = 0; t <= 12; t++) {
    for (const f of tableFacts("mul", t)) {
      facts++;
      assert.equal(byText.get(frase(f)), false);
      assert.equal(byText.get(chantLine(f)), false);
      assert.ok(byText.has(palabra(f.answer)));
      assert.equal(byText.get(pregunta(f)), true, "🎧 Escucha offers 🐢 Despacio");
    }
  }
  assert.equal(facts, 169);
  assert.equal(chantLine({ a: 3, b: 4, answer: 12 }), "tres por cuatro, doce");
});

test("cuentos: every paragraph and every Escucha target gets the slow clip", async () => {
  const { STORIES } = await import("../cuentos/js/stories.js");
  const { paragraphText } = await import("../cuentos/js/reader.js");
  const { refText } = await import("../cuentos/js/activities.js");
  const byText = new Map(cuentosTexts().map((x) => [x.text, x.slow]));
  for (const story of STORIES) {
    for (const level of story.levels) {
      for (const para of level.paragraphs) {
        assert.equal(byText.get(paragraphText(para)), true);
        for (const s of para) assert.ok(byText.has(s), `sentence missing: ${s}`);
      }
      for (const ref of level.listen) assert.equal(byText.get(refText(level, ref)), true);
    }
  }
});
