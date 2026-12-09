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
import { STRATEGIES, factHint } from "../../calcula/js/strategies.js";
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
// Seed from the neutral home route: reloading an activity route would re-run
// that screen on boot (e.g. Tarjetas records a visit) and overwrite the seed.
const seed = async (data, p = page) => {
  await p.evaluate(() => { location.hash = "#/"; });
  await p.waitForFunction(() => location.hash === "#/");
  await p.evaluate((d) => localStorage.setItem("calcula.v1", JSON.stringify(d)), data);
  await p.reload();
  await p.waitForSelector(".site-footer");
};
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
  for (const e of ["reloj", "mapa", "informe"]) if (!(await page.locator(`.ca-entry-card[data-entry="${e}"]`).count())) fail(`home: ${e} entry card missing`);
  // NH-9 / CW-10: compact entry row right under the hero
  const quick = await page.locator(".ca-quick .ca-quick-link").evaluateAll((as) => as.map((a) => a.dataset.entry));
  if (JSON.stringify(quick) !== JSON.stringify(["reloj", "mapa", "informe"])) fail(`home: entry row ⏱️ · 🗺️ · 📄, got ${quick}`);
  const qy = (await page.locator(".ca-quick").boundingBox()).y;
  const gy = (await page.locator(".ca-tables").boundingBox()).y;
  if (!(qy < gy)) fail("home: the entry row sits above the 13 table cards");
  if (await page.locator(".ca-sigue").count()) fail("home: no ▶️ Sigue card on a fresh device");
  if (!(await page.locator('.ca-table-card[data-table="3"] .ca-table-known').innerText()).includes("0/13 practicados")) fail("home: honest 'practicados' label");
  // CW-17: route change focuses the new h1
  await page.click('.ca-quick-link[data-entry="mapa"]');
  await page.waitForSelector(".ca-map");
  if ((await page.evaluate(() => document.activeElement?.tagName)) !== "H1") fail("route change: focus moves to the h1");
  await go("#/");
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
  const strat = await page.locator(".ca-strategy").innerText();
  if (!strat.includes(STRATEGIES[3].es)) fail("tabla: strategy card preview");
  // CW-1: ×3 copy is explicit — never "+1"
  if (!strat.includes("Por tres: el doble y suma el número otra vez.") || !strat.includes("then add the number once more") || /uno más/.test(strat)) fail(`tabla: CW-1 ×3 copy, got ${strat}`);
  await go("#/tabla/6");
  const s6 = await page.locator(".ca-strategy").innerText();
  if (!s6.includes("Por seis: por cinco y suma el número otra vez.") || /uno más/.test(s6)) fail(`tabla: CW-1 ×6 copy, got ${s6}`);
  await go("#/tabla/3");
  if ((await page.locator(".ca-chips li").count()) !== 13) fail("tabla: mini mastery row of 13");
  if (!(await page.locator(".ca-reloj-link").count())) fail("tabla: Contrarreloj de esta tabla link");
  // CW-11: printable flash cards from the Tabla screen, table order + Nombre
  if (!(await page.locator(".ca-print-cards-btn").count())) fail("tabla: 🖨️ Tarjetas para imprimir entry");
  const fronts = await page.locator(".ca-print-sheet .ca-cut-front strong").allTextContents();
  if (fronts.length !== 13 || fronts[0] !== "3 × 0" || fronts[12] !== "3 × 12") fail(`tabla: print sheet in table order, got ${fronts.slice(0, 3)}`);
  if (!(await page.locator(".ca-print-sheet").textContent()).includes("Nombre:")) fail("tabla: print sheet has a Nombre line");
  // CW-15: a fact chip opens Estudia with that row's matrix
  await page.click('.ca-chips a.ca-chip[data-b="8"]');
  await page.waitForFunction(() => location.hash === "#/estudia/3");
  await page.waitForSelector('.ca-row[data-b="8"][aria-expanded="true"]');
  if ((await page.locator(".ca-matrix .ca-dot").count()) !== 24) fail("tabla chip → Estudia with the 3×8 matrix open");
  await go("#/tabla/3");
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
  // NH-10: exactly one primary next step (Tarjetas, never opened yet); Contrarreloj dashed
  const prim = await page.locator(".ca-actions .btn.primary").evaluateAll((as) => as.map((a) => a.dataset.act));
  if (JSON.stringify(prim) !== JSON.stringify(["tarjetas"])) fail(`estudia: one primary next step (tarjetas), got ${prim}`);
  if ((await page.locator('.ca-actions [data-act="reloj"]').evaluate((e) => getComputedStyle(e).borderTopStyle)) !== "dashed") fail("estudia: Contrarreloj link is dashed");
  if (!(await page.locator(".ca-actions .ca-print").innerText()).includes("Imprime la tabla")) fail("estudia: print button says Imprime la tabla");
  // CW-18: ×0 commutative copy; CW-15: voiceless skip chips are flat (no pill)
  if (!(await page.locator(".ca-matrix-empty").innerText()).includes("Es lo mismo que 0 × 3")) fail("estudia: ×0 says 'Es lo mismo que 0 × 3'");
  if ((await page.locator(".ca-skip-flat").count()) !== 12 || (await page.locator(".ca-skip-btn").count())) fail("estudia: voiceless skip chips are flat text");
  // the visit is recorded (unscored) for the study nudge / next step
  const sv = await store();
  if (sv.visits?.["mul.3.estudia"]?.n < 1 || Object.keys(sv.best || {}).length) fail(`estudia: unscored visit recorded, never stars: ${JSON.stringify(sv)}`);
  await screenChecks("estudia");
  await go("#/estudia/4");
  const note = await page.locator(".ca-comm-note").innerText();
  if (note.includes("4 × 4 = 4 × 4") || !note.includes("4 × 3 = 3 × 4")) fail(`estudia: CW-18 comm note for the 4s, got ${note}`);
  ok("Estudia: 13 rows, 7×8 Spanish phrase, 3×4 = 12 dots, ×0 explained, strategy, one primary next step, visit recorded");
}

// ---------- Tarjetas ----------
{
  const NOW = await page.evaluate(() => Date.now());
  const facts = {};
  // box 3, last seen 4 days ago → DUE (NH-1: only a due fact is promoted)
  for (let b = 0; b <= 12; b++) facts[`mul:3x${b}`] = { box: 3, seen: 1, right: 1, wrong: 0, at: NOW - 4 * 86400000, msLog: [], ms: null };
  await seed({ best: {}, facts, timed: {} });
  await go("#/tarjetas/3");
  if (!(await page.locator("h1 .info-btn").count())) fail("tarjetas: ℹ️ beside h1");
  if ((await page.locator(".ca-print-sheet .ca-cut").count()) !== 13) fail("tarjetas: printable sheet of 13 cards");
  if (!(await page.locator(".ca-say-aloud").innerText()).includes("Dilo en voz alta")) fail("tarjetas: 🗣️ Dilo en voz alta");
  // card 1: flip by CLICK, ¡Lo sé!
  if ((await page.locator(".progress-text").innerText()) !== "Tarjeta 1 de 13") fail("tarjetas: 'Tarjeta 1 de 13'");
  let f = parseFactId(await page.locator(".ca-card").getAttribute("data-fact"));
  const h0 = (await page.locator(".ca-card").boundingBox()).height;
  await page.click(".ca-flip");
  // NH-13: capture after the reveal animation has finished
  await page.waitForFunction(() => document.querySelector(".ca-back").getAnimations().every((a) => a.playState !== "running"));
  const back = await page.locator(".ca-back").innerText();
  if (!back.includes(String(f.answer)) || !back.includes(frase(f))) fail(`tarjetas: back must show answer + phrase, got ${back}`);
  // CW-5: the card back carries THIS fact's worked hint, not the table's generic tip
  if (!(await page.locator(".ca-back .ca-card-tip").textContent()).includes(factHint(f).es)) fail(`tarjetas: back shows factHint ${factHint(f).es}`);
  const h1 = (await page.locator(".ca-card").boundingBox()).height;
  if (Math.abs(h1 - h0) > 1) fail(`tarjetas: revealing the back must not change the card height (${h0} → ${h1})`);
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
  // NH-6 / CW-12: the count stays "de 13"; the returning card is a separate chip
  if ((await page.locator(".progress-text").innerText()) !== "Tarjeta 4 de 13") fail(`tarjetas: fixed 'de 13', got ${await page.locator(".progress-text").innerText()}`);
  if (!(await page.locator(".ca-extra-chip").innerText()).includes("+1")) fail("tarjetas: ↺ +1 para practicar chip");
  const notYet = `mul:3x${f.b}`;
  let returned = -1;
  for (let k = 0; k < 20 && !(await page.locator(".ca-cards-done").count()); k++) {
    if ((await page.locator(".ca-card").getAttribute("data-fact")) === notYet) {
      returned = k;
      if (!(await page.locator(".ca-card .ca-retry-tag").count())) fail("tarjetas: returning card tagged ↺ Otra vez");
    }
    await page.click(".ca-flip");
    await page.click(".ca-rate-se");
  }
  if (returned < 0) fail("tarjetas: the Todavía no card did not come back");
  else if (returned < 3) fail(`tarjetas: Todavía no must return ≥3 cards later, came back after ${returned}`);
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
  if ((await page.locator(".progress-text").innerText()) !== "Pregunta 1 de 13") fail("elige: 'Pregunta 1 de 13'");
  // CW-5: 💡 Pista = this fact's worked hint with the last result hidden
  {
    const f0 = await currentFact();
    await page.click(".ca-hint-btn");
    const hp = await page.locator(".ca-hint-panel").innerText();
    if (!hp.includes(factHint(f0, { reveal: false }).es)) fail(`elige: Pista shows the worked hint, got ${hp}`);
    await page.click(".ca-hint-btn");
  }
  let missed = null;
  await playRound(page, "choice", {
    missFirst: true,
    onMiss: async (f) => {
      missed = f;
      const fb = await page.locator(".ca-feedback").innerText();
      if (!fb.includes(`La respuesta es ${f.answer}`)) fail(`elige miss: answer missing: ${fb}`);
      if (!(await echoText(page.locator(".ca-feedback .ca-echo"))).includes(`${ecuacion(f)} · ${frase(f)}`)) fail(`elige miss: echo missing: ${fb}`);
      if (!fb.includes(factHint(f).es)) fail(`elige miss: worked hint missing (${factHint(f).es})`);
      if ((await page.locator(".progress-text").innerText()) !== "Pregunta 2 de 13") fail(`elige miss: count stays 'de 13', got ${await page.locator(".progress-text").innerText()}`);
      if (!(await page.locator(".ca-extra-chip").innerText()).includes("↺ +1 para practicar")) fail("elige miss: retry shown as a separate ↺ +1 chip");
      await page.screenshot({ path: `${SHOTS}/calcula-elige-miss.png`, fullPage: true });
    },
  });
  const s = await store();
  if (s.best["mul.3.elige"]?.score !== 12 || s.best["mul.3.elige"]?.stars !== 2) fail(`elige: the re-queued retry must be unscored (12/13 → 2★), got ${JSON.stringify(s.best["mul.3.elige"])}`);
  if (s.facts[`mul:3x${missed.b}`]?.wrong !== 1 || s.facts[`mul:3x${missed.b}`]?.seen !== 1) fail("elige: recordFact on first attempts only");
  if (Object.keys(s.facts).length !== 13) fail("elige: every fact recorded once");
  if (!(await page.locator(".results .ca-misses").innerText()).includes(frase(missed))) fail("elige results: miss listed with its echo");
  // CW-14: the next step sits directly under the stars
  const order = await page.locator(".ca-results > *").evaluateAll((ns) => ns.map((n) => n.className));
  if (order.indexOf("result-actions ca-primary-next") !== order.indexOf("big-stars") + 1) fail(`results: primary next under the stars, got ${order}`);
  await screenChecks("elige-results");
  // CW-7: ▶️ Sigue — the table just played, its next step (Tarjetas: never opened since the reset)
  await go("#/");
  // wait for the Sigue card's text to render (hash routing re-renders after the
  // footer from the previous screen already matched go()'s wait)
  await page.waitForSelector('.ca-sigue:has-text("Sigue con la tabla del 3")', { timeout: 5000 }).catch(() => {});
  const sig = page.locator(".ca-sigue");
  if ((await sig.getAttribute("data-table")) !== "3" || (await sig.getAttribute("data-act")) !== "tarjetas" || !(await sig.innerText()).includes("Sigue con la tabla del 3")) fail(`home: ▶️ Sigue card, got ${await sig.count() ? await sig.innerText() : "none"} | count=${await sig.count()} | url=${page.url()} | html=${await page.evaluate(() => [...document.querySelectorAll(".ca-sigue")].map((n) => n.outerHTML).join(" ¦ "))} | h1=${await page.locator("h1").first().innerText().catch(() => "?")}`);
  if (await page.locator(".start-here").count()) fail("home: ¡Empieza aquí! only when nothing has been played");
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
// NH-1: Elige ×2 → Escribe ×2 → Palabras on ONE day never reaches 🌳 (box ≤ 2)
{
  const s = await store();
  const boxes = Object.entries(s.facts).filter(([id]) => id.startsWith("mul:3x")).map(([, e]) => e.box);
  if (boxes.length !== 13 || boxes.some((b) => b > 2)) fail(`NH-1: same-day rounds must leave table 3 at box ≤ 2, got ${boxes}`);
  await go("#/tabla/3");
  if (await page.locator(".ca-chip.ca-m-fluent").count()) fail("NH-1: no 🌳 on the first day");
  if (!(await page.locator(".ca-today").innerText()).includes("¡Hoy la sabes! Vuelve mañana para que crezca.")) fail("NH-1: Tabla celebrates the day");
  ok("NH-1: five same-day rounds leave table 3 at box 2 (no 🌳) + '¡Hoy la sabes!'");
}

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
const brandColor = (p = page) => p.evaluate(() => {
  const d = document.createElement("div");
  d.style.background = "var(--brand)";
  document.body.append(d);
  const c = getComputedStyle(d).backgroundColor;
  d.remove();
  return c;
});
/** Answer the current Contrarreloj item by keyboard; wait until it is gone. */
async function runAnswer(p, { wrong = false } = {}) {
  const f = await currentFact(p, ".ca-run-prompt");
  await p.keyboard.type(String(wrong ? f.answer + 1 : f.answer));
  await p.keyboard.press("Enter");
  await p.waitForFunction((id) => !document.querySelector(`.ca-run-prompt[data-fact="${id}"]`), `mul:${f.a}x${f.b}`);
  return f;
}
{
  await go("#/reloj");
  if (!(await page.locator("h1 .info-btn").count())) fail("reloj: ℹ️ beside h1");
  // NH-3: never an empty setup — the table played last is preselected
  if ((await page.locator('.ca-tchip[aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.dataset.table))).join() !== "3") fail("reloj: last-played table (3) preselected");
  if ((await page.locator('.ca-mode-opt[data-value="elige"]').innerText()).includes("✅")) fail("reloj: CW-13 '🔢 Opciones', not ✅");
  const timeOpts = await page.locator(".ca-time-opt").evaluateAll((bs) => bs.map((b) => b.dataset.value));
  if (JSON.stringify(timeOpts) !== JSON.stringify(["60", "120", "180", "300", "calma"])) fail(`reloj: time limits ${timeOpts}`);
  // Ninguna → aria-disabled start + inline hint; tapping start goes to the chips
  await page.click('.ca-shortcut:has-text("Ninguna")');
  if ((await page.locator(".ca-start").getAttribute("aria-disabled")) !== "true") fail("reloj: start is aria-disabled with no table");
  if (!(await page.locator(".ca-pick-hint").isVisible())) fail("reloj: inline 'Toca una tabla' hint");
  await page.locator(".ca-start").click({ force: true }); // aria-disabled stays tappable
  if ((await page.evaluate(() => document.activeElement?.dataset?.table)) !== "0") fail("reloj: disabled start focuses the first table chip");
  if ((await page.evaluate(() => location.hash)) !== "#/reloj") fail("reloj: disabled start does not navigate");
  await page.click('.ca-tchip[data-table="3"]');
  await page.click('.ca-tchip[data-table="8"]');
  if ((await page.locator('.ca-time-opt[aria-pressed="true"]').getAttribute("data-value")) !== "120") fail("reloj: 3 + 8 → default 2 min");
  if ((await page.locator('.ca-clock-opt[aria-pressed="true"]').getAttribute("data-value")) !== "barra") fail("reloj: clock default = barra");
  if ((await page.locator('.ca-mode-opt[aria-pressed="true"]').getAttribute("data-value")) !== "escribe") fail("reloj: keypad default");
  const nudge = await page.locator(".ca-nudge").innerText();
  if (!nudge.includes("¿Estudiamos primero la tabla del 8?")) fail(`reloj: soft nudge for the unstudied table 8, got "${nudge}"`);
  if (!(await page.locator('.ca-nudge a[href="#/estudia/8"]').count())) fail("reloj: nudge links Estudia");
  if (!(await page.locator(".ca-summary").innerText()).includes("26 preguntas · 2 min")) fail("reloj: summary '26 preguntas · 2 min'");
  // CW-9: an Estudia visit counts — the nudge goes away
  await page.click('.ca-nudge a[href="#/estudia/8"]');
  await page.waitForSelector(".ca-rows");
  await go("#/reloj");
  if (await page.locator(".ca-nudge").isVisible()) fail("reloj: no study nudge once Estudia was visited (CW-9)");
  if ((await page.locator('.ca-tchip[aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.dataset.table))).join() !== "3,8") fail("reloj: setup remembered this session");
  await screenChecks("reloj-setup");
  await page.screenshot({ path: `${SHOTS}/calcula-reloj-setup.png`, fullPage: true });

  // run 1: complete before expiry, one deliberate miss; the clock pauses during feedback
  await page.click(".ca-start");
  await page.waitForSelector(".ca-run-prompt");
  if (!(await page.locator(".ca-timebar").count())) fail("reloj run: shrinking bar shown (default)");
  if (await page.locator(".ca-timesecs:visible").count()) fail("reloj run: barra shows no digits");
  if (!(await page.locator(".ca-run-prompt .info-btn").count())) fail("reloj run: ℹ️ in the prompt corner");
  // CW-2: labelled ⏱️ Tiempo, NOT the brand-green progress colour
  if (!(await page.locator(".ca-timer-bar .ca-time-label").innerText()).includes("⏱️ Tiempo")) fail("reloj: visible '⏱️ Tiempo / Time' label");
  const brand = await brandColor();
  const fillC = await page.locator(".ca-timefill").evaluate((e) => getComputedStyle(e).backgroundColor);
  if (fillC === brand) fail("reloj: the time bar must look different from the green progress bar");
  if ((await page.locator(".ca-run-progress").innerText()) !== "Pregunta 1 de 26") fail("reloj: 'Pregunta 1 de 26' is the progress");
  for (let k = 0; k < 26; k++) {
    const f = await currentFact(page, ".ca-run-prompt");
    await page.keyboard.type(String(k === 0 ? f.answer + 1 : f.answer));
    await page.keyboard.press("Enter");
    if (k === 0) {
      await page.waitForSelector(".ca-flash-miss");
      if (!(await page.locator(".ca-flash").innerText()).includes(String(f.answer))) fail("reloj: a miss shows the right numeral (~1 s)");
      // NH-4: 3 "minutes" pass on the clock while the correction shows — none of it counts
      await page.evaluate(() => { window.__skew += 180000; });
    }
    await page.waitForFunction((id) => !document.querySelector(`.ca-run-prompt[data-fact="${id}"]`), `mul:${f.a}x${f.b}`);
    if (k === 0 && !(await page.locator(".ca-reloj-results").count())) await page.waitForSelector(".ca-run-prompt");
    if (k === 0) {
      if (await page.locator(".ca-reloj-results").count()) fail("NH-4: time during the miss flash must not end the run");
      const wp = await page.locator(".ca-timefill").evaluate((e) => parseFloat(e.style.width));
      if (!(wp > 90)) fail(`NH-4: the bar must not move during feedback, got ${wp}%`);
    }
  }
  await page.waitForSelector(".ca-reloj-results");
  await page.evaluate(() => { window.__skew = 0; });
  let res = await page.locator(".ca-reloj-results").innerText();
  if (!res.includes("25 de 26 bien") || !res.includes("Respondiste 26 de 26")) fail(`reloj results: accuracy over answered, got ${res.slice(0, 200)}`);
  if (!(await page.locator(".ca-best-new").innerText()).includes("¡Tu mejor marca! 25 bien en 2 min")) fail("reloj: first run = '🏆 ¡Tu mejor marca! 25 bien en 2 min'");
  // NH-17: one run is not a chart
  if ((await page.locator(".ca-hbar").count()) || !(await page.locator(".ca-history-first").innerText()).includes("Juega otra vez para ver tu progreso")) fail("reloj: first run shows the text line, not a 1-bar chart");
  if (res.includes("Datos/min") || res.includes("/min")) fail("reloj: facts/min only in the Informe");
  if (await page.locator(".ca-calma-again").count()) fail("reloj: no Modo calma offer after a calm 96% run");
  await screenChecks("reloj-results");
  await page.screenshot({ path: `${SHOTS}/calcula-reloj-results.png`, fullPage: true });
  // ✏️ Corrige tus errores — the fact's own worked hint + "Antes escribiste"
  await page.click(".ca-fix-start");
  await page.waitForSelector(".ca-fix-prompt");
  const ff = await currentFact(page, ".ca-fix-prompt");
  const fixTxt = await page.locator(".ca-fix .ca-fix-hint").innerText();
  if (!fixTxt.includes(factHint(ff, { reveal: false }).es)) fail(`corrige: worked hint for the fact, got ${fixTxt}`);
  if (!fixTxt.includes(`Antes escribiste ${ff.answer + 1}`) || !fixTxt.includes(`You answered ${ff.answer + 1}`)) fail(`corrige: 'Antes escribiste', got ${fixTxt}`);
  await page.keyboard.type(String(ff.answer));
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ca-fix .ca-echo");
  if (!(await echoText(page.locator(".ca-fix .ca-echo"))).includes(`${ecuacion(ff)} · ${frase(ff)}`)) fail("corrige: Spanish echo");
  await page.click(".ca-fix-next");
  await page.waitForSelector(".ca-fix-done");
  // 🃏 Practica estas (a deck of one) + "Una vuelta más" for a not-yet card
  await page.click(".ca-practica");
  await page.waitForSelector(".ca-card");
  if ((await page.locator(".ca-card").getAttribute("data-fact")) !== `mul:${ff.a}x${ff.b}`) fail("practica estas: the missed fact's card");
  if ((await page.locator(".progress-text").innerText()) !== "Tarjeta 1 de 1") fail("practica estas: just the misses");
  await page.click(".ca-flip");
  await page.click(".ca-rate-todavia");
  await page.waitForSelector(".ca-vuelta");
  if (await page.locator(".ca-card").count()) fail("tarjetas: a not-yet LAST card never repeats immediately (Una vuelta más first)");
  await page.click(".ca-vuelta-go");
  await page.waitForSelector(".ca-card .ca-retry-tag");
  ok("Contrarreloj run 1: preselect, aria-disabled start, 3+8 → 2 min, nudge cleared by Estudia, amber ⏱️ Tiempo bar, clock paused during the miss, best 'bien en 2 min', first-run text, Corrige + Antes escribiste, Una vuelta más");

  // run 2: expires with NOTHING answered → no 🏆, no history, kind Modo calma link
  await go("#/reloj/jugar");
  await page.waitForSelector(".ca-run-prompt");
  await page.evaluate(() => { window.__skew += 110000; });
  await page.waitForTimeout(400);
  const late = await page.locator(".ca-timefill").evaluate((e) => getComputedStyle(e).backgroundColor);
  if (late !== fillC) fail(`reloj: the bar must not change colour near the end (${fillC} → ${late})`);
  const w = await page.locator(".ca-timefill").evaluate((e) => parseFloat(e.style.width));
  if (!(w > 0 && w < 15)) fail(`reloj: bar should have shrunk to ~8%, got ${w}`);
  await page.evaluate(() => { window.__skew += 15000; });
  await page.waitForSelector(".ca-reloj-results");
  res = await page.locator(".ca-reloj-results").innerText();
  if (!res.includes("no contestaste ninguna") || !res.includes("Respondiste 0 de 26") || !res.includes("26 sin tiempo")) fail(`reloj 0 answered: ${res.slice(0, 300)}`);
  if (await page.locator(".ca-best, .ca-hbar, .ca-history-first").count()) fail("reloj 0 answered: no 🏆 / best line / chart");
  if (!(await page.locator(".ca-calma-again").innerText()).includes("Prueba sin reloj")) fail("reloj 0 answered: 🌿 Prueba sin reloj link");
  if (!(await page.locator(".ca-reloj-results .lola-wrap svg").getAttribute("class")).includes("is-idle")) fail("reloj 0 answered: Lola idle");
  let t = (await store()).timed["mul|3,8|120"];
  if (t?.history?.length !== 1 || t?.plays !== 1) fail(`reloj 0 answered: no history entry, got ${JSON.stringify(t)}`);

  // run 3: expires after 3 answers → lead with what she did + calm rerun
  await page.evaluate(() => { window.__skew = 0; });
  await go("#/reloj/jugar");
  await page.waitForSelector(".ca-run-prompt");
  for (let k = 0; k < 3; k++) await runAnswer(page);
  await page.evaluate(() => { window.__skew += 125000; });
  await page.waitForSelector(".ca-reloj-results");
  res = await page.locator(".ca-reloj-results").innerText();
  if (!res.includes("¡Contestaste 3! 3 bien ✓") || !res.includes("Respondiste 3 de 26") || !res.includes("23 sin tiempo")) fail(`reloj expiry headline: ${res.slice(0, 300)}`);
  if (!(await page.locator(".ca-best-chase").innerText()).includes("Tu mejor marca: 25 bien en 2 min — ¡a por ella!")) fail("reloj: meet-or-beat line vs personal best");
  if ((await page.locator(".ca-hbar").count()) !== 2) fail("reloj: history shows 2 runs (the 0-answered run is not one)");
  t = (await store()).timed["mul|3,8|120"];
  if (t?.correct !== 25 || t?.history?.length !== 2 || t?.plays !== 2) fail(`reloj: storage ${JSON.stringify(t)}`);
  await axeCheck(page, "reloj expired results");
  await page.evaluate(() => { window.__skew = 0; });
  await page.click(".ca-calma-again");
  await page.waitForSelector(".ca-run-prompt");
  if (!(await page.locator(".ca-timer-calma").count()) || (await page.locator(".ca-run-progress").innerText()) !== "Pregunta 1 de 26") fail("reloj: 🌿 Prueba sin reloj reruns the same tables with no clock");
  ok("Contrarreloj runs 2–3: 0 answered → no 🏆/history + kind calma link; expiry → '¡Contestaste 3!' over answered, chase line, 🌿 Prueba sin reloj");

  // NH-5: leaving mid-run asks first; 🏁 Terminar finishes early
  await runAnswer(page);
  await page.click('.crumbs a[href="#/reloj"]');
  await page.waitForSelector(".ca-stay");
  if ((await page.evaluate(() => document.activeElement?.className)).includes("ca-stay") === false) fail("leave dialog: Seguir jugando is focused (safe default)");
  if (!(await page.locator(".info-panel").innerText()).includes("¿Salir? Perderás esta vuelta.")) fail("leave dialog copy");
  await axeCheck(page, "leave dialog");
  await page.click(".ca-stay");
  if ((await page.evaluate(() => location.hash)) !== "#/reloj/jugar" || !(await page.locator(".ca-run-prompt").count())) fail("leave dialog: Seguir jugando stays in the run");
  await page.click(".menu-btn");
  await page.click('.menu-panel a.menu-link[href="#/"]');
  await page.waitForSelector(".ca-leave");
  await page.click(".ca-leave");
  await page.waitForFunction(() => location.hash === "#/" || location.hash === "");
  await page.waitForSelector(".ca-tables");
  await go("#/reloj/jugar");
  await page.waitForSelector(".ca-run-prompt");
  await runAnswer(page);
  await runAnswer(page, { wrong: true });
  await page.click(".ca-end");
  await page.waitForSelector(".ca-reloj-results");
  res = await page.locator(".ca-reloj-results").innerText();
  if (!res.includes("1 de 2 bien") || !res.includes("Respondiste 2 de 26") || !res.includes("24 sin responder")) fail(`🏁 Terminar: ${res.slice(0, 300)}`);
  ok("NH-5: crumbs/☰ ask '¿Salir?' (Seguir stays, Salir leaves); 🏁 Terminar → '24 sin responder'");

  // CW-6: Corrige for 4 × 0 uses the ×0 rule (never 'doble del doble')
  await go("#/reloj");
  await page.click('.ca-shortcut:has-text("Ninguna")');
  await page.click('.ca-tchip[data-table="4"]');
  await page.click('.ca-time-opt[data-value="calma"]');
  if (await page.locator(".ca-clock-sec").isVisible()) fail("reloj: clock display hidden for Modo calma");
  await page.click(".ca-start");
  await page.waitForSelector(".ca-run-prompt");
  if (await page.locator(".ca-timebar, [role=timer], .ca-timesecs:visible").count()) fail("Modo calma: no clock");
  if (!(await page.locator(".ca-timer-calma").count())) fail("Modo calma: calm label");
  // ⏭️ Pasa re-queues
  const f0 = await currentFact(page, ".ca-run-prompt");
  await page.click(".ca-pass");
  const f1 = await currentFact(page, ".ca-run-prompt");
  if (f1.a === f0.a && f1.b === f0.b) fail("Pasa: moves on");
  for (let k = 0; k < 13; k++) {
    const f = await currentFact(page, ".ca-run-prompt");
    await runAnswer(page, { wrong: f.b === 0 });
  }
  await page.waitForSelector(".ca-reloj-results");
  await page.click(".ca-fix-start");
  await page.waitForSelector(".ca-fix-prompt");
  const fz = await page.locator(".ca-fix .ca-fix-hint").innerText();
  if (!fz.includes("4 × 0 = ?: cualquier número por cero es cero.") || fz.includes("doble")) fail(`corrige 4 × 0: the ×0 rule, got ${fz}`);
  ok("Modo calma: no clock; ⏭️ Pasa; Corrige 4 × 0 → ×0 rule");
}

// ---------- Mapa ----------
await go("#/mapa");
{
  if ((await page.locator(".ca-cell").count()) !== 169) fail("mapa: 169 cells");
  if ((await page.locator(".ca-map thead th").count()) !== 14 || (await page.locator(".ca-map tbody th").count()) !== 13) fail("mapa: header row/column 0–12");
  if ((await page.locator(".ca-legend li").count()) !== 5) fail("mapa: legend of 4 mastery levels + 🔄");
  const lab = await page.locator('.ca-cell[href="#/tabla/3"]').nth(4).getAttribute("aria-label");
  if (!/^3 por 4 es 12: (nuevo|aprendiendo|creciendo|dominado)/.test(lab)) fail(`mapa: aria-label ${lab}`);
  // NH-7: 5 × 3 was never played, but 3 × 5 was → the mirror's colour + 🔄 + aria text
  const m53 = page.locator('.ca-cell[aria-label^="5 por 3 es 15"]');
  if (!(await m53.locator(".ca-mirror-mark").count()) || !(await m53.getAttribute("aria-label")).endsWith("(por 3 × 5)") || (await m53.getAttribute("data-m")) === "new") fail(`mapa: mirror mastery for 5 × 3, got ${await m53.getAttribute("aria-label")}`);
  if (await page.locator('.ca-cell[aria-label^="3 por 5 es 15"] .ca-mirror-mark').count()) fail("mapa: the played fact itself has no 🔄");
  if (!(await page.locator(".ca-map-note").innerText()).includes("91 datos")) fail("mapa: 91-facts note stays true");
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
  const tr = await page.locator('.ca-timed-table tr[data-sig="mul|3,8|120"]').innerText();
  if (!tr.includes("25/26") || !tr.includes("2 min")) fail(`informe: timed best row, got ${tr}`);
  // NH-11 / CW-10: trouble facts — the 4 × 0 miss is listed with its count
  const tz = page.locator('.ca-trouble li[data-fact="mul:4x0"]');
  if (!(await tz.count()) || !(await tz.innerText()).includes("4 × 0 = 0 · 1 fallo")) fail("informe: 🌱 Datos difíciles lists '4 × 0 = 0 · 1 fallo'");
  if ((await page.locator(".ca-trouble li").count()) > 12) fail("informe: at most 12 trouble facts");
  // NH-11: voiceless and no badges earned → no 🎧 column/total
  if ((await page.locator(".ca-badge-cell").count()) || (await page.locator(".report-total").innerText()).includes("🎧")) fail("informe: 🎧 hidden voiceless with none earned");
  if (!(await page.locator("h1 .info-btn").count())) fail("informe: ℹ️ beside h1");
  if (!(await page.locator(".report-note").innerText()).includes("solo en este dispositivo")) fail("informe: privacy note");
  await screenChecks("informe");
  await page.screenshot({ path: `${SHOTS}/calcula-informe.png`, fullPage: true });
  ok("Informe: ⭐ per table × activity, timed bests with facts/min, trouble facts, no 🎧 voiceless, privacy note");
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
  // NH-3 / CW-3: fresh device → table 2 preselected; sticky start bar on screen; Enter starts
  await phone.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await phone.reload();
  await go("#/reloj", phone);
  if ((await phone.locator('.ca-tchip[aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.dataset.table))).join() !== "2") fail("360px reloj: fresh device preselects the 2s");
  const sb = await phone.locator(".ca-start").boundingBox();
  if (!sb || sb.y < 0 || sb.y + sb.height > 740) fail(`360px reloj: ▶️ ¡Empezar! visible without scrolling (${JSON.stringify(sb)})`);
  if (!(await phone.locator(".ca-start-row .ca-summary").innerText()).includes("13 preguntas · 1 min")) fail("360px reloj: sticky summary '13 preguntas · 1 min'");
  await phone.screenshot({ path: `${SHOTS}/calcula-360-reloj-sticky.png` });
  await phone.evaluate(() => document.activeElement?.blur());
  await phone.keyboard.press("Enter");
  await phone.waitForSelector(".ca-run-prompt");
  ok("360px Contrarreloj: preselected ×2, sticky start in view at 740px, Enter starts");
  // CW-8: each new item brings the round header back into view
  await go("#/juego/7/escribe", phone);
  await phone.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await answer(phone, "keys");
  await phone.click(".ca-next");
  await phone.waitForTimeout(700);
  const hb = await phone.locator(".ca-play-header").boundingBox();
  if (!hb || hb.y < 0 || hb.y > 740) fail(`360px escribe: header back in view on the next item (${JSON.stringify(hb)})`);
  // NH-8: Mapa sticky headers + swipe cue + right fade
  await go("#/mapa", phone);
  if ((await phone.locator(".ca-map thead th").first().evaluate((e) => getComputedStyle(e).position)) !== "sticky") fail("360px mapa: sticky header row");
  if ((await phone.locator(".ca-map tbody th").first().evaluate((e) => getComputedStyle(e).position)) !== "sticky") fail("360px mapa: sticky first column");
  if (!(await phone.locator(".ca-swipe-hint").isVisible())) fail("360px mapa: 👉 Desliza para ver más");
  if (!(await phone.locator(".ca-map-wrap.ca-more-right").count())) fail("360px mapa: right-edge fade while more columns hide");
  await phone.locator(".ca-map-scroll").evaluate((e) => { e.scrollLeft = 400; e.scrollTop = 300; e.dispatchEvent(new Event("scroll")); });
  const th = await phone.locator(".ca-map tbody tr").nth(8).locator("th").boundingBox();
  const sc = await phone.locator(".ca-map-scroll").boundingBox();
  if (!th || Math.abs(th.x - sc.x) > 4) fail(`360px mapa: row header stays at the left edge while scrolling (${th?.x} vs ${sc?.x})`);
  await phone.screenshot({ path: `${SHOTS}/calcula-360-mapa-scrolled.png` });
  ok("360px: header back in view per item; Mapa sticky row/col headers, swipe cue, edge fade");
  // NH-16: kbd hints hidden on a touch-only device
  const touch = await newVoiceless({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await go("#/juego/3/elige", touch);
  if (await touch.locator(".ca-choice kbd").first().isVisible()) fail("touch: keyboard hint chips hidden on coarse pointers");
  await touch.close();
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


// Real-Chrome-like speech stub: voices arrive LATE (getVoices() → [] until a
// voiceschanged event), optional "end" never fires, cancel() calls counted.
const lateVoiceStub = ({ delay = 400, fireEnd = true } = {}) => `(() => {
  const fakeVoice = { lang: "es-MX", localService: true, name: "Fake ES" };
  let voices = [];
  const listeners = [];
  window.__spoken = []; window.__cancels = 0;
  const synth = {
    speaking: false, pending: false,
    getVoices: () => voices,
    addEventListener: (ev, fn) => { if (ev === "voiceschanged") listeners.push(fn); },
    removeEventListener: (ev, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
    cancel: () => { window.__cancels++; },
    resume: () => {},
    speak: (u) => { window.__spoken.push({ text: u.text, at: Date.now() }); ${fireEnd ? "setTimeout(() => u._cbs?.end?.(), 0);" : ""} },
  };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; this._cbs = {}; this.addEventListener = (ev, fn) => { this._cbs[ev] = fn; }; };
  setTimeout(() => { voices = [fakeVoice]; for (const fn of listeners.slice()) fn(); }, ${delay});
})()`;

// ---------- audio regression (2026-12-02): late voices, lost "end" events ----------
{
  // (a) voices arrive 400 ms after load — audio UI must appear without navigating
  const late = await newVoiceless();
  await late.addInitScript(lateVoiceStub({ delay: 400 }));
  await go("#/estudia/3", late);
  await late.waitForSelector(".ca-rows .ca-say", { timeout: 5000 }).catch(() => {});
  if ((await late.locator(".ca-rows .ca-say").count()) !== 13) fail("audio: Estudia 🔊 must appear when voices load late (Chrome)");
  if (!(await late.locator(".ca-chant").count())) fail("audio: 🎶 chant must appear when voices load late");
  await go("#/tabla/3", late);
  if (!(await late.locator('.ca-acts [data-act="escucha"]').count())) fail("audio: 🎧 Escucha card must appear when voices load late");
  // (c) a tap while idle must not cancel() first (Chrome drops the next utterance)
  await go("#/estudia/3", late);
  await late.waitForSelector(".ca-rows .ca-say");
  await late.evaluate(() => { window.__cancels = 0; window.__spoken = []; });
  await late.locator(".ca-rows .ca-say").nth(4).click();
  const tap = await late.evaluate(() => ({ cancels: window.__cancels, spoken: window.__spoken.map((x) => x.text) }));
  if (tap.cancels !== 0) fail(`audio: idle tap must not cancel() first (got ${tap.cancels})`);
  if (tap.spoken[0] !== "tres por cuatro es igual a doce") fail(`audio: row 🔊 said ${JSON.stringify(tap.spoken)}`);
  await late.close();

  // (b) "end" never fires (Chrome GC quirk) — the chant must keep going via the watchdog
  const lost = await newVoiceless();
  await lost.addInitScript(lateVoiceStub({ delay: 0, fireEnd: false }));
  await go("#/estudia/3", lost);
  await lost.waitForSelector(".ca-chant");
  await lost.click(".ca-chant");
  await lost.waitForFunction(() => window.__spoken.length >= 3, null, { timeout: 20000 }).catch(() => {});
  const n = await lost.evaluate(() => window.__spoken.length);
  if (n < 3) fail(`audio: chant stalled after ${n} line(s) when "end" never fires`);
  await lost.click(".ca-chant"); // stop
  await lost.close();
  ok("audio: late Chrome voices show 🔊/chant/🎧 without navigation; idle taps don't cancel; chant survives lost end events");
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
    "#/repasa", "#/reloj", "#/mapa", "#/informe", "#/"];
  for (const r of routes) {
    await go(r, ap);
    await axeCheck(ap, r);
  }
  await go("#/estudia/3", ap);
  await ap.click('.ca-row[data-b="4"]');
  await axeCheck(ap, "estudia matrix open");
  await go("#/tarjetas/3", ap);
  await ap.click(".ca-flip");
  await ap.waitForFunction(() => document.querySelector(".ca-back").getAnimations().every((a) => a.playState !== "running"));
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
  await ap.click('.ca-shortcut:has-text("Ninguna")');
  await axeCheck(ap, "reloj setup, nothing picked");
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
  // CW-17: a 3 px brand ring on keyboard focus of a secondary .btn
  await go("#/tabla/3", ap);
  await ap.locator(".ca-print-cards-btn").focus();
  await ap.keyboard.press("Shift+Tab");
  await ap.keyboard.press("Tab");
  const ring = await ap.locator(".ca-print-cards-btn").evaluate((e) => `${getComputedStyle(e).outlineStyle} ${getComputedStyle(e).outlineWidth}`);
  if (ring !== "solid 3px") fail(`focus ring: 3px solid on .btn, got ${ring}`);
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
