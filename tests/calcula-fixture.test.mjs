/**
 * Independent cross-check for the Spanish number-words engine (golden
 * rule 1). tests/fixtures/numeros-es-0-144.json was typed by a separate
 * research pass from RAE norms, without running calcula/js/numeros.js;
 * the engine's own hand-written test is a second, independent list.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { palabra } from "../calcula/js/numeros.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/numeros-es-0-144.json", import.meta.url), "utf8"));

test("independent RAE fixture covers 0–144", () => assert.equal(fixture.length, 145));

test("palabra(n) matches the independent fixture for every n in 0–144", () => {
  for (let n = 0; n <= 144; n++) assert.equal(palabra(n), fixture[n], `n = ${n}`);
});
