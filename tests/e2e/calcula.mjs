/**
 * 🔢 Calcula end-to-end suite (docs/CALCULA.md §12). Same harness style as
 * smoke.mjs / cuentos.mjs: own static server on port 0, headless Chromium,
 * a VOICELESS context (audio/manifest.json → 204, no local Spanish voice),
 * a stubbed-voice context, console-error tracking, text assertions,
 * screenshots to tests/e2e/shots/, and the vendored axe-core gate (zero
 * critical/serious). Correct answers are read from the DOM (data-fact)
 * and computed with the engine; the Contrarreloj clock is driven through
 * the app's injectable now() (window.__calculaNow).
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdirSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";
import { RUTA, parseFactId } from "../../calcula/js/facts.js";
import { STRATEGIES } from "../../calcula/js/strategies.js";
import { frase, ecuacion, palabra } from "../../calcula/js/numeros.js";

const ROOT = new URL("../..", import.meta.url).pathname;
const SHOTS = join(ROOT, "tests/e2e/shots");
mkdirSync(SHOTS, { recursive: true });
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(normalize(ROOT))) throw new Error("traversal");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((resolve) => server.listen(0, resolve));
const BASE = `http://localhost:${server.address().port}/calcula/`;

const failures = [];
const fail = (msg) => { console.error("FAIL:", msg); failures.push(msg); };
const ok = (msg) => console.log("ok:", msg);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
const nativeDialogs = [];
const trackErrors = (p) => {
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("dialog", (d) => { nativeDialogs.push(d.message()); d.accept(); });
};
async function newVoiceless(opts = {}) {
  const p = await browser.newPage({ viewport: { width: 900, height: 900 }, ...opts });
  trackErrors(p);
  await p.route("**/audio/manifest.json", (r) => r.fulfill({ status: 204 }));
  // injectable clock: tests move time with window.__skew (ms)
  await p.addInitScript(() => { window.__skew = 0; window.__calculaNow = () => Date.now() + window.__skew; });
  return p;
}
const page = await newVoiceless();

async function go(hash, p = page) {
  if (p.url() === `${BASE}${hash}`) await p.reload();
  else await p.goto(`${BASE}${hash}`);
  await p.waitForSelector(".site-footer");
}
async function screenChecks(name, p = page) {
  const text = await p.locator("#app").innerText();
  if (/\bnull\b|\bundefined\b|NaN|\[object/.test(text)) fail(`${name}: stray null/undefined/NaN in rendered text`);
  if (!(await p.locator(".site-footer").count())) fail(`${name}: footer missing`);
  if (!(await p.locator(".crumbs .menu-btn, .hero .menu-btn").count())) fail(`${name}: ☰ menu missing`);
}
const store = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem("calcula.v1") || "{}"));
// storage is read at module load → reload after any direct storage write
const seed = async (data, p = page) => { await p.evaluate((d) => localStorage.setItem("calcula.v1", JSON.stringify(d)), data); await p.reload(); };
const echoText = (loc) => loc.evaluate((e) => e.textContent.replace(/\s+/g, " ").trim());
const currentFact = async (p = page, sel = ".ca-prompt") => parseFactId(await p.locator(sel).first().getAttribute("data-fact"));

/** Answer the current round item. mode: choice | pad | keys; wrong → a deliberate miss. */
async function answer(p, mode, { wrong = false } = {}) {
  const f = await currentFact(p);
  if (mode === "choice") {
    const vals = await p.locator(".ca-choice").evaluateAll((bs) => bs.map((b) => Number(b.dataset.value)));
    const v = wrong ? vals.find((x) => x !== f.answer) : f.answer;
    await p.click(`.ca-choice[data-value="${v}"]`);
  } else {
    const n = String(wrong ? f.answer + 1 : f.answer);
    if (mode === "pad") {
      for (const d of n) await p.click(`.ca-key[data-key="${d}"]`);
      await p.click(".ca-key-ok");
    } else {
      await p.keyboard.type(n);
      await p.keyboard.press("Enter");
    }
  }
  return f;
}
/** Play a round to the results screen. */
async function playRound(p, mode, { missFirst = false, onMiss = null } = {}) {
  let first = true;
  for (let guard = 0; guard < 40; guard++) {
    if (await p.locator(".results").count()) return;
    await p.waitForSelector(".ca-prompt[data-fact], .results");
    if (await p.locator(".results").count()) return;
    const miss = missFirst && first;
    const f = await answer(p, mode, { wrong: miss });
    if (miss && onMiss) await onMiss(f);
    first = false;
    await p.waitForSelector(".ca-next");
    await p.click(".ca-next");
  }
  fail("round did not finish");
}
async function axeCheck(p, label) {
  await p.addScriptTag({ content: readFileSync(join(ROOT, "tests/e2e/vendor/axe.min.js"), "utf8") });
  const bad = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations
    .filter((v) => ["critical", "serious"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(", ")}`));
  if (bad.length) fail(`axe ${label}: ${bad.join(" | ")}`);
}

// ---------- Inicio ----------
await page.goto(BASE);
await page.evaluate(() => {
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem("cuentos.v1", JSON.stringify({ best: { "x.1.preguntas": { score: 5, total: 5, stars: 3 } }, reads: {} }));
});
await go("#/");
{
  const cards = await page.locator(".ca-table-card").evaluateAll((as) => as.map((a) => Number(a.dataset.table)));
  if (JSON.stringify(cards) !== JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])) fail(`home: 13 table cards in order, got ${cards}`);
  const c3 = await page.locator('.ca-table-card[data-table="3"]').innerText();
  if (!c3.includes("Tabla del 3") || !c3.includes("⭐ 0/9")) fail(`home: table card copy wrong: ${c3}`);
  if ((await page.locator(".ca-table-card .ca-mbar").count()) !== 13) fail("home: every card needs a mastery bar");
  if ((await page.locator(".ca-mbar").first().getAttribute("role")) !== "img") fail("home: mastery bar needs role=img + label");
  if ((await page.locator(".start-here").count()) !== 1) fail("home: exactly one ¡Empieza aquí!");
  if ((await page.locator('.ca-table-card[data-table="0"] .start-here').count()) !== 1) fail("home: ¡Empieza aquí! on the first route table (0)");
  if (!(await page.locator(".lola-greeting").innerText()).includes("¡Hola! Soy Lola. ¿Qué tabla practicamos hoy?")) fail("home: greeting");
  if (!(await page.locator(".brand-sub").innerText()).includes("DLIskills.com")) fail("home: brand line");
  if (!(await page.locator(".total-stars").innerText()).includes("0 / 117")) fail("home: total ⭐ x/117");
  if (await page.locator(".info-btn").count()) fail("home: no ℹ️ on Inicio");
  if (await page.locator(".ca-review").count()) fail("home: no 🔁 Repasa hoy on a fresh device");
  for (const e of ["reloj", "mapa"]) if (!(await page.locator(`.ca-entry-card[data-entry="${e}"]`).count())) fail(`home: ${e} entry card missing`);
  // Ruta sugerida
  const sw = page.locator(".ca-ruta-toggle");
  if ((await sw.getAttribute("role")) !== "switch" || (await sw.getAttribute("aria-checked")) !== "false") fail("home: Ruta toggle should be an off switch");
  await sw.click();
  const ruta = await page.locator(".ca-table-card").evaluateAll((as) => as.map((a) => Number(a.dataset.table)));
  if (JSON.stringify(ruta) !== JSON.stringify(RUTA)) fail(`home: Ruta order wrong: ${ruta}`);
  if ((await page.locator(".ca-step").count()) !== 13) fail("home: Ruta step badges");
  await page.screenshot({ path: `${SHOTS}/calcula-home-ruta.png`, fullPage: true });
  await sw.click();
  if (await page.locator(".ca-step").count()) fail("home: Ruta off removes step badges");
  if ((await page.title()) !== "Calcula — Multiplication Facts in Spanish (K-5 DLI)") fail(`home: title ${await page.title()}`);
  await screenChecks("home");
  await page.screenshot({ path: `${SHOTS}/calcula-home.png`, fullPage: true });
  ok("Inicio: 13 table cards + mastery bars + ¡Empieza aquí! + Ruta toggle + entry cards, no ℹ️");
}

// ---------- Repasa: empty state (fresh device) ----------
await go("#/repasa");
if (!(await page.locator(".ca-empty-msg").innerText()).includes("Todavía no hay nada que repasar")) fail("repasa: friendly empty state");
if (!(await page.locator("h1 .info-btn").count())) fail("repasa: ℹ️ beside the h1");
await screenChecks("repasa-empty");
ok("Repasa: friendly empty state");

// ---------- Tabla ----------
await go("#/tabla/3");
{
  const acts = await page.locator(".ca-acts .mode-card").evaluateAll((as) => as.map((a) => a.dataset.act));
  if (JSON.stringify(acts) !== JSON.stringify(["estudia", "tarjetas", "elige", "escribe", "palabras"])) fail(`tabla: activity cards ${acts}`);
  if (await page.locator('[data-act="escucha"]').count()) fail("tabla: 🎧 Escucha must be absent voiceless");
  if (await page.locator(".info-btn").count()) fail("tabla: no ℹ️ on the Tabla screen");
  if (!(await page.locator(".ca-strategy").innerText()).includes(STRATEGIES[3].es)) fail("tabla: strategy card preview");
  if ((await page.locator(".ca-chips li").count()) !== 13) fail("tabla: mini mastery row of 13");
  if (!(await page.locator(".ca-reloj-link").count())) fail("tabla: Contrarreloj de esta tabla link");
  await screenChecks("tabla");
  ok("Tabla: activity cards in order, strategy preview, mastery row, Contrarreloj link, no ℹ️");
}

// ---------- Estudia ----------
await go("#/estudia/7");
{
  const rows = await page.locator(".ca-row").count();
  if (rows !== 13) fail(`estudia: 13 rows expected, got ${rows}`);
  const r8 = await page.locator('.ca-row[data-b="8"]').innerText();
  if (!r8.includes("7 × 8 = 56") || !r8.includes("siete por ocho es igual a cincuenta y seis")) fail(`estudia: 7×8 row wrong: ${r8}`);
  if (!(await page.locator("h1 .info-btn").count())) fail("estudia: ℹ️ beside h1");
  if (await page.locator(".ca-say, .ca-chant").count()) fail("estudia: no 🔊/🎶 voiceless");
  if ((await page.locator(".ca-skip-chip").count()) !== 12) fail("estudia: skip-count strip (12 chips)");
  if (!(await page.locator(".ca-skip").innerText()).includes("catorce")) fail("estudia: skip count words");
}
await go("#/estudia/3");
{
  await page.click('.ca-row[data-b="4"]');
  const dots = await page.locator(".ca-matrix .ca-dot").count();
  if (dots !== 12) fail(`estudia: 3×4 dot array should have 12 dots, got ${dots}`);
  if ((await page.locator('.ca-row[data-b="4"]').getAttribute("aria-expanded")) !== "true") fail("estudia: row aria-expanded");
  await page.screenshot({ path: `${SHOTS}/calcula-estudia-matrix.png`, fullPage: true });
  await page.click('.ca-row[data-b="0"]');
  if ((await page.locator(".ca-matrix .ca-dot").count()) !== 0) fail("estudia: 3×0 shows no dots");
  const cap = await page.locator(".ca-matrix-empty").innerText();
  if (!cap.includes("no hay puntos") || !cap.includes("cero")) fail(`estudia: ×0 must explain the empty array, got ${cap}`);
  if (!(await page.locator(".ca-strategy").innerText()).includes(STRATEGIES[3].es)) fail("estudia: strategy card");
  const links = await page.locator(".ca-actions .ca-act-link").evaluateAll((as) => as.map((a) => a.dataset.act));
  if (JSON.stringify(links) !== JSON.stringify(["tarjetas", "elige", "escribe", "palabras", "reloj"])) fail(`estudia: action row must link every activity, got ${links}`);
  await screenChecks("estudia");
  ok("Estudia: 13 rows, 7×8 Spanish phrase, 3×4 = 12 dots, ×0 explained, strategy, action row");
}

// ---------- Tarjetas ----------
{
  const NOW = await page.evaluate(() => Date.now());
  const facts = {};
  for (let b = 0; b <= 12; b++) facts[`mul:3x${b}`] = { box: 3, seen: 1, right: 1, wrong: 0, at: NOW, msLog: [], ms: null };
  await seed({ best: {}, facts, timed: {} });
  await go("#/tarjetas/3");
  if (!(await page.locator("h1 .info-btn").count())) fail("tarjetas: ℹ️ beside h1");
  if ((await page.locator(".ca-print-sheet .ca-cut").count()) !== 13) fail("tarjetas: printable sheet of 13 cards");
  if (!(await page.locator(".ca-say-aloud").innerText()).includes("Dilo en voz alta")) fail("tarjetas: 🗣️ Dilo en voz alta");
  // card 1: flip by CLICK, ¡Lo sé!
  let f = parseFactId(await page.locator(".ca-card").getAttribute("data-fact"));
  await page.click(".ca-flip");
  const back = await page.locator(".ca-back").innerText();
  if (!back.includes(String(f.answer)) || !back.includes(frase(f))) fail(`tarjetas: back must show answer + phrase, got ${back}`);
  await page.screenshot({ path: `${SHOTS}/calcula-tarjeta-back.png`, fullPage: true });
  await page.click(".ca-rate-se");
  let s = await store();
  if (s.facts[`mul:3x${f.b}`].box !== 4) fail(`tarjetas: ¡Lo sé! should move box 3 → 4, got ${s.facts[`mul:3x${f.b}`].box}`);
  // card 2: flip by KEYBOARD (Space), Lo calculo via key 2 → capped at 3
  f = parseFactId(await page.locator(".ca-card").getAttribute("data-fact"));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(" ");
  await page.waitForSelector(".ca-back");
  await page.keyboard.press("2");
  s = await store();
  if (s.facts[`mul:3x${f.b}`].box !== 3) fail(`tarjetas: Lo calculo must cap at box 3, got ${s.facts[`mul:3x${f.b}`].box}`);
  if (s.facts[`mul:3x${f.b}`].right !== 2) fail("tarjetas: Lo calculo counts as right");
  // card 3: Enter on the focused flip button, Todavía no → box 1, returns later
  f = parseFactId(await page.locator(".ca-card").getAttribute("data-fact"));
  await page.locator(".ca-flip").focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ca-back");
  await page.click(".ca-rate-todavia");
  s = await store();
  if (s.facts[`mul:3x${f.b}`].box !== 1 || s.facts[`mul:3x${f.b}`].wrong !== 1) fail("tarjetas: Todavía no is a miss (box 1)");
  if (!(await page.locator(".progress-text").innerText()).endsWith("/ 14")) fail("tarjetas: Todavía no card must return later (deck 14)");
  let returned = false;
  for (let k = 0; k < 20 && !(await page.locator(".ca-cards-done").count()); k++) {
    if (await page.locator(".ca-card .ca-retry-tag").count()) returned = true;
    await page.click(".ca-flip");
    await page.click(".ca-rate-se");
  }
  if (!returned) fail("tarjetas: the Todavía no card did not come back");
  const done = await page.locator(".ca-cards-done").innerText();
  if (!done.includes("¡Lo sé!: 11") || !done.includes("Lo calculo: 1") || !done.includes("Todavía no: 1")) fail(`tarjetas: end counts wrong: ${done}`);
  if (await page.locator(".ca-print-row .print-btn").count() !== 1) fail("tarjetas: 🖨️ print button");
  await screenChecks("tarjetas");
  ok("Tarjetas: click + Space + Enter flips; ¡Lo sé! → 4, Lo calculo capped at 3, Todavía no → 1 and returns; counts; print sheet");
}

// ---------- Elige (with a deliberate miss) ----------
await seed({ best: {}, facts: {}, timed: {} });
await go("#/juego/3/elige");
{
  if (!(await page.locator(".ca-prompt .info-btn").count())) fail("elige: ℹ️ in the prompt-card corner");
  if (await page.locator("h1 .info-btn").count()) fail("elige: ℹ️ belongs in the prompt corner, not the h1");
  if ((await page.locator(".ca-choice").count()) !== 4) fail("elige: 4 options");
  if (!(await page.locator(".ca-hint-btn").count())) fail("elige: 💡 Pista button (hints on)");
  let missed = null;
  await playRound(page, "choice", {
    missFirst: true,
    onMiss: async (f) => {
      missed = f;
      const fb = await page.locator(".ca-feedback").innerText();
      if (!fb.includes(`La respuesta es ${f.answer}`)) fail(`elige miss: answer missing: ${fb}`);
      if (!(await echoText(page.locator(".ca-feedback .ca-echo"))).includes(`${ecuacion(f)} · ${frase(f)}`)) fail(`elige miss: echo missing: ${fb}`);
      if (!fb.includes(STRATEGIES[[0, 1, 10].includes(f.b) ? f.b : f.a].es)) fail("elige miss: strategy hint missing");
      if (!(await page.locator(".progress-text").innerText()).endsWith("/ 14")) fail("elige miss: fact must re-queue (14 items)");
      await page.screenshot({ path: `${SHOTS}/calcula-elige-miss.png`, fullPage: true });
    },
  });
  const s = await store();
  if (s.best["mul.3.elige"]?.score !== 12 || s.best["mul.3.elige"]?.stars !== 2) fail(`elige: the re-queued retry must be unscored (12/13 → 2★), got ${JSON.stringify(s.best["mul.3.elige"])}`);
  if (s.facts[`mul:3x${missed.b}`]?.wrong !== 1 || s.facts[`mul:3x${missed.b}`]?.seen !== 1) fail("elige: recordFact on first attempts only");
  if (Object.keys(s.facts).length !== 13) fail("elige: every fact recorded once");
  if (!(await page.locator(".results .ca-misses").innerText()).includes(frase(missed))) fail("elige results: miss listed with its echo");
  await screenChecks("elige-results");
  await go("#/juego/3/elige");
  await playRound(page, "choice");
  if ((await store()).best["mul.3.elige"].stars !== 3) fail("elige: perfect round → 3★");
  ok("Elige: miss → answer + echo + strategy + unscored re-queue; perfect → 3★");
}

// ---------- Escribe: on-screen keypad AND physical keyboard ----------
await go("#/juego/3/escribe");
{
  const keys = await page.locator(".ca-key").evaluateAll((ks) => ks.map((k) => k.getBoundingClientRect().height));
  if (keys.length !== 12 || keys.some((h) => h < 56)) fail(`escribe: 12 keys ≥56px, got ${keys}`);
  // ⌫ works
  await page.click('.ca-key[data-key="9"]');
  await page.click(".ca-key-del");
  if ((await page.locator(".ca-entry").innerText()) !== "?") fail("escribe: ⌫ clears the entry");
  await playRound(page, "pad");
  if ((await store()).best["mul.3.escribe"]?.stars !== 3) fail("escribe (keypad): 3★");
  await go("#/juego/3/escribe");
  await page.keyboard.type("9");
  await page.keyboard.press("Backspace");
  if ((await page.locator(".ca-entry").innerText()) !== "?") fail("escribe: Backspace clears");
  await playRound(page, "keys");
  if ((await store()).best["mul.3.escribe"]?.plays !== 2) fail("escribe (keyboard): round recorded");
  await screenChecks("escribe-results");
  ok("Escribe: keypad (≥56px keys, ⌫) and physical keyboard (digits, Backspace, Enter) → 3★");
}

// ---------- En palabras ----------
await go("#/juego/3/palabras");
{
  const f = await currentFact();
  const opts = await page.locator(".ca-choice .ca-opt").allInnerTexts();
  if (!opts.includes(palabra(f.answer)) || opts.some((o) => !/^[a-záéíóúñ ]+$/.test(o))) fail(`palabras: options must be Spanish words, got ${opts}`);
  await playRound(page, "choice");
  if ((await store()).best["mul.3.palabras"]?.stars !== 3) fail("palabras: 3★");
  ok("En palabras: Spanish-word options → 3★");
}
await go("#/");
if (!(await page.locator(".total-stars").innerText()).includes("9 / 117")) fail("home: 9 / 117 after three perfect rounds");

// ---------- Escucha absent voiceless ----------
await page.goto(`${BASE}#/juego/3/escucha`);
await page.waitForFunction(() => location.hash === "#/tabla/3");
ok("Escucha: voiceless deep link → back to the table");

// ---------- Repasa with due facts ----------
{
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("calcula.v1"));
    d.facts["mul:7x8"] = { box: 1, seen: 1, right: 0, wrong: 1, at: Date.now() - 1000, msLog: [], ms: null };
    d.facts["mul:6x7"] = { box: 1, seen: 1, right: 0, wrong: 1, at: Date.now() - 1000, msLog: [], ms: null };
    localStorage.setItem("calcula.v1", JSON.stringify(d));
  });
  await go("#/");
  await page.reload();
  const rev = await page.locator(".ca-review").innerText();
  if (!rev.includes("2 datos")) fail(`home: 🔁 Repasa hoy should list 2 due facts, got ${rev}`);
  const bestBefore = JSON.stringify((await store()).best);
  await page.click(".ca-review-go");
  await page.waitForSelector(".ca-prompt[data-fact]");
  const kinds = new Set();
  for (let k = 0; k < 40 && !(await page.locator(".results").count()); k++) {
    await page.waitForSelector(".ca-prompt[data-fact], .results");
    if (await page.locator(".results").count()) break;
    const kind = await page.locator(".ca-prompt").getAttribute("data-kind");
    kinds.add(kind);
    await answer(page, kind === "escribe" ? "keys" : "choice");
    await page.click(".ca-next");
  }
  if (!kinds.has("elige") || !kinds.has("escribe")) fail(`repasa: mixed Elige/Escribe expected, got ${[...kinds]}`);
  if (!(await page.locator(".results").innerText()).includes("¡Repaso hecho!")) fail("repasa: results");
  const s = await store();
  if (JSON.stringify(s.best) !== bestBefore) fail("repasa: must not record stars");
  if (s.facts["mul:7x8"].box !== 2) fail("repasa: a due fact answered right climbs a box");
  await screenChecks("repasa-results");
  ok("Repasa: home shows due count; mixed Elige/Escribe; facts recorded; no stars");
}

// ---------- Contrarreloj ----------
{
  await go("#/reloj");
  if (!(await page.locator("h1 .info-btn").count())) fail("reloj: ℹ️ beside h1");
  const timeOpts = await page.locator(".ca-time-opt").evaluateAll((bs) => bs.map((b) => b.dataset.value));
  if (JSON.stringify(timeOpts) !== JSON.stringify(["60", "120", "180", "300", "calma"])) fail(`reloj: time limits ${timeOpts}`);
  await page.click('.ca-tchip[data-table="3"]');
  await page.click('.ca-tchip[data-table="4"]');
  if ((await page.locator('.ca-time-opt[aria-pressed="true"]').getAttribute("data-value")) !== "120") fail("reloj: 3 + 4 → default 2 min");
  if ((await page.locator('.ca-clock-opt[aria-pressed="true"]').getAttribute("data-value")) !== "barra") fail("reloj: clock default = barra");
  if ((await page.locator('.ca-mode-opt[aria-pressed="true"]').getAttribute("data-value")) !== "escribe") fail("reloj: keypad default");
  const nudge = await page.locator(".ca-nudge").innerText();
  if (!nudge.includes("¿Estudiamos primero la tabla del 4?")) fail(`reloj: soft nudge for the unstudied table 4, got "${nudge}"`);
  if (!(await page.locator('.ca-nudge a[href="#/estudia/4"]').count())) fail("reloj: nudge links Estudia");
  if (!(await page.locator(".ca-summary").innerText()).includes("26 preguntas")) fail("reloj: summary 26 preguntas");
  await screenChecks("reloj-setup");
  await page.screenshot({ path: `${SHOTS}/calcula-reloj-setup.png`, fullPage: true });

  // run 1: complete before expiry, one deliberate miss
  await page.click(".ca-start");
  await page.waitForSelector(".ca-run-prompt");
  if (!(await page.locator(".ca-timebar").count())) fail("reloj run: shrinking bar shown (default)");
  if (await page.locator(".ca-timesecs:visible").count()) fail("reloj run: barra shows no digits");
  if (!(await page.locator(".ca-run-prompt .info-btn").count())) fail("reloj run: ℹ️ in the prompt corner");
  const brand = await page.locator(".ca-timefill").evaluate((e) => getComputedStyle(e).backgroundColor);
  for (let k = 0; k < 26; k++) {
    const f = await currentFact(page, ".ca-run-prompt");
    const n = String(k === 0 ? f.answer + 1 : f.answer);
    await page.keyboard.type(n);
    await page.keyboard.press("Enter");
    if (k === 0) {
      await page.waitForSelector(".ca-flash-miss");
      if (!(await page.locator(".ca-flash").innerText()).includes(String(f.answer))) fail("reloj: a miss shows the right numeral (~1 s)");
    }
    await page.waitForFunction((id) => !document.querySelector(`.ca-run-prompt[data-fact="${id}"]`), `mul:${f.a}x${f.b}`);
  }
  await page.waitForSelector(".ca-reloj-results");
  let res = await page.locator(".ca-reloj-results").innerText();
  if (!res.includes("25 de 26 bien")) fail(`reloj results: accuracy headline, got ${res.slice(0, 200)}`);
  if (!(await page.locator(".ca-best-new").innerText()).includes("¡Tu mejor marca!")) fail("reloj: first run = ¡Tu mejor marca!");
  if ((await page.locator(".ca-hbar").count()) !== 1) fail("reloj: history chart with 1 run");
  if (!(await page.locator(".ca-hchart").getAttribute("aria-label")).includes("25 de 26")) fail("reloj: chart aria-label summary");
  if (res.includes("Datos/min") || res.includes("/min")) fail("reloj: facts/min only in the Informe");
  await screenChecks("reloj-results");
  await page.screenshot({ path: `${SHOTS}/calcula-reloj-results.png`, fullPage: true });
  // ✏️ Corrige tus errores
  await page.click(".ca-fix-start");
  await page.waitForSelector(".ca-fix-prompt");
  const ff = await currentFact(page, ".ca-fix-prompt");
  if (!(await page.locator(".ca-fix .ca-strategy").innerText()).includes(STRATEGIES[ff.a].es)) fail("corrige: strategy card");
  await page.keyboard.type(String(ff.answer));
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ca-fix .ca-echo");
  if (!(await echoText(page.locator(".ca-fix .ca-echo"))).includes(`${ecuacion(ff)} · ${frase(ff)}`)) fail("corrige: Spanish echo");
  await page.click(".ca-fix-next");
  await page.waitForSelector(".ca-fix-done");
  // 🃏 Practica estas
  await page.click(".ca-practica");
  await page.waitForSelector(".ca-card");
  if ((await page.locator(".ca-card").getAttribute("data-fact")) !== `mul:${ff.a}x${ff.b}`) fail("practica estas: the missed fact's card");
  if (!(await page.locator(".progress-text").innerText()).endsWith("/ 1")) fail("practica estas: just the misses");
  ok("Contrarreloj run 1: 3+4 → 2 min, nudge, bar, miss shows answer, completion → ¡Tu mejor marca!, chart, Corrige, Practica estas");

  // run 2: let it expire (clock skew), bar never red
  await go("#/reloj/jugar");
  await page.waitForSelector(".ca-run-prompt");
  await page.evaluate(() => { window.__skew += 110000; });
  await page.waitForTimeout(400);
  const late = await page.locator(".ca-timefill").evaluate((e) => getComputedStyle(e).backgroundColor);
  if (late !== brand) fail(`reloj: the bar must not change colour near the end (${brand} → ${late})`);
  const w = await page.locator(".ca-timefill").evaluate((e) => parseFloat(e.style.width));
  if (!(w > 0 && w < 15)) fail(`reloj: bar should have shrunk to ~8%, got ${w}`);
  await page.evaluate(() => { window.__skew += 15000; });
  await page.waitForSelector(".ca-reloj-results");
  res = await page.locator(".ca-reloj-results").innerText();
  if (!res.includes("0 de 26 bien") || !res.includes("26 sin tiempo") || !res.includes("Se acabó el tiempo")) fail(`reloj expiry: ${res.slice(0, 300)}`);
  if (!(await page.locator(".ca-best-chase").innerText()).includes("Tu mejor marca: 25 de 26 — ¡a por ella!")) fail("reloj: meet-or-beat line vs personal best");
  if ((await page.locator(".ca-hbar").count()) !== 2) fail("reloj: history shows 2 runs");
  const t = (await store()).timed["mul|3,4|120"];
  if (t?.correct !== 25 || t?.history?.length !== 2 || t?.plays !== 2) fail(`reloj: storage ${JSON.stringify(t)}`);
  await page.evaluate(() => { window.__skew = 0; });
  ok("Contrarreloj run 2: expiry via the injected clock → sin tiempo, ¡a por ella!, 2-run history, bar colour constant");

  // Modo calma: no clock at all
  await go("#/reloj");
  await page.click('.ca-time-opt[data-value="calma"]');
  if (await page.locator(".ca-clock-sec").isVisible()) fail("reloj: clock display hidden for Modo calma");
  await page.click(".ca-start");
  await page.waitForSelector(".ca-run-prompt");
  if (await page.locator(".ca-timebar, [role=timer], .ca-timesecs:visible").count()) fail("Modo calma: no clock");
  if (!(await page.locator(".ca-timer-calma").count())) fail("Modo calma: calm label");
  // ⏭️ Pasa re-queues
  const f0 = await currentFact(page, ".ca-run-prompt");
  await page.click(".ca-pass");
  if ((await currentFact(page, ".ca-run-prompt")).b === f0.b && (await currentFact(page, ".ca-run-prompt")).a === f0.a) fail("Pasa: moves on");
  ok("Modo calma: no clock; ⏭️ Pasa moves on");
}

// ---------- Mapa ----------
await go("#/mapa");
{
  if ((await page.locator(".ca-cell").count()) !== 169) fail("mapa: 169 cells");
  if ((await page.locator(".ca-map thead th").count()) !== 14 || (await page.locator(".ca-map tbody th").count()) !== 13) fail("mapa: header row/column 0–12");
  if ((await page.locator(".ca-legend li").count()) !== 4) fail("mapa: legend of 4");
  const lab = await page.locator('.ca-cell[href="#/tabla/3"]').nth(4).getAttribute("aria-label");
  if (!/^3 por 4 es 12: (nuevo|aprendiendo|creciendo|dominado)$/.test(lab)) fail(`mapa: aria-label ${lab}`);
  if (!(await page.locator(".ca-cell .ca-glyph").count())) fail("mapa: played facts carry a growth glyph (non-colour cue)");
  const dashed = await page.locator(".ca-cell.ca-m-new").first().evaluate((e) => getComputedStyle(e).borderTopStyle);
  if (dashed !== "dashed") fail("mapa: new cells are dashed (non-colour cue)");
  if (!(await page.locator("h1 .info-btn").count())) fail("mapa: ℹ️ beside h1");
  await screenChecks("mapa");
  await page.screenshot({ path: `${SHOTS}/calcula-mapa.png`, fullPage: true });
  await page.locator('.ca-cell[href="#/tabla/7"]').first().click();
  await page.waitForFunction(() => location.hash === "#/tabla/7");
  ok("Mapa: 169 cells, headers, legend, aria-labels, glyph + dashed cues, tap → table");
}

// ---------- Informe ----------
await go("#/informe");
{
  const row = await page.locator('.ca-report-table tr[data-table="3"]').innerText();
  if (!row.includes("9/9")) fail(`informe: table 3 = 9/9, got ${row}`);
  const tr = await page.locator('.ca-timed-table tr[data-sig="mul|3,4|120"]').innerText();
  if (!tr.includes("25/26") || !tr.includes("2 min")) fail(`informe: timed best row, got ${tr}`);
  if (!(await page.locator("h1 .info-btn").count())) fail("informe: ℹ️ beside h1");
  if (!(await page.locator(".report-note").innerText()).includes("solo en este dispositivo")) fail("informe: privacy note");
  await screenChecks("informe");
  await page.screenshot({ path: `${SHOTS}/calcula-informe.png`, fullPage: true });
  ok("Informe: ⭐ per table × activity, timed bests with facts/min, privacy note");
}

// ---------- ☰ menu + Números en palabras ----------
await go("#/");
{
  await page.click(".menu-btn");
  const rows = await page.locator(".menu-panel > a.menu-link").allInnerTexts();
  const want = ["Inicio / Home", "Mapa / Fact map", "Contrarreloj / Timed practice", "Informe / Status",
    "DLIskills · Inicio / Site home", "Conjuga / Verbos", "Cuentos / Lectura", "Acerca de / Standards", "Documentación / Docs"];
  if (JSON.stringify(rows) !== JSON.stringify(want)) fail(`menu rows: ${JSON.stringify(rows)}`);
  const hrefs = await page.locator(".menu-panel > a.menu-link").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  if (!hrefs.includes("../") || !hrefs.includes("../conjuga/") || !hrefs.includes("../cuentos/")) fail(`menu hrefs: ${hrefs}`);
  if (await page.locator(".install-link").count()) fail("menu: no install row in Calcula");
  await page.click(".settings-toggle");
  const sws = await page.locator(".menu-settings .switch-row").allInnerTexts();
  if (!sws[0].startsWith("Pistas") || !sws.some((x) => x.startsWith("Números en palabras"))) fail(`menu switches: ${sws}`);
  if (await page.locator(".sound-toggle").count()) fail("menu: Sonido hidden voiceless");
  await page.click(".setting-numWords");
  if ((await page.locator(".setting-numWords").getAttribute("aria-checked")) !== "true") fail("menu: numWords switch on");
  await page.keyboard.press("Escape");
  await go("#/juego/4/elige");
  const q = await page.locator(".ca-q").innerText();
  if (!/^¿Cuánto es cuatro por [a-z]+\?$/.test(q)) fail(`numWords: prompt should be words, got ${q}`);
  await go("#/tarjetas/4");
  if (!/^cuatro por/.test(await page.locator(".ca-card-q").innerText())) fail("numWords: flash-card front in words");
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("conjuga.v1")); d.settings.numWords = false; localStorage.setItem("conjuga.v1", JSON.stringify(d)); });
  await page.reload();
  ok("☰ menu: Inicio · Mapa · Contrarreloj · Informe · site rows; Pistas/Números en palabras switches; numWords → prompts in words");
}

// ---------- Borrar ----------
await go("#/informe");
{
  await page.click(".ca-borrar");
  await page.waitForSelector(".ca-erase-confirm");
  await page.click(".ca-erase-cancel");
  if (!(await store()).best) fail("borrar: cancel keeps progress");
  await page.click(".ca-borrar");
  await page.click(".ca-erase-confirm");
  await page.waitForFunction(() => !document.querySelector(".info-overlay"));
  const left = await page.evaluate(() => ({
    calcula: localStorage.getItem("calcula.v1"), cuentos: localStorage.getItem("cuentos.v1"), conjuga: localStorage.getItem("conjuga.v1"),
  }));
  if (left.calcula !== null) fail("borrar: calcula.v1 must be cleared");
  if (!left.cuentos || !left.conjuga) fail("borrar: Cuentos progress and shared settings must survive");
  if (nativeDialogs.length) fail(`native dialogs used: ${nativeDialogs}`);
  ok("Borrar: in-app dialog, cancel safe, clears ONLY calcula.v1");
}

// ---------- 360px phone ----------
{
  const phone = await newVoiceless({ viewport: { width: 360, height: 740 } });
  for (const [name, hash] of [["home", "#/"], ["tabla", "#/tabla/7"], ["estudia", "#/estudia/12"], ["tarjetas", "#/tarjetas/7"],
    ["elige", "#/juego/7/elige"], ["palabras", "#/juego/12/palabras"], ["escribe", "#/juego/7/escribe"], ["reloj", "#/reloj"], ["mapa", "#/mapa"], ["informe", "#/informe"]]) {
    await go(hash, phone);
    if (name === "estudia") await phone.click('.ca-row[data-b="12"]');
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 0) fail(`360px ${name}: horizontal overflow ${overflow}px`);
    if (name === "escribe") {
      const r = await phone.locator(".ca-key-ok").boundingBox();
      if (!r || r.y + r.height > 740 || r.x + r.width > 360) fail(`360px escribe: keypad not fully on screen (${JSON.stringify(r)})`);
    }
    await phone.screenshot({ path: `${SHOTS}/calcula-360-${name}.png`, fullPage: true });
  }
  await phone.close();
  ok("360px: no horizontal overflow on 10 screens; keypad fully on screen");
}

// ---------- dark mode ----------
{
  const dark = await newVoiceless({ colorScheme: "dark" });
  await go("#/estudia/3", dark);
  await dark.click('.ca-row[data-b="4"]');
  const bg = await dark.evaluate(() => getComputedStyle(document.body).backgroundColor);
  if (bg !== "rgb(25, 30, 23)") fail(`dark: body should use the Prado dark --bg, got ${bg}`);
  await dark.screenshot({ path: `${SHOTS}/calcula-dark-estudia.png`, fullPage: true });
  await go("#/mapa", dark);
  await dark.screenshot({ path: `${SHOTS}/calcula-dark-mapa.png`, fullPage: true });
  await dark.close();
  ok("dark mode: Prado dark tokens");
}

// ---------- voiced context (stubbed local Spanish voice) ----------
{
  const voiced = await newVoiceless();
  await voiced.addInitScript(() => {
    const fakeVoice = { lang: "es-MX", localService: true, name: "Fake ES" };
    window.__spoken = [];
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [fakeVoice],
        addEventListener: () => {},
        cancel: () => {},
        speak: (u) => { window.__spoken.push({ text: u.text, rate: u.rate }); setTimeout(() => u._cbs?.end?.(), 0); },
      },
    });
    window.SpeechSynthesisUtterance = function (text) {
      this.text = text;
      this._cbs = {};
      this.addEventListener = (ev, fn) => { this._cbs[ev] = fn; };
    };
  });
  const spoken = () => voiced.evaluate(() => window.__spoken.splice(0));
  await go("#/tabla/3", voiced);
  if (!(await voiced.locator('.ca-acts [data-act="escucha"]').count())) fail("voiced: 🎧 Escucha card present");
  await go("#/estudia/3", voiced);
  if ((await voiced.locator(".ca-rows .ca-say").count()) !== 13) fail("voiced: every Estudia row tap-to-hear");
  await voiced.locator(".ca-rows .ca-say").nth(4).click();
  let said = await spoken();
  if (said[0]?.text !== "tres por cuatro es igual a doce") fail(`voiced: row 🔊 said ${JSON.stringify(said)}`);
  await voiced.click(".ca-chant");
  await voiced.waitForFunction(() => document.querySelector(".ca-chant")?.getAttribute("aria-pressed") === "false");
  said = await spoken();
  if (said.length !== 13 || said[1]?.text !== "tres por uno, tres" || said[12]?.text !== "tres por doce, treinta y seis") fail(`voiced: chant ${JSON.stringify(said.slice(0, 3))}…`);
  if (!(await voiced.locator(".ca-skip").count())) fail("voiced: skip-count strip still visible");
  // Escucha round → 🎧 badges, never ⭐
  await go("#/juego/3/escucha", voiced);
  await voiced.waitForSelector(".ca-listen-btn");
  said = await spoken();
  if (!/^¿Cuánto es tres por [a-z]+\?$/.test(said[0]?.text || "")) fail(`voiced: Escucha auto-speaks the question, got ${JSON.stringify(said)}`);
  if (await voiced.locator(".ca-prompt .ca-q").count()) fail("voiced: Escucha must not show the fact");
  await playRound(voiced, "choice");
  const sv = await store(voiced);
  if (sv.best["mul.3.escucha"]?.stars !== 3) fail("voiced: Escucha recorded as 🎧 badges");
  if (!(await voiced.locator(".big-stars .badges").count())) fail("voiced: results show 🎧 badges, not ⭐");
  await go("#/", voiced);
  if (!(await voiced.locator(".total-stars").innerText()).includes("0 / 117 estrellas · 🎧 3/39")) fail(`voiced: badges never in ⭐ (${await voiced.locator(".total-stars").innerText()})`);
  // echo is spoken after an answer (sound on)
  await go("#/juego/5/elige", voiced);
  await spoken();
  const f = await answer(voiced, "choice");
  await voiced.waitForTimeout(50);
  said = await spoken();
  if (!said.some((x) => x.text === frase(f))) fail(`voiced: answer echo spoken, got ${JSON.stringify(said)}`);
  await axeCheck(voiced, "voiced elige feedback");
  await go("#/juego/3/escucha", voiced);
  await axeCheck(voiced, "voiced escucha");
  await voiced.close();
  ok("voiced: Estudia 🔊 rows + 🎶 chant (13 sentences); Escucha auto-speaks, plays to 🎧 badges (not ⭐); echo spoken");
}

// ---------- axe-core gate: zero critical/serious ----------
{
  const ap = await newVoiceless();
  const routes = ["#/", "#/tabla/3", "#/estudia/3", "#/tarjetas/3", "#/juego/3/elige", "#/juego/3/escribe", "#/juego/3/palabras",
    "#/repasa", "#/reloj", "#/mapa", "#/informe"];
  for (const r of routes) {
    await go(r, ap);
    await axeCheck(ap, r);
  }
  await go("#/estudia/3", ap);
  await ap.click('.ca-row[data-b="4"]');
  await axeCheck(ap, "estudia matrix open");
  await go("#/tarjetas/3", ap);
  await ap.click(".ca-flip");
  await axeCheck(ap, "tarjeta flipped");
  await go("#/juego/3/elige", ap);
  await answer(ap, "choice", { wrong: true });
  await ap.waitForSelector(".ca-next");
  await ap.click(".ca-hint-btn");
  await axeCheck(ap, "elige miss + hint");
  await ap.click(".ca-next");
  await playRound(ap, "choice");
  await axeCheck(ap, "round results");
  await go("#/reloj", ap);
  await ap.click('.ca-tchip[data-table="2"]');
  await axeCheck(ap, "reloj setup + nudge");
  await ap.click(".ca-start");
  await ap.waitForSelector(".ca-run-prompt");
  await axeCheck(ap, "reloj run");
  await ap.evaluate(() => { window.__skew += 70000; });
  await ap.waitForSelector(".ca-reloj-results");
  await axeCheck(ap, "reloj results");
  await go("#/repasa", ap);
  await ap.click(".menu-btn");
  await ap.click(".settings-toggle");
  await axeCheck(ap, "menu open");
  await ap.keyboard.press("Escape");
  await ap.click(".ca-borrar");
  await ap.waitForSelector(".ca-erase-confirm");
  await axeCheck(ap, "erase dialog");
  await ap.click(".ca-erase-cancel");
  await go("#/informe", ap);
  await ap.click("h1 .info-btn");
  await ap.waitForSelector(".info-panel");
  await axeCheck(ap, "info dialog");
  await ap.close();
  ok(`axe-core: zero critical/serious across ${routes.length} routes + matrix/flip/miss/results/reloj setup·run·results/menu/erase/info states`);
}

// ---------- wrap up ----------
if (errors.length) fail(`console/page errors: ${JSON.stringify(errors)}`);
await browser.close();
server.close();
if (failures.length) {
  console.error(`\nCALCULA E2E FAILED — ${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nCALCULA E2E PASSED");
