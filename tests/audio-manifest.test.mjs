/**
 * Clip-manifest integrity (owner-directed 2026-07-15, after the initial
 * generation run left accent-collision residue). Guards the invariants the
 * M12 slug+hash naming scheme promises:
 *  - exact-text keys, NFC-normalized (lookups in js/audio.js are exact
 *    string matches against app-generated text);
 *  - no two texts may share a clip file (hablo ≠ habló — the hash covers
 *    the ORIGINAL accented text, so diacritic siblings never collide);
 *  - every referenced file exists; no orphan mp3s linger on disk;
 *  - every string the nest (js/nido.js) can speak has both speed variants.
 * Cuentos/Calcula texts the app never plays slowly (no 🐢 button; see
 * tools/audio-texts.mjs) may ship the normal clip alone (owner, 2026-12-09:
 * 30k-credit plan, render only what a button can play).
 * Run: npm test
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { cuentosTexts, calculaTexts } from "../tools/audio-texts.mjs";

const manifest = JSON.parse(readFileSync(new URL("../audio/manifest.json", import.meta.url), "utf8"));
const clipsDir = new URL("../audio/clips/", import.meta.url);
/** Texts allowed to ship without the slow clip: Cuentos/Calcula, no 🐢 offered. */
const normalOnly = new Set([...cuentosTexts(), ...calculaTexts()].filter((x) => !x.slow).map((x) => x.text));

test("manifest: keys are NFC and every entry has its speed variants on disk", () => {
  for (const [text, entry] of Object.entries(manifest)) {
    assert.equal(text, text.normalize("NFC"), `non-NFC key: ${JSON.stringify(text)}`);
    for (const v of normalOnly.has(text) && !entry.s ? ["n"] : ["n", "s"]) {
      assert.ok(entry[v], `"${text}" missing variant ${v}`);
      assert.ok(existsSync(new URL(`../audio/${entry[v]}`, import.meta.url)),
        `"${text}" references missing file ${entry[v]}`);
    }
  }
});

test("manifest: no clip file is shared by two texts (accent-collision guard)", () => {
  const owner = new Map();
  for (const [text, entry] of Object.entries(manifest)) {
    for (const rel of Object.values(entry)) {
      const prev = owner.get(rel);
      assert.ok(!prev || prev === text,
        `collision: ${rel} claimed by ${JSON.stringify(prev)} and ${JSON.stringify(text)}`);
      owner.set(rel, text);
    }
  }
});

test("clips dir: no orphan mp3s (residue of the pre-hash naming scheme)", () => {
  const referenced = new Set();
  for (const entry of Object.values(manifest))
    for (const rel of Object.values(entry)) referenced.add(rel.replace("clips/", ""));
  const orphans = readdirSync(clipsDir).filter((f) => f.endsWith(".mp3") && !referenced.has(f));
  assert.deepEqual(orphans, [], `orphan clips on disk: ${orphans.slice(0, 5).join(", ")}${orphans.length > 5 ? "…" : ""}`);
});

test("nest audio (M18.2/M19): every string js/nido.js can speak has clips", async () => {
  const { tierMeta, PLUMA } = await import("../js/nido.js");
  const spoken = [PLUMA.article];
  for (const tier of [1, 2, 3]) {
    const t = tierMeta(tier);
    spoken.push(t.article, `${t.article} y ${PLUMA.article}`);
  }
  for (const text of spoken) {
    assert.ok(manifest[text]?.n && manifest[text]?.s,
      `nest phrase ${JSON.stringify(text)} missing from the clip manifest — run: node tools/generate-audio.mjs --nest`);
  }
});
