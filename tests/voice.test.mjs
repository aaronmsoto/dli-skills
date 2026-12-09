/**
 * Device-voice choice (owner, 2026-12-03): Latin American Spanish wins over
 * Spain Spanish even when the Spain voice is installed locally; being local
 * only breaks ties within a tier. Real-world voice names for context:
 * macOS/iOS "Mónica" (es-ES), "Paulina" (es-MX); Chrome "Google español"
 * (es-ES, online), "Google español de Estados Unidos" (es-US, online).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseSpanishVoice } from "../js/audio.js";

const v = (name, lang, localService) => ({ name, lang, localService });
const monica = v("Mónica", "es-ES", true);
const paulina = v("Paulina", "es-MX", true);
const googleES = v("Google español", "es-ES", false);
const googleUS = v("Google español de Estados Unidos", "es-US", false);

test("no Spanish voice → null", () => {
  assert.equal(chooseSpanishVoice([]), null);
  assert.equal(chooseSpanishVoice([v("Samantha", "en-US", true)]), null);
  assert.equal(chooseSpanishVoice(undefined), null);
});

test("Latin American beats Spain even when only Spain is installed locally", () => {
  assert.equal(chooseSpanishVoice([monica, googleUS, googleES]), googleUS);
  assert.equal(chooseSpanishVoice([googleES, monica, googleUS]).lang, "es-US");
});

test("local breaks ties within the Latin American tier", () => {
  assert.equal(chooseSpanishVoice([googleUS, monica, paulina]), paulina);
  assert.equal(chooseSpanishVoice([v("x", "es-419", false), v("y", "es-419", true)]).name, "y");
});

test("other Latin American countries beat Spain; Mexico/US/419 beat them", () => {
  const ar = v("Diego", "es-AR", true);
  assert.equal(chooseSpanishVoice([monica, ar]), ar);
  assert.equal(chooseSpanishVoice([ar, googleUS]), googleUS);
});

test("Spain (or a bare 'es') is still used when it is the only Spanish voice", () => {
  assert.equal(chooseSpanishVoice([v("Samantha", "en-US", true), monica]), monica);
  assert.equal(chooseSpanishVoice([v("Generic", "es", false)]).lang, "es");
  assert.equal(chooseSpanishVoice([v("u", "es_MX", false), monica]).lang, "es_MX", "underscore tags too");
});
