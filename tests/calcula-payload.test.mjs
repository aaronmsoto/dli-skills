/**
 * Calcula budget (docs/CALCULA.md §4): everything under calcula/ ≤ 100 KB
 * gzipped (per-file gzip, like tests/payload.test.mjs and the Cuentos
 * budget). Budget changes are owner decisions.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const DIR = join(new URL("..", import.meta.url).pathname, "calcula");

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("calcula/ payload ≤ 100 000 bytes gzipped", () => {
  let total = 0;
  for (const f of walk(DIR)) total += gzipSync(readFileSync(f)).length;
  console.log(`# calcula/ gzip payload: ${total} bytes`);
  assert.ok(total <= 100_000, `calcula/ payload ${total} gzipped bytes exceeds the 100 KB budget`);
});

test("sw.js pre-caches every Calcula shell file and falls back to calcula/index.html offline", async () => {
  const { readFileSync, readdirSync, statSync } = await import("node:fs");
  const { join, relative } = await import("node:path");
  const root = new URL("..", import.meta.url).pathname;
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  const walk = (d) => readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  for (const f of walk(join(root, "calcula")).filter((p) => /\.(html|css|js)$/.test(p))) {
    const rel = relative(root, f);
    assert.ok(sw.includes(`"${rel}"`), `sw.js SHELL is missing ${rel}`);
  }
  assert.ok(sw.includes('path.includes("/calcula/") ? "calcula/index.html"'), "offline fallback for /calcula/");
});
