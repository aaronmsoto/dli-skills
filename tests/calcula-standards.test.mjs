/**
 * Calcula ℹ️ panels (docs/CALCULA.md §10): STANDARDS_INFO keys, shape
 * { kid, en, cites }, kid lines Spanish-first, owner-approved cites.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { STANDARDS_INFO } from "../calcula/js/standards-info.js";

const KEYS = ["estudia", "tarjetas", "elige", "escribe", "palabras", "escucha", "reloj", "repasa", "mapa", "report"];
const has = (k, re) => STANDARDS_INFO[k].cites.some((c) => re.test(c));

test("STANDARDS_INFO keys are exactly the Calcula screens", () => {
  assert.deepEqual(Object.keys(STANDARDS_INFO).sort(), [...KEYS].sort());
});

test("every entry has kid/en/cites; kid lines are Spanish-first", () => {
  for (const [k, info] of Object.entries(STANDARDS_INFO)) {
    assert.deepEqual(Object.keys(info).sort(), ["cites", "en", "kid"], k);
    assert.ok(typeof info.kid === "string" && info.kid.length > 10, `${k}.kid`);
    assert.ok(typeof info.en === "string" && info.en.length > 20, `${k}.en`);
    assert.ok(Array.isArray(info.cites) && info.cites.length >= 2, `${k}.cites`);
    for (const c of info.cites) assert.ok(typeof c === "string" && c.length, `${k}.cites entry`);
    assert.match(info.kid, /[áéíóúñ¿¡]|\b(el|la|los|las|tu|y|en|de|que|es)\b/i, `${k}.kid should be Spanish`);
    assert.doesNotMatch(info.kid, /^(The|This|Read|Tap|Your|Pick|Choose|Type|Listen)\b/, `${k}.kid must start in Spanish`);
  }
});

test("cites match the approved references", () => {
  assert.ok(has("estudia", /3\.OA\.A\.1/));
  assert.ok(has("estudia", /3\.OA\.B\.5/) && has("mapa", /3\.OA\.B\.5/));
  for (const k of ["tarjetas", "elige", "escribe", "reloj", "repasa"]) assert.ok(has(k, /3\.OA\.C\.7/), `${k} cites 3.OA.C.7`);
  assert.ok(has("palabras", /NCSSFL-ACTFL Interpretive Reading \(Novice Mid–High\)/));
  assert.ok(has("escucha", /NCSSFL-ACTFL Interpretive Listening/));
  assert.ok(STANDARDS_INFO.escucha.cites.includes("accessibility: 🎧 badges never required for ⭐"));
  assert.ok(Object.values(STANDARDS_INFO).some((i) => i.cites.some((c) => /Std IV\b/.test(c))));
  assert.ok(Object.values(STANDARDS_INFO).some((i) => i.cites.some((c) => /Std VII\b/.test(c))));
  // never state-specific standards (CLAUDE.md rule 6)
  for (const info of Object.values(STANDARDS_INFO)) for (const c of info.cites) assert.doesNotMatch(c, /NJSLS/);
});

test("reloj states the anxiety guardrails", () => {
  const en = STANDARDS_INFO.reloj.en;
  for (const re of [/opt-in/i, /private/i, /personal best/i, /untimed|calma/i]) assert.match(en, re);
});

test("every ℹ️ key is wired in the Calcula UI, and every wired key exists", async () => {
  const { readFileSync } = await import("node:fs");
  const src = ["app.js", "reloj.js"].map((f) => readFileSync(new URL(`../calcula/js/${f}`, import.meta.url), "utf8")).join("\n");
  const literal = [...src.matchAll(/infoButton\("([a-z]+)"\)/g)].map((m) => m[1]);
  for (const k of literal) assert.ok(k in STANDARDS_INFO, `infoButton("${k}") has no STANDARDS_INFO entry`);
  // rounds pass the activity key itself (infoKey: act) for the four game acts
  assert.ok(src.includes("infoKey: act"), "rounds must pass infoKey: act");
  const games = /const GAME_ACTS = \[([^\]]+)\]/.exec(src)[1].match(/[a-z]+/g);
  assert.deepEqual(games, ["elige", "escribe", "palabras", "escucha"]);
  const wired = new Set([...literal, ...games]);
  for (const k of KEYS) assert.ok(wired.has(k), `STANDARDS_INFO.${k} is never shown`);
});

test("UX audit 2026-12-01: reloj ℹ️ says the clock pauses during feedback; report ℹ️ has the shared-station line", () => {
  assert.match(STANDARDS_INFO.reloj.en, /clock pauses while feedback/i);
  assert.match(STANDARDS_INFO.report.en, /Shared station: print the report, then erase progress for the next reader\./);
});
