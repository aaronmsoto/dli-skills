/**
 * 🔢 Calcula — UI shell (binding spec: docs/CALCULA.md). Hash routes:
 *   #/                       Inicio (Lola, ⭐ x/117, 🔁 Repasa hoy, Ruta sugerida, 13 tables)
 *   #/tabla/<t>              table screen (activity cards, strategy, mastery row)
 *   #/estudia/<t>            📖 Estudia (rows, dot arrays, chant, strategy) — unscored
 *   #/tarjetas/<t>           🃏 Tarjetas (flip + 3-way self-rating → Leitner) — unscored
 *   #/tarjetas/practica      🃏 the misses of the last ⏱️ run ("Practica estas")
 *   #/juego/<t>/<act>        ✅ elige · ✏️ escribe · 🔤 palabras (⭐) · 🎧 escucha (badges)
 *   #/repasa                 🔁 mixed review of due facts — no stars
 *   #/reloj · #/reloj/jugar  ⏱️ Contrarreloj setup · run + results (calcula/js/reloj.js)
 *   #/mapa                   🗺️ 13×13 fluency chart
 *   #/informe                📄 printable report
 * Shared (relative imports): js/menu.js (☰ + el()), js/mascot.js (Lola),
 * js/audio.js (clips + TTS), js/storage.js (settings via ./storage.js),
 * js/beacon.js (aggregate page views, calcula-* names).
 * Time is read through `now()` so the e2e suite can drive the clock
 * (window.__calculaNow); nothing here reads Date.now() directly.
 */
import { palabra, numeral, expresion, frase, pregunta, ecuacion } from "./numeros.js";
import {
  TABLES, RUTA, ACTIVITIES, STAR_ACTS, LISTEN_ACT, STARS_PER_TABLE, TOTAL_STARS, CALCULO_CAP,
  actMeta, tableFacts, factId, parseFactId, makeItem, shuffle, isFactDue, mastery, tableMastery,
  buildElige, buildEscribe, buildPalabras, buildEscucha, buildRepasa, repasaPriority,
} from "./facts.js";
import { STRATEGIES, commutativeHint, factHint } from "./strategies.js";
import * as store from "./storage.js";
import { STANDARDS_INFO } from "./standards-info.js";
import { createKeypad } from "./keypad.js";
import { renderRelojSetup, renderRelojRun } from "./reloj.js";
import { el, createMenuButton } from "../../js/menu.js";
import { speak, ttsAvailable, hasClip, initClips, voicesSettled, onVoicesChange } from "../../js/audio.js";
import { createLola } from "../../js/mascot.js";
import { pageView } from "../../js/beacon.js";

const OP = "mul";
const MATH_STD = { href: "https://www.thecorestandards.org/Math/Content/3/OA/", label: "Common Core (Matemáticas)" };
const PRAISE = ["¡Muy bien!", "¡Excelente!", "¡Genial!", "¡Fantástico!", "¡Perfecto!", "¡Súper!"];
const AUTO_ADVANCE_MS = 1200;
const DAY_MS = 24 * 60 * 60 * 1000;
const BUILDERS = { elige: buildElige, escribe: buildEscribe, palabras: buildPalabras, escucha: buildEscucha };
const GAME_ACTS = ["elige", "escribe", "palabras", "escucha"];
// Mapa / mastery: colour + a growth glyph + words — never colour alone.
const MASTERY = {
  new: { es: "nuevo", en: "new", glyph: "" },
  learning: { es: "aprendiendo", en: "learning", glyph: "🌱" },
  growing: { es: "creciendo", en: "growing", glyph: "🌿" },
  fluent: { es: "dominado", en: "fluent", glyph: "🌳" },
};
const MASTERY_ORDER = ["fluent", "growing", "learning", "new"];

const app = document.getElementById("app");
const live = document.getElementById("live");

/** The injectable clock (e2e sets window.__calculaNow). */
const now = () => (typeof window.__calculaNow === "function" ? window.__calculaNow() : Date.now());

// ------------------------------------------------------------ audio gating

/** Rule 1: a 🔊 renders only when THIS text can be heard. */
const speakable = (text) => !!text && (ttsAvailable() || hasClip(text));
const soundOn = () => !!store.getSettings().sound;
/** say() honors the sound setting; 🎧 Escucha prompts call speak() directly. */
function say(text, rate = 0.85) {
  if (soundOn() && speakable(text)) return speak(text, rate);
  return Promise.resolve();
}
const anyAudio = () => ttsAvailable();
const escuchaAvailable = (t) => tableFacts(OP, t).every((f) => speakable(pregunta(f)));

/** A muted 🔊 tap is never silent-and-invisible (Cuentos NH-2). */
let toastTimer = 0;
function onMuted(replay) {
  document.querySelector(".ca-toast")?.remove();
  clearTimeout(toastTimer);
  const toast = el("div", { class: "ca-toast no-print", role: "status" },
    el("span", {}, "🔇 El sonido está apagado. ", el("span", { class: "h-en", lang: "en" }, "Sound is off.")),
    el("button", {
      class: "btn primary ca-unmute", type: "button",
      onclick: () => {
        store.setSetting("sound", true);
        for (const sw of document.querySelectorAll(".sound-toggle")) sw.setAttribute("aria-checked", "true");
        toast.remove();
        replay?.();
      },
    }, "🔊 Encender ", el("span", { class: "h-en", lang: "en" }, "Turn on")));
  const arm = () => {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (!toast.matches(":hover, :focus-within")) toast.remove(); else arm(); }, 3000);
  };
  document.body.append(toast);
  arm();
}
function sayGated(text, rate) {
  if (soundOn()) return say(text, rate);
  onMuted(() => say(text, rate));
  return Promise.resolve();
}
function sayBtn(text, label = `Escuchar: ${text}`) {
  if (!speakable(text)) return null;
  return el("button", { class: "ca-say", type: "button", "aria-label": `${label} / Listen`, onclick: () => sayGated(text) }, "🔊");
}

// ------------------------------------------------------------ small helpers

function announce(msg) {
  live.textContent = "";
  requestAnimationFrame(() => (live.textContent = msg));
}
function mount(...nodes) {
  app.append(...nodes.flat().filter(Boolean));
}
/** replaceChildren that drops null/false children (never "null" text). */
function fill(node, ...kids) {
  node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
  return node;
}
const en = (t) => el("span", { class: "h-en", lang: "en" }, ` ${t}`);
function ssGet(k) {
  try { return sessionStorage.getItem(k); } catch { return null; }
}
function ssSet(k, v) {
  try { sessionStorage.setItem(k, v); } catch { /* private mode */ }
}
function suppressHover(container) {
  container.classList.add("no-hover");
  container.addEventListener("pointermove", () => container.classList.remove("no-hover"), { once: true });
}
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const numWords = () => !!store.getSettings().numWords;
/** The prompt per the "Números en palabras" setting: "3 × 4" or "tres por cuatro". */
const promptText = (fact) => (numWords() ? expresion(fact) : numeral(fact));
const tableName = (t) => `Tabla del ${t}`;

function starRow(n, max = 3) {
  return el("span", { class: "stars", role: "img", "aria-label": `${n} de ${max} estrellas` },
    Array.from({ length: max }, (_, i) => el("span", { class: i < n ? "star on" : "star", "aria-hidden": "true" }, i < n ? "★" : "☆")));
}
function badgeRow(n, max = 3) {
  return el("span", { class: "stars badges", role: "img", "aria-label": `${n} de ${max} insignias de escucha` },
    Array.from({ length: max }, (_, i) => el("span", { class: i < n ? "badge on" : "badge", "aria-hidden": "true" }, "🎧")));
}
const actIcon = (emoji) => el("span", { class: "ca-act-icon", "aria-hidden": "true" }, emoji);

/** Shared overlay dialog: focus trap, Escape, scrim click. */
function openDialog({ label, opener, build, onClose = () => {} }) {
  let overlay = null;
  const onKey = (e) => {
    if (e.key === "Escape") return close();
    if (e.key === "Tab" && overlay) {
      const focusables = [...overlay.querySelectorAll("button, a")];
      const i = focusables.indexOf(document.activeElement);
      e.preventDefault();
      focusables[(i + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
    }
  };
  function close({ refocus = true } = {}) {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    document.removeEventListener("keydown", onKey);
    onClose();
    if (refocus && opener?.isConnected) opener.focus();
  }
  overlay = el("div", { class: "info-overlay", onclick: (e) => { if (e.target === overlay) close(); } },
    el("div", { class: "info-panel", role: "dialog", "aria-modal": "true", "aria-label": label },
      el("button", { class: "info-close", type: "button", "aria-label": "Cerrar / Close", onclick: () => close() }, "✕"),
      build(close)));
  document.body.append(overlay);
  document.addEventListener("keydown", onKey);
  return { overlay, close };
}

/** ℹ️ standards dialog — beside the h1, or in the prompt-card corner. */
function infoButton(key) {
  const info = STANDARDS_INFO[key];
  if (!info) return null;
  let dlg = null;
  const btn = el("button", {
    class: "info-btn no-print", type: "button", "aria-expanded": "false",
    "aria-label": "Cómo apoya esta página los estándares / How this page supports the standards",
    onclick: () => {
      if (dlg) return dlg.close();
      dlg = openDialog({
        label: "Estándares de esta página", opener: btn,
        onClose: () => { dlg = null; btn.setAttribute("aria-expanded", "false"); },
        build: () => [
          el("p", { class: "info-kid" }, info.kid),
          el("p", { class: "info-en", lang: "en" }, info.en),
          el("p", { class: "info-cites" }, info.cites.join(" · ")),
          el("p", { class: "info-more" }, "Más en el pie de página y en ",
            el("a", { href: "../about.html" }, "Acerca de / Standards"), "."),
        ],
      });
      btn.setAttribute("aria-expanded", "true");
      dlg.overlay.querySelector(".info-close").focus();
    },
  }, "ℹ️");
  return btn;
}

/** Borrar: in-app dialog, Cancelar is the safe primary; clears ONLY calcula.v1. */
function eraseDialog(opener) {
  const menuBtn = document.querySelector('.menu-btn[aria-expanded="true"]');
  if (menuBtn) { menuBtn.click(); opener = menuBtn; }
  const dlg = openDialog({
    label: "Borrar progreso / Erase progress", opener,
    build: (close) => [
      el("p", { class: "info-kid" }, "🗑️ ¿Borrar el progreso de Calcula?"),
      el("p", { class: "info-en" }, "Se borran las estrellas ⭐, las insignias 🎧, las tarjetas y las marcas ⏱️ de este dispositivo. Conjuga y Cuentos no cambian.",
        en("Erases Calcula stars, badges, flash-card memory and timed bests on this device. Conjuga and Cuentos are not affected.")),
      el("div", { class: "ca-dialog-actions" },
        el("button", { class: "btn primary ca-erase-cancel", type: "button", onclick: () => close() }, "Cancelar ", en("Cancel")),
        el("button", {
          class: "btn ca-erase-confirm", type: "button",
          onclick: () => {
            store.resetProgress();
            try { for (const k of Object.keys(sessionStorage)) if (k.startsWith("calcula.")) sessionStorage.removeItem(k); } catch { /* blocked */ }
            close({ refocus: false });
            announce("Progreso borrado / Progress erased");
            render();
          },
        }, "🗑️ Sí, borrar ", en("Yes, erase"))),
    ],
  });
  dlg.overlay.querySelector(".ca-erase-cancel").focus();
}

const LIVE_SCREENS = ["juego", "tarjetas", "repasa", "relojRun"];
function menuButton() {
  return createMenuButton({
    announce,
    soundGate: anyAudio,
    onUnmute: () => { if (speakable("Hola")) speak("Hola"); },
    // mid-activity setting changes save WITHOUT re-rendering (the next
    // item picks them up); other screens repaint
    afterSetting: () => { if (!LIVE_SCREENS.includes(parseRoute().screen)) render(); },
    onReset: () => render(),
    links: { home: "#/", informe: "#/informe", acerca: "../about.html", docs: "../docs/" },
    install: false,
    leadLinks: [
      { href: "#/mapa", label: "Mapa / Fact map" },
      { href: "#/reloj", label: "Contrarreloj / Timed practice" },
    ],
    extraLinks: [
      { href: "../", label: "DLIskills · Inicio / Site home" },
      { href: "../conjuga/", label: "Conjuga / Verbos" },
      { href: "../cuentos/", label: "Cuentos / Lectura" },
    ],
    switches: ["hints", "sound", { name: "numWords", label: "Números en palabras / Number words" }],
    switchNotes: { hints: "Muestra 💡 Pista en los juegos. / Shows the strategy hint in games." },
    onBorrar: () => { eraseDialog(null); return false; },
  });
}
function crumbs(...links) {
  return el("nav", { class: "crumbs", "aria-label": "Navegación / Breadcrumbs" }, ...links, menuButton());
}
const homeCrumb = () => el("a", { href: "#/" }, "← Inicio");
const tablaCrumb = (t) => el("a", { href: `#/tabla/${t}` }, `← ${tableName(t)}`);

/** Spanish echo: "3 × 4 = 12 · tres por cuatro es igual a doce" (+ 🔊). */
function echoLine(fact) {
  const words = frase(fact);
  return el("p", { class: "ca-echo" },
    el("span", { class: "ca-echo-num" }, ecuacion(fact)),
    el("span", { class: "ca-echo-sep", "aria-hidden": "true" }, " · "),
    el("span", { class: "ca-echo-words", lang: "es" }, words),
    sayBtn(words));
}
function strategyCard(t, { heading = true } = {}) {
  const s = STRATEGIES[t];
  return el("section", { class: "ca-strategy", "aria-label": `Truco de la tabla del ${t}` },
    heading ? el("h2", { class: "ca-strategy-title" }, `💡 Truco de la tabla del ${t} `, el("span", { class: "h-en", lang: "en" }, "(strategy)")) : null,
    el("p", { class: "ca-strategy-es" }, s.es),
    el("p", { class: "ca-strategy-en h-en", lang: "en" }, s.en),
    el("p", { class: "ca-strategy-tip" }, s.tip));
}
const printBtn = (label = "Imprimir") => el("button", {
  class: "btn print-btn ca-print", type: "button", onclick: () => window.print(),
}, `🖨️ ${label}`);

// ------------------------------------------------------------ routing

const isTable = (s) => /^\d{1,2}$/.test(s || "") && TABLES.includes(Number(s));
function parseRoute() {
  const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const t = Number(p[1]);
  if (p[0] === "tabla" && isTable(p[1])) return { screen: "tabla", t };
  if (p[0] === "estudia" && isTable(p[1])) return { screen: "estudia", t };
  if (p[0] === "tarjetas" && isTable(p[1])) return { screen: "tarjetas", t };
  if (p[0] === "tarjetas" && p[1] === "practica") return { screen: "tarjetas", t: null };
  if (p[0] === "juego" && isTable(p[1]) && GAME_ACTS.includes(p[2])) return { screen: "juego", t, act: p[2] };
  if (p[0] === "repasa") return { screen: "repasa" };
  if (p[0] === "reloj" && p[1] === "jugar") return { screen: "relojRun" };
  if (p[0] === "reloj") return { screen: "reloj" };
  if (p[0] === "mapa") return { screen: "mapa" };
  if (p[0] === "informe") return { screen: "informe" };
  return { screen: "home" };
}
function routeTitle(r) {
  const s = " · Calcula";
  if (r.screen === "tabla") return `${tableName(r.t)}${s}`;
  if (r.screen === "estudia") return `Estudia: ${tableName(r.t)}${s}`;
  if (r.screen === "tarjetas") return `Tarjetas${r.t == null ? "" : `: ${tableName(r.t)}`}${s}`;
  if (r.screen === "juego") return `${actMeta(r.act).es}: ${tableName(r.t)}${s}`;
  if (r.screen === "repasa") return `Repasa${s}`;
  if (r.screen === "reloj" || r.screen === "relojRun") return `Contrarreloj${s}`;
  if (r.screen === "mapa") return `Mapa${s}`;
  if (r.screen === "informe") return `Informe / Status${s}`;
  return "Calcula — Multiplication Facts in Spanish (K-5 DLI)";
}
// one view per route render; results count as the round's view
const BEACON_PAGES = {
  home: "calcula-home", tabla: "calcula-tabla", estudia: "calcula-estudia", tarjetas: "calcula-tarjetas",
  juego: "calcula-juego", repasa: "calcula-repasa", reloj: "calcula-reloj", relojRun: "calcula-reloj",
  mapa: "calcula-mapa", informe: "calcula-report",
};

let keyHandler = null;
let cleanup = [];
let firstRender = true;
/**
 * Leave guard (audit NH-5): while a run is in progress, any link click
 * (crumbs, ☰ rows, footer) asks "¿Salir?" first. A screen sets it with
 * guardLeave({ pause, resume }); render() clears it.
 */
let leaveGuard = null;
const guardLeave = (g) => { leaveGuard = g; };
document.addEventListener("click", (e) => {
  if (!leaveGuard || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.("a[href]");
  if (!a || a.closest(".info-overlay") || a.target === "_blank") return;
  e.preventDefault();
  const url = a.href;
  const g = leaveGuard;
  g.pause?.();
  // after the ☰ drawer has closed itself (it refocuses its button)
  setTimeout(() => {
    let leaving = false;
    const dlg = openDialog({
      label: "¿Salir? / Leave?", opener: null,
      onClose: () => { if (!leaving) g.resume?.(); },
      build: (close) => [
        el("p", { class: "info-kid" }, "🚪 ¿Salir? Perderás esta vuelta."),
        el("p", { class: "info-en", lang: "en" }, "Leave? This run won't be saved."),
        el("div", { class: "ca-dialog-actions" },
          el("button", { class: "btn primary ca-stay", type: "button", onclick: () => close() }, "▶️ Seguir jugando ", en("Keep playing")),
          el("button", {
            class: "btn ca-leave", type: "button",
            onclick: () => { leaving = true; leaveGuard = null; close({ refocus: false }); location.href = url; },
          }, "🚪 Salir ", en("Leave"))),
      ],
    });
    dlg.overlay.querySelector(".ca-stay").focus();
  }, 0);
}, true);
/** Screens register teardown (timers, speech loops) here. */
const onLeave = (fn) => cleanup.push(fn);
document.addEventListener("keydown", (e) => {
  if (!keyHandler || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector(".info-overlay") || document.body.classList.contains("menu-open")) return;
  keyHandler(e);
});
const setKeyHandler = (fn) => { keyHandler = fn; };

// Set by the first render: the boot render (after clips + voices settle)
// must not repaint a screen a hashchange already drew — that would restart a
// round or re-record a visit (2026-12-02).
let painted = false;
function render() {
  painted = true;
  const route = parseRoute();
  for (const fn of cleanup.splice(0)) { try { fn(); } catch { /* best effort */ } }
  keyHandler = null;
  leaveGuard = null;
  document.querySelector(".info-overlay")?.remove();
  if (route.t != null && ["tabla", "estudia", "tarjetas", "juego"].includes(route.screen)) ssSet("calcula.lastTable", String(route.t));
  document.querySelector(".ca-toast")?.remove();
  document.title = routeTitle(route);
  app.replaceChildren();
  window.scrollTo(0, 0);
  if (route.screen === "tabla") renderTabla(route.t);
  else if (route.screen === "estudia") renderEstudia(route.t);
  else if (route.screen === "tarjetas") renderTarjetas(route.t);
  else if (route.screen === "juego") renderJuego(route.t, route.act);
  else if (route.screen === "repasa") renderRepasa();
  else if (route.screen === "reloj") renderRelojSetup(ctx);
  else if (route.screen === "relojRun") renderRelojRun(ctx);
  else if (route.screen === "mapa") renderMapa();
  else if (route.screen === "informe") renderInforme();
  else renderHome();
  pageView(BEACON_PAGES[route.screen]);
  // CW-17: after a route change, focus the new h1 unless the screen already
  // placed focus (a flip button, a keypad…) — not on the first paint
  if (!firstRender) {
    const a = document.activeElement;
    if (!a || a === document.body || !app.contains(a)) focusH1();
  }
  firstRender = false;
}
function focusH1() {
  const h1 = app.querySelector("h1");
  if (!h1) return;
  if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
  h1.focus({ preventScroll: true });
}
window.addEventListener("hashchange", render);
document.getElementById("skip")?.addEventListener("click", (e) => {
  e.preventDefault();
  app.focus();
});
// Offline shell: the site-wide worker (../sw.js). Same guard as Conjuga/Cuentos.
try {
  if ("serviceWorker" in navigator && !navigator.webdriver && !sessionStorage.getItem("conjuga.noSW")) {
    navigator.serviceWorker.register("../sw.js").catch(() => {});
  }
} catch { /* storage blocked — skip offline support */ }

// ------------------------------------------------------------ progress helpers

const factsOf = () => store.getFacts();
/** Any Calcula history for table t — stars, badges, a seen fact, or an
 *  unscored 📖/🃏 visit (CW-9: Estudia counts for the study nudge). */
function tablePlayed(t, facts = factsOf()) {
  if (store.tableStars(OP, t) > 0 || store.badges(OP, t) > 0) return true;
  if (GAME_ACTS.some((a) => store.getBest(OP, t, a))) return true;
  if (store.getVisit(OP, t, "estudia") || store.getVisit(OP, t, "tarjetas")) return true;
  return tableFacts(OP, t).some((f) => facts[factId(f)]?.seen > 0);
}
/** Most recent activity time on table t (stars, badges, facts, visits), or 0. */
function tableLastAt(t, facts = factsOf()) {
  let at = 0;
  for (const a of GAME_ACTS) at = Math.max(at, Number(store.getBest(OP, t, a)?.at) || 0);
  for (const a of ["estudia", "tarjetas"]) at = Math.max(at, Number(store.getVisit(OP, t, a)?.at) || 0);
  for (const f of tableFacts(OP, t)) at = Math.max(at, Number(facts[factId(f)]?.at) || 0);
  return at;
}
/**
 * The one next step for table t (NH-10, CW-7): 🃏 Tarjetas if never
 * opened, else the first ⭐ activity under 3★, else null (all stars won).
 */
function nextStep(t) {
  if (!store.getVisit(OP, t, "tarjetas")) return "tarjetas";
  return STAR_ACTS.find((a) => (store.getBest(OP, t, a)?.stars ?? 0) < 3) || null;
}
const actHref = (t, key) => (key === "estudia" ? `#/estudia/${t}` : key === "tarjetas" ? `#/tarjetas/${t}` : `#/juego/${t}/${key}`);
function masteryBar(t, facts = factsOf()) {
  const c = tableMastery(facts, OP, t);
  const label = `Dominio: ${c.fluent} dominados, ${c.growing} creciendo, ${c.learning} aprendiendo, ${c.new} nuevos (de 13)`;
  return el("span", { class: "ca-mbar", role: "img", "aria-label": label },
    MASTERY_ORDER.map((k) => el("span", { class: `ca-mseg ca-m-${k}`, style: `flex-grow:${c[k]}`, "aria-hidden": "true" })));
}
/** Honest Inicio label (CW-7): facts PRACTICED (seen), with 🌳 fluent apart —
 *  the same words the Mapa entry uses. */
const practicedCount = (t, facts = factsOf()) => { const c = tableMastery(facts, OP, t); return 13 - c.new; };

// ------------------------------------------------------------ Inicio

function renderHome() {
  const facts = factsOf();
  const total = store.totalStars(OP);
  const totalBadges = TABLES.reduce((s, t) => s + store.badges(OP, t), 0);
  const showBadges = anyAudio() || totalBadges > 0;
  const due = store.dueFacts(now());
  const ruta = !!store.getSettings().calculaRuta;
  const order = ruta ? RUTA : TABLES;
  const anyPlayed = TABLES.some((t) => tablePlayed(t, facts));
  // "¡Empieza aquí!" only on a device with no history at all (CW-7)
  const startT = anyPlayed ? null : RUTA[0];
  // ▶️ Sigue: the most recently played table that still has stars to earn
  const sigueT = anyPlayed
    ? TABLES.filter((t) => tablePlayed(t, facts) && store.tableStars(OP, t) < STARS_PER_TABLE)
      .sort((x, y) => tableLastAt(y, facts) - tableLastAt(x, facts))[0]
    : undefined;
  const sigueAct = sigueT == null ? null : nextStep(sigueT);
  const lola = createLola(76);

  const grid = el("section", { class: "ca-tables", "aria-label": "Las tablas" });
  const fillGrid = (useRuta) => fill(grid, (useRuta ? RUTA : TABLES).map((t) => {
    const stars = store.tableStars(OP, t);
    const step = RUTA.indexOf(t) + 1;
    return el("a", { class: "ca-table-card", href: `#/tabla/${t}`, "data-table": String(t) },
      useRuta ? el("span", { class: "ca-step" }, `Paso ${step}`) : null,
      el("span", { class: "ca-table-num", "aria-hidden": "true" }, `×${t}`),
      el("span", { class: "ca-table-name" }, tableName(t)),
      el("span", { class: "ca-table-stars" }, `⭐ ${stars}/${STARS_PER_TABLE}`),
      masteryBar(t, facts),
      el("span", { class: "ca-table-known" }, `🌿 ${practicedCount(t, facts)}/13 practicados`, en("practiced"),
        tableMastery(facts, OP, t).fluent ? ` · 🌳 ${tableMastery(facts, OP, t).fluent}` : null),
      t === startT
        ? el("span", { class: "start-here" }, "¡Empieza aquí! ", el("span", { class: "h-en", lang: "en" }, "Start here"))
        : null);
  }));
  fillGrid(ruta);
  const rutaNote = el("p", { class: "ca-ruta-note", hidden: !ruta },
    "Orden sugerido: 0, 1, 10, 5, 2, 9, 3, 4, 6, 7, 8, 11, 12 — ¡tú eliges! ",
    en("Suggested order — you choose!"));
  const rutaSw = el("button", {
    class: "ca-ruta-toggle switch-row", type: "button", role: "switch", "aria-checked": String(ruta),
    onclick: () => {
      const next = rutaSw.getAttribute("aria-checked") !== "true";
      rutaSw.setAttribute("aria-checked", String(next));
      store.setSetting("calculaRuta", next);
      rutaNote.hidden = !next;
      fillGrid(next);
      announce(next ? "Ruta sugerida: sí" : "Ruta sugerida: no");
    },
  }, el("span", { class: "ca-ruta-label" }, "🧭 Ruta sugerida ", el("span", { class: "h-en", lang: "en" }, "Suggested path")),
  el("span", { class: "switch-track", "aria-hidden": "true" }, el("span", { class: "switch-thumb" })));

  mount(
    el("header", { class: "hero ca-hero" },
      menuButton(),
      el("h1", { class: "home-title" }, lola.el, "Calcula"),
      el("p", { class: "brand-sub", lang: "en" }, "part of DLIskills.com"),
      el("p", { class: "lola-greeting" }, "¡Hola! Soy Lola. ¿Qué tabla practicamos hoy?"),
      el("p", { class: "tagline" }, "Las tablas de multiplicar, en español — del 0 × 0 al 12 × 12."),
      el("p", { class: "tagline-en", lang: "en" }, "Multiplication facts 0–12, learned and practiced in Spanish"),
      el("p", { class: "total-stars" },
        `⭐ ${total} / ${TOTAL_STARS} estrellas`,
        showBadges ? ` · 🎧 ${totalBadges}/${TABLES.length * 3} insignias` : null)),
    sigueAct
      ? el("a", { class: "ca-sigue", href: actHref(sigueT, sigueAct), "data-table": String(sigueT), "data-act": sigueAct },
        actIcon("▶️"),
        el("span", { class: "ca-sigue-text" },
          el("strong", {}, `Sigue con la tabla del ${sigueT}: ${actMeta(sigueAct).icon} ${actMeta(sigueAct).es}`),
          el("span", { class: "h-en", lang: "en" }, ` Keep going: the ${sigueT}s, ${actMeta(sigueAct).en.toLowerCase()}`)))
      : null,
    due.length
      ? el("section", { class: "review-queue ca-review", "aria-label": "Repaso de hoy" },
        el("h2", {}, "🔁 Repasa hoy ", el("span", { class: "h-en", lang: "en" }, "(today's review)")),
        el("p", { class: "review-water" }, `Tienes ${due.length} ${due.length === 1 ? "dato" : "datos"} para repasar. ¡Así no se olvidan!`,
          en(`${due.length} fact${due.length === 1 ? "" : "s"} to review today.`)),
        el("a", { class: "btn primary ca-review-go", href: "#/repasa" }, "🔁 Repasa ahora ", en("Review now")))
      : null,
    // NH-9 / CW-10: the three "more" destinations, reachable without scrolling past 13 cards
    el("nav", { class: "ca-quick", "aria-label": "Más actividades / More" },
      el("a", { class: "ca-quick-link", href: "#/reloj", "data-entry": "reloj" }, "⏱️ Contrarreloj"),
      el("a", { class: "ca-quick-link", href: "#/mapa", "data-entry": "mapa" }, "🗺️ Mapa"),
      el("a", { class: "ca-quick-link", href: "#/informe", "data-entry": "informe" }, "📄 Informe")),
    el("div", { class: "ca-tables-head" },
      el("h2", { class: "ca-tables-title" }, "✖️ Las tablas ", el("span", { class: "h-en", lang: "en" }, "(times tables)")),
      rutaSw),
    rutaNote,
    grid,
    el("section", { class: "ca-entries", "aria-label": "Más actividades" },
      el("a", { class: "ca-entry-card", href: "#/reloj", "data-entry": "reloj" },
        actIcon("⏱️"), el("strong", {}, "Contrarreloj"),
        el("span", { class: "mode-en", lang: "en" }, "Timed practice — beat your own best"),
        el("span", { class: "mode-free" }, "Opcional · sin estrellas")),
      el("a", { class: "ca-entry-card", href: "#/mapa", "data-entry": "mapa" },
        actIcon("🗺️"), el("strong", {}, "Mapa"),
        el("span", { class: "mode-en", lang: "en" }, "Your multiplication map"),
        el("span", { class: "mode-free" }, `🌿 ${Object.values(facts).filter((e) => mastery(e) !== "new").length} / 169 practicados · 🌳 ${Object.values(facts).filter((e) => mastery(e) === "fluent").length}`)),
      el("a", { class: "ca-entry-card", href: "#/informe", "data-entry": "informe" },
        actIcon("📄"), el("strong", {}, "Informe"),
        el("span", { class: "mode-en", lang: "en" }, "Progress report — print or share"),
        el("span", { class: "mode-free" }, "Para familias y maestros"))),
    renderFooter(),
  );
}

// ------------------------------------------------------------ Tabla

function activityCards(t) {
  const cards = [];
  for (const a of ACTIVITIES.filter((x) => x.perTable)) {
    if (a.key === LISTEN_ACT && !escuchaAvailable(t)) continue;
    const href = a.key === "estudia" ? `#/estudia/${t}` : a.key === "tarjetas" ? `#/tarjetas/${t}` : `#/juego/${t}/${a.key}`;
    const best = store.getBest(OP, t, a.key)?.stars ?? 0;
    cards.push(el("a", { class: `mode-card ca-act-card ${a.key === LISTEN_ACT ? "listen-card" : ""}`, "data-act": a.key, href },
      actIcon(a.icon), el("strong", {}, a.es), el("span", { class: "mode-en", lang: "en" }, a.en),
      a.track === "stars" ? starRow(best)
        : a.track === "badges" ? badgeRow(best)
          : el("span", { class: "mode-free" }, "sin estrellas")));
  }
  return cards;
}
const relojLink = (t, cls = "ca-reloj-link") => el("a", {
  class: cls, href: "#/reloj", "data-act": "reloj",
  onclick: () => ssSet("calcula.reloj.pre", String(t)),
}, actIcon("⏱️"), ` Contrarreloj de esta tabla `, en("Timed practice"));

/** A Tabla fact chip is a real link (CW-15): Estudia with that row's matrix open. */
function factChip(f, entry) {
  const m = mastery(entry);
  return el("li", {},
    el("a", {
      class: `ca-chip ca-m-${m}`, href: `#/estudia/${f.a}`, "data-b": String(f.b),
      "aria-label": `${f.a} por ${f.b}: ${MASTERY[m].es}. Ver la matriz / See the array`,
      onclick: () => ssSet("calcula.estudia.open", String(f.b)),
    },
    el("span", { "aria-hidden": "true" }, `${f.a}×${f.b}`),
    MASTERY[m].glyph ? el("span", { class: "ca-glyph", "aria-hidden": "true" }, MASTERY[m].glyph) : null));
}
/** Print only the cut-out card sheet (CW-11): a body class scopes @media print. */
function printCards() {
  document.body.classList.add("ca-print-cards");
  const off = () => { document.body.classList.remove("ca-print-cards"); window.removeEventListener("afterprint", off); };
  window.addEventListener("afterprint", off);
  window.print();
  setTimeout(off, 1000);
}

function renderTabla(t) {
  const facts = factsOf();
  const n0 = now();
  // NH-1: facts answered today that are growing but not due — celebrate the day
  const today = tableFacts(OP, t).some((f) => {
    const e = facts[factId(f)];
    return e && mastery(e) === "growing" && !isFactDue(e, n0) && n0 - e.at < DAY_MS && new Date(e.at).toDateString() === new Date(n0).toDateString();
  });
  mount(
    crumbs(homeCrumb()),
    el("h1", { class: "ca-tabla-title" }, el("span", { class: "ca-title-num", "aria-hidden": "true" }, `×${t}`), ` ${tableName(t)} `,
      el("span", { class: "h-en", lang: "en" }, `(the ${t}s: ${t} × 0 … ${t} × 12)`)),
    el("p", { class: "ca-tabla-stars" }, `⭐ ${store.tableStars(OP, t)}/${STARS_PER_TABLE}`,
      escuchaAvailable(t) || store.badges(OP, t) ? ` · 🎧 ${store.badges(OP, t)}/3` : null),
    el("ul", { class: "ca-chips", "aria-label": "Tus datos de esta tabla" },
      tableFacts(OP, t).map((f) => factChip(f, facts[factId(f)]))),
    today ? el("p", { class: "ca-today" }, "🌿 ¡Hoy la sabes! Vuelve mañana para que crezca. ",
      en("You know it today! Come back tomorrow so it grows.")) : null,
    strategyCard(t),
    el("h2", { class: "ca-acts-heading" }, "Aprende y juega ", el("span", { class: "h-en", lang: "en" }, "(learn, then play)")),
    el("div", { class: "mode-row ca-acts" }, activityCards(t)),
    el("p", { class: "ca-reloj-row" }, relojLink(t),
      el("button", { class: "btn ca-print-cards-btn no-print", type: "button", onclick: printCards }, "🖨️ Tarjetas para imprimir ", en("Printable flash cards"))),
    printSheet(`La tabla del ${t}`, tableFacts(OP, t)),
    renderFooter(),
  );
}

// ------------------------------------------------------------ Estudia

function dotArray(a, b) {
  const n = a * b;
  const zero = n === 0;
  const caption = zero
    ? (a === 0
      ? `0 filas: ¡no hay puntos! 0 × ${b} = 0`
      : `${a} filas de 0 puntos: ¡no hay puntos! ${a} × 0 = 0`)
    : `${a} ${a === 1 ? "fila" : "filas"} de ${b} ${b === 1 ? "punto" : "puntos"} = ${n}`;
  const captionEn = zero ? "No dots at all: anything times zero is zero." : `${a} row${a === 1 ? "" : "s"} of ${b} = ${n}`;
  const hint = commutativeHint(a, b);
  return el("figure", { class: `ca-matrix ${zero ? "ca-matrix-empty" : ""}`, "data-dots": String(n) },
    el("div", { class: "ca-dots", role: "img", "aria-label": `Matriz ${a} × ${b}: ${caption}`, style: `--cols:${Math.max(b, 1)}` },
      zero ? el("span", { class: "ca-empty-box", "aria-hidden": "true" }, "∅") : Array.from({ length: n }, () => el("span", { class: "ca-dot" }))),
    el("figcaption", {}, el("strong", {}, caption), en(captionEn),
      zero ? el("span", { class: "ca-zero-why" }, `${STRATEGIES[0].es} `) : null,
      hint ? el("span", { class: "ca-comm" }, `🔄 ${hint.es}`) : null));
}

function renderEstudia(t) {
  const facts = tableFacts(OP, t);
  const sentence = (f) => `${palabra(f.a)} por ${palabra(f.b)}, ${palabra(f.answer)}`;
  const canChant = speakable(sentence(facts[1]));
  const rows = [];
  const chips = [];
  let openIdx = -1;
  const matrixSlot = el("div", { class: "ca-matrix-slot" });
  const list = el("ol", { class: "ca-rows", "aria-label": `La tabla del ${t}` },
    facts.map((f, i) => {
      const rowBtn = el("button", {
        class: "ca-row", type: "button", "aria-expanded": "false", "data-b": String(f.b),
        onclick: () => toggle(i),
      },
      el("span", { class: "ca-row-num" }, ecuacion(f)),
      el("span", { class: "ca-row-words", lang: "es" }, frase(f)));
      const li = el("li", { class: "ca-row-li", "data-b": String(f.b) },
        el("div", { class: "ca-row-line" }, rowBtn, sayBtn(frase(f))));
      rows.push(li);
      return li;
    }));
  function toggle(i) {
    const was = openIdx;
    for (const li of rows) li.querySelector(".ca-row").setAttribute("aria-expanded", "false");
    matrixSlot.remove();
    openIdx = -1;
    if (was === i) return;
    openIdx = i;
    rows[i].querySelector(".ca-row").setAttribute("aria-expanded", "true");
    fill(matrixSlot, dotArray(facts[i].a, facts[i].b));
    rows[i].append(matrixSlot);
  }
  // CW-15: a skip-count chip is tap-to-hear when its word can be heard;
  // otherwise it is flat text (no pill look that promises a tap)
  const strip = el("ol", { class: "ca-skip", "aria-label": `Cuenta de ${t} en ${t}` },
    facts.slice(1).map((f) => {
      const word = palabra(f.answer);
      const inner = [el("span", { class: "ca-skip-num" }, String(f.answer)), el("span", { class: "ca-skip-word", lang: "es" }, word)];
      const c = speakable(word)
        ? el("li", { class: "ca-skip-chip ca-skip-say", "data-b": String(f.b) },
          el("button", { class: "ca-skip-btn", type: "button", "aria-label": `${f.answer}: ${word} — Escuchar / Listen`, onclick: () => sayGated(word) }, ...inner))
        : el("li", { class: "ca-skip-chip ca-skip-flat", "data-b": String(f.b) }, ...inner);
      chips.push(c);
      return c;
    }));

  // 🎶 Canta la tabla: sentence by sentence, row + chip highlighted
  let chanting = false;
  let token = 0;
  const chantBtn = canChant ? el("button", {
    class: "btn primary ca-chant", type: "button", "aria-pressed": "false",
    onclick: () => (chanting ? stopChant() : startChant()),
  }, "🎶 Canta la tabla ", en("Sing the table")) : null;
  const mark = (b) => {
    for (const li of rows) li.classList.toggle("ca-current", Number(li.dataset.b) === b);
    for (const c of chips) c.classList.toggle("ca-current", Number(c.dataset.b) === b);
  };
  function stopChant() {
    token++;
    chanting = false;
    mark(-1);
    if (chantBtn) { chantBtn.setAttribute("aria-pressed", "false"); chantBtn.firstChild.textContent = "🎶 Canta la tabla "; }
    speak("");
  }
  async function startChant() {
    if (!soundOn()) return onMuted(startChant);
    const my = ++token;
    chanting = true;
    chantBtn.setAttribute("aria-pressed", "true");
    chantBtn.firstChild.textContent = "⏹️ Para ";
    for (const f of facts) {
      if (my !== token) return;
      mark(f.b);
      rows[f.b].scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      await speak(sentence(f));
    }
    if (my === token) stopChant();
  }
  onLeave(() => { token++; speak(""); });

  const acts = ACTIVITIES.filter((a) => a.perTable && a.key !== "estudia" && (a.key !== LISTEN_ACT || escuchaAvailable(t)));
  // NH-10: ONE primary next step; the rest secondary; Contrarreloj dashed
  const primaryAct = nextStep(t) ?? "tarjetas";
  store.recordVisit(OP, t, "estudia", now());
  const ex = t === 4 ? 3 : 4; // never "4 × 4 = 4 × 4" (CW-18)
  mount(
    crumbs(tablaCrumb(t)),
    el("h1", { class: "ca-h1" }, `📖 Estudia la tabla del ${t} `, infoButton("estudia")),
    el("p", { class: "print-fields print-only" }, "Nombre: ", el("span", { class: "fill-line" }, ""), "  Fecha: ", el("span", { class: "fill-line short" }, "")),
    strategyCard(t),
    el("section", { class: "ca-skip-wrap", "aria-label": "Cuenta salteada" },
      el("h2", {}, `🔢 Cuenta de ${t} en ${t} `, el("span", { class: "h-en", lang: "en" }, "(skip count)")),
      strip,
      chantBtn),
    el("p", { class: "study-hint tap-hint no-print" }, "👆 Toca una fila para ver la matriz. ", en("Tap a row to see the array.")),
    el("p", { class: "ca-comm-note" }, `🔄 El orden no cambia el producto: ${t} × ${ex} = ${ex} × ${t}. `,
      en("Order doesn't change the product.")),
    list,
    el("h2", { class: "no-print ca-acts-heading" }, "¿Listos? Practica ", el("span", { class: "h-en", lang: "en" }, "(ready? practice)")),
    el("div", { class: "study-actions ca-actions" },
      acts.map((a) => el("a", {
        class: `btn ${a.key === primaryAct ? "primary ca-next-step" : ""} ca-act-link`, "data-act": a.key,
        href: actHref(t, a.key),
      }, actIcon(a.icon), ` ${a.es}`, a.key === primaryAct ? el("span", { class: "ca-next-tag" }, " · ¡Sigue aquí!") : null)),
      relojLink(t, "ca-reloj-link ca-act-link"),
      printBtn("Imprime la tabla")),
    renderFooter(),
  );
  // a Tabla fact chip asked for this row's matrix (CW-15)
  const want = ssGet("calcula.estudia.open");
  if (want != null && want !== "") {
    ssSet("calcula.estudia.open", "");
    const i = Number(want);
    if (rows[i]) {
      toggle(i);
      rows[i].scrollIntoView({ block: "center", behavior: "auto" });
      rows[i].querySelector(".ca-row").focus({ preventScroll: true });
    }
  }
}

// ------------------------------------------------------------ Tarjetas

/**
 * Cut-out flash-card sheet (CW-11): always in table order (a, then b),
 * with a "Nombre" line, so a printed set can be checked and kept.
 */
function printSheet(title, factsList) {
  const ordered = [...factsList].sort((x, y) => x.a - y.a || x.b - y.b);
  return el("section", { class: "ca-print-sheet print-only", "aria-label": "Hoja de tarjetas para imprimir" },
    el("p", { class: "print-fields" }, "Nombre: ", el("span", { class: "fill-line" }, ""), "  Fecha: ", el("span", { class: "fill-line short" }, "")),
    el("h2", {}, `✂️ ${title} — recorta y dobla`),
    el("p", { class: "ca-sheet-note" }, "Recorta cada tarjeta por la línea de afuera y dóblala por la línea de puntos. / Cut out each card and fold on the dotted line."),
    el("div", { class: "ca-cut-grid" }, ordered.map((f) => el("div", { class: "ca-cut" },
      el("div", { class: "ca-cut-front" }, el("strong", {}, numeral(f)), el("span", {}, expresion(f))),
      el("div", { class: "ca-cut-back" }, el("strong", {}, String(f.answer)), el("span", {}, palabra(f.answer)))))));
}

/** Round progress (NH-6 / CW-12): "Pregunta 3 de 13" never grows; retries are a separate chip. */
function progressHeader(header, lola, { label, noun, done, total, extra }) {
  header.replaceChildren(
    el("div", { class: "progress-wrap" },
      el("div", { class: "bar-holder" },
        el("div", { class: "progress-bar", role: "progressbar", "aria-label": label, "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(Math.min(done, total)) },
          el("div", { class: "progress-fill", style: `width:${(Math.min(done, total) / total) * 100}%` }))),
      el("span", { class: "progress-text" }, `${noun} ${Math.min(done + 1, total)} de ${total}`),
      extra ? el("span", { class: "ca-extra-chip" }, `↺ +${extra} para practicar`, en(`+${extra} to practice`)) : null),
    el("span", { class: "ca-round-lola" }, lola.el));
}

/** CW-8: bring the round header back into view when a new item starts. */
function headerIntoView(header) {
  const top = header.getBoundingClientRect().top;
  if (top < 0) window.scrollTo({ top: Math.max(0, window.scrollY + top - 8), behavior: reducedMotion() ? "auto" : "smooth" });
}

const TODAVIA_GAP = 3; // a "Todavía no" card returns at least 3 cards later

function renderTarjetas(t) {
  const n0 = now();
  const facts = factsOf();
  let deckFacts;
  if (t == null) {
    deckFacts = (ssGet("calcula.deck") || "").split(",").map(parseFactId).filter(Boolean);
    if (!deckFacts.length) { location.hash = "#/reloj"; return; }
  } else {
    const all = tableFacts(OP, t);
    const due = all.filter((f) => isFactDue(facts[factId(f)], n0));
    deckFacts = [...shuffle(due), ...shuffle(all.filter((f) => !due.includes(f)))];
    store.recordVisit(OP, t, "tarjetas", n0);
  }
  const total = deckFacts.length;
  const queue = deckFacts.map((f) => ({ fact: f, returns: 0, rated: false }));
  let later = []; // "Una vuelta más": not-yet cards that had no room ≥3 cards ahead
  const counts = { se: 0, calculo: 0, todavia: 0 };
  let i = 0;
  let firstDone = 0; // first-time cards rated
  let flipped = false;
  const lola = createLola(44);
  const header = el("div", { class: "play-header ca-play-header" });
  const stage = el("div", { class: "stage ca-stage ca-cards-stage no-print" });
  const title = t == null ? "🃏 Practica estas" : `🃏 Tarjetas · tabla del ${t}`;
  const narrow = () => !!window.matchMedia?.("(max-width: 480px)").matches;

  mount(
    crumbs(t == null ? el("a", { href: "#/reloj" }, "← Contrarreloj") : tablaCrumb(t),
      t == null ? null : el("a", { href: `#/estudia/${t}` }, "📖 Estudia")),
    el("h1", { class: "ca-h1" }, `${title} `, infoButton("tarjetas")),
    header, stage,
    el("p", { class: "ca-print-row no-print" }, el("button", { class: "btn print-btn ca-print", type: "button", onclick: printCards }, "🖨️ Imprime las tarjetas")),
    printSheet(t == null ? "Practica estas" : `La tabla del ${t}`, deckFacts),
    renderFooter(),
  );

  const extraLeft = () => queue.slice(i).filter((q) => q.returns).length + later.length;
  const renderHeader = () => progressHeader(header, lola, { label: "Tarjetas / Cards", noun: "Tarjeta", done: firstDone, total, extra: extraLeft() });

  function renderCard() {
    if (i >= queue.length) return later.length ? vueltaMas() : done();
    const q = queue[i];
    const f = q.fact;
    flipped = false;
    renderHeader();
    headerIntoView(header);
    lola.setState("is-idle");
    const words = frase(f);
    const hint = factHint(f);
    const front = el("div", { class: "ca-face ca-front" },
      q.returns ? el("p", { class: "ca-retry-tag" }, "↺ Otra vez ", en("Again")) : null,
      el("p", { class: "ca-card-q", lang: "es" }, promptText(f)),
      el("p", { class: "ca-say-aloud" }, `🗣️ Dilo en voz alta: ${expresion(f)} es…`, en("Say it out loud first.")));
    // NH-13: the back is laid out from the start (hidden) so revealing it
    // never changes the card's height; reveal = opacity/translate only
    const tip = el("details", { class: "ca-card-tip", open: !narrow() },
      el("summary", {}, "💡 Pista ", en("Hint")),
      el("p", { class: "ca-card-tip-es" }, hint.es),
      el("p", { class: "ca-card-tip-en h-en", lang: "en" }, hint.en));
    const back = el("div", { class: "ca-face ca-back", "aria-hidden": "true" },
      el("p", { class: "ca-card-eq" }, `${numeral(f)} =`),
      el("p", { class: "ca-card-a" }, el("span", { class: "ca-card-num" }, String(f.answer)), el("span", { class: "ca-card-word", lang: "es" }, ` · ${palabra(f.answer)}`)),
      el("p", { class: "ca-card-frase", lang: "es" }, words, sayBtn(words)),
      tip);
    const flipBtn = el("button", { class: "btn primary ca-flip", type: "button", onclick: () => flip() },
      "🔄 Voltear ", en("Flip"), el("kbd", { "aria-hidden": "true" }, "Espacio"));
    const card = el("div", {
      class: "ca-card", "data-fact": factId(f), tabindex: "-1",
      role: "group", "aria-label": "Tarjeta / Flash card",
      onclick: (e) => { if (!flipped && !e.target.closest("button, summary")) flip(); },
    }, front, back);
    for (const b of back.querySelectorAll("button, summary")) b.setAttribute("tabindex", "-1");
    const area = el("div", { class: "ca-card-actions" }, flipBtn);
    fill(stage, card, area);
    flipBtn.focus({ preventScroll: true });
    setKeyHandler((e) => {
      if (!flipped && (e.key === " " || e.key === "Enter")) {
        if (document.activeElement?.closest?.("button, a")) return; // native activation
        e.preventDefault();
        flip();
      } else if (flipped && ["1", "2", "3"].includes(e.key)) {
        area.querySelectorAll(".ca-rate")[Number(e.key) - 1]?.click();
      }
    });

    function flip() {
      if (flipped) return;
      flipped = true;
      card.classList.add("is-flipped");
      back.removeAttribute("aria-hidden");
      for (const b of back.querySelectorAll("button, summary")) b.removeAttribute("tabindex");
      fill(area,
        el("p", { class: "ca-rate-q" }, "¿Cómo te fue? ", en("How did it go?")),
        el("div", { class: "ca-rates" },
          rateBtn("se", "✅ ¡Lo sé!", "I knew it", 1),
          rateBtn("calculo", "🧠 Lo calculo", "I worked it out", 2),
          rateBtn("todavia", "🌱 Todavía no", "Not yet", 3)));
      say(words);
      card.focus({ preventScroll: true });
      announce(`${words}. ¿Cómo te fue?`);
    }
    function rateBtn(key, label, enLabel, k) {
      return el("button", { class: `btn ca-rate ca-rate-${key}`, type: "button", "data-rate": key, onclick: () => rate(key) },
        el("kbd", { "aria-hidden": "true" }, String(k)), ` ${label}`, en(enLabel));
    }
    function rate(key) {
      if (!q.rated) {
        q.rated = true;
        firstDone++;
        counts[key]++;
        const opts = key === "se" ? { correct: true } : key === "calculo" ? { correct: true, cap: CALCULO_CAP } : { correct: false };
        store.recordFact(OP, f.a, f.b, opts, now());
      }
      // CW-12: "Todavía no" comes back ≥3 cards later (≤ 2 returns), or in
      // a short "Una vuelta más" pass at the end — never immediately
      if (key === "todavia" && q.returns < 2) {
        const again = { fact: f, returns: q.returns + 1, rated: true };
        if (queue.length - (i + 1) >= TODAVIA_GAP) queue.splice(i + 1 + TODAVIA_GAP, 0, again);
        else later.push(again);
      }
      lola.setState(key === "todavia" ? "is-curious" : "is-hop");
      i++;
      renderCard();
    }
  }

  function vueltaMas() {
    setKeyHandler(null);
    renderHeader();
    const n = later.length;
    const h = el("h2", { class: "ca-done-title", tabindex: "-1" }, "🔁 Una vuelta más ", en("One more round"));
    const go = el("button", {
      class: "btn primary ca-vuelta-go", type: "button",
      onclick: () => { queue.push(...shuffle(later)); later = []; renderCard(); },
    }, `▶️ ${n === 1 ? "Practica 1 tarjeta" : `Practica ${n} tarjetas`} `, en("Practice them"));
    fill(stage, el("div", { class: "ca-cards-done ca-vuelta", role: "region", "aria-label": "Una vuelta más" },
      h,
      el("p", {}, `${n === 1 ? "Una tarjeta que todavía no sabes" : `${n} tarjetas que todavía no sabes`} — ¡una vez más!`,
        en("Cards you don't know yet — one more time!")),
      el("div", { class: "result-actions" }, go,
        el("button", { class: "btn ca-vuelta-skip", type: "button", onclick: () => { later = []; done(); } }, "🏁 Terminar ", en("Finish")))));
    h.focus({ preventScroll: true });
    announce("Una vuelta más.");
  }

  function done() {
    setKeyHandler(null);
    renderHeader();
    lola.setState("is-celebrate");
    const h = el("h2", { class: "ca-done-title", tabindex: "-1" }, "🎉 ¡Terminaste las tarjetas! ", en("All cards done!"));
    fill(stage,
      el("div", { class: "ca-cards-done", role: "region", "aria-label": "Resumen de tarjetas" },
        h,
        el("ul", { class: "ca-rate-counts" },
          el("li", {}, `✅ ¡Lo sé!: ${counts.se}`),
          el("li", {}, `🧠 Lo calculo: ${counts.calculo}`),
          el("li", {}, `🌱 Todavía no: ${counts.todavia}`)),
        el("p", { class: "ca-done-note" }, `${total} tarjetas. Las que todavía no sabes volverán pronto en 🔁 Repasa.`,
          en("Cards you don't know yet come back soon in Review.")),
        el("div", { class: "result-actions" },
          t == null ? null : el("a", { class: "btn primary ca-next-act", href: `#/juego/${t}/elige` }, "✅ Elige ", en("Next: pick the answer")),
          el("a", { class: "btn ca-retry", href: location.hash, onclick: () => setTimeout(render, 0) }, "🔁 Otra vez ", en("Again")),
          t == null ? el("a", { class: "btn", href: "#/reloj" }, "⏱️ Contrarreloj") : el("a", { class: "btn", href: `#/tabla/${t}` }, `← ${tableName(t)}`))));
    h.focus({ preventScroll: true });
    announce(`¡Terminaste! Lo sé: ${counts.se}. Lo calculo: ${counts.calculo}. Todavía no: ${counts.todavia}.`);
  }

  renderCard();
}

// ------------------------------------------------------------ rounds (shared engine)

/**
 * The answer widget for one item: numeric/word choices (elige, palabras,
 * escucha) or the keypad (escribe). onAnswer(correct, given).
 */
function answerWidget(item, kind, onAnswer) {
  if (kind === "escribe") {
    let pad = null;
    pad = createKeypad({
      onSubmit: (v) => {
        pad.disable(true);
        pad.entry.classList.add(v === item.answer ? "ok" : "bad");
        onAnswer(v === item.answer, v);
      },
    });
    return { el: pad.el, handleKey: (e) => pad.handleKey(e), lock: () => pad.disable(true), focus: () => pad.focus() };
  }
  const grid = el("div", { class: `choices ca-choices ${kind === "palabras" ? "ca-word-choices" : ""}`, lang: "es" });
  const pick = (idx, btn) => {
    const buttons = [...grid.querySelectorAll("button")];
    for (const b of buttons) b.disabled = true;
    const correct = idx === item.answer;
    btn.classList.add(correct ? "correct" : "wrong");
    if (!correct) buttons[item.answer]?.classList.add("correct");
    onAnswer(correct, item.values[idx]);
  };
  fill(grid, item.options.map((opt, idx) => el("button", {
    class: "choice ca-choice", type: "button", "data-value": String(item.values[idx]),
    onclick: (e) => pick(idx, e.currentTarget),
  }, el("kbd", { "aria-hidden": "true" }, String(idx + 1)), " ", el("span", { class: "ca-opt" }, String(opt)))));
  suppressHover(grid);
  return {
    el: grid,
    handleKey: (e) => {
      const b = /^[1-4]$/.test(e.key) ? grid.querySelectorAll("button")[Number(e.key) - 1] : null;
      if (b && !b.disabled) { b.click(); return true; }
      return false;
    },
    lock: () => { for (const b of grid.querySelectorAll("button")) b.disabled = true; },
    focus: () => grid.querySelector("button")?.focus({ preventScroll: true }),
  };
}

/** 💡 Pista: the per-fact worked hint with its LAST result hidden ("= ?"),
 *  so it scaffolds without giving the answer away (CW-5). */
function hintToggle(fact) {
  if (!store.getSettings().hints) return null;
  const h = factHint(fact, { reveal: false });
  const comm = commutativeHint(fact.a, fact.b);
  const panel = el("div", { class: "ca-hint-panel", hidden: true, id: `hint-${fact.a}-${fact.b}` },
    el("p", { class: "ca-hint-es" }, `💡 ${h.es}`), el("p", { class: "h-en", lang: "en" }, h.en),
    comm ? el("p", { class: "ca-comm" }, `🔄 ${comm.es}`) : null);
  const btn = el("button", {
    class: "hint-btn ca-hint-btn", type: "button", "aria-expanded": "false", "aria-controls": panel.id,
    onclick: () => {
      panel.hidden = !panel.hidden;
      btn.setAttribute("aria-expanded", String(!panel.hidden));
      btn.classList.toggle("open", !panel.hidden);
    },
  }, "💡 Pista ", en("Hint"));
  return el("div", { class: "ca-hint no-print" }, btn, panel);
}

/**
 * Play a list of items. `entries`: [{ item, kind }]. Misses re-queue once
 * at the end UNSCORED (retry). recordFact on every first attempt.
 * onDone({ score, total, misses: [fact] }).
 */
function runRound({ header, stage, entries, lola, infoKey, onDone }) {
  const queue = entries.map((e) => ({ ...e, retry: false }));
  const total = entries.length;
  let i = 0;
  let score = 0;
  let firstDone = 0; // first attempts answered — the fixed "de 13" progress (NH-6)
  const misses = [];

  const renderHeader = () => progressHeader(header, lola, {
    label: "Progreso / Progress", noun: "Pregunta", done: firstDone, total,
    extra: queue.slice(i).filter((q) => q.retry).length,
  });

  function promptCard(item, kind, retry) {
    const card = el("div", { class: "prompt ca-prompt", "data-fact": item.id, "data-kind": kind }, infoButton(infoKey));
    if (retry) card.append(el("p", { class: "ca-retry-tag" }, "↺ Otra vez — sin puntos ", en("Try again — no points")));
    if (kind === LISTEN_ACT) {
      card.append(
        el("p", { class: "ca-kicker" }, "🎧 Escucha y elige el número ", en("Listen, then pick the number")),
        el("div", { class: "listen-controls ca-listen" },
          el("button", { class: "btn primary ca-listen-btn", type: "button", onclick: () => speak(item.speak) }, "🔊 Escuchar"),
          el("button", { class: "btn ca-listen-slow", type: "button", onclick: () => speak(item.speak, 0.5) }, "🐢 Despacio")));
    } else if (numWords()) {
      card.append(el("p", { class: "ca-q ca-q-words", lang: "es" }, pregunta(item.fact)));
    } else {
      card.append(
        el("p", { class: "ca-kicker" }, kind === "palabras" ? "¿Cuánto es? Elige la palabra. " : "¿Cuánto es? ",
          en(kind === "palabras" ? "Pick the Spanish word." : "What is it?")),
        el("p", { class: "ca-q", lang: "es" }, `${item.prompt} = ?`));
    }
    return card;
  }

  function renderItem() {
    const q = queue[i];
    const { item, kind } = q;
    const f = item.fact;
    renderHeader();
    headerIntoView(header);
    lola.setState("is-idle");
    const shown = now();
    const feedback = el("div", { class: "feedback ca-feedback" });
    let answered = false;
    const widget = answerWidget(item, kind, (correct, given) => {
      if (answered) return;
      answered = true;
      const ms = now() - shown;
      if (!q.retry) {
        store.recordFact(OP, f.a, f.b, { correct, ms }, now());
        if (correct) score++;
        else misses.push(f);
        firstDone++;
      }
      const requeue = !correct && !q.retry;
      if (requeue) queue.push({ item: makeItem(f, kind), kind, retry: true });
      i++;
      renderHeader();
      const echoP = say(frase(f));
      if (correct) {
        lola.setState("is-hop");
        const msg = PRAISE[Math.floor(Math.random() * PRAISE.length)];
        feedback.className = "feedback good ca-feedback";
        fill(feedback, el("p", { class: "ca-fb-line" }, `✓ ${msg}`), echoLine(f));
        announce(`${msg} ${frase(f)}`);
      } else {
        lola.setState("is-curious");
        feedback.className = "feedback bad ca-feedback";
        const comm = commutativeHint(f.a, f.b);
        const h = factHint(f);
        fill(feedback,
          el("p", { class: "ca-fb-line" }, "Casi. La respuesta es ", el("strong", { class: "ca-right" }, kind === "palabras" ? palabra(f.answer) : String(f.answer)),
            kind === "escribe" ? el("span", { class: "ca-gave" }, ` (escribiste ${given})`) : null, "."),
          echoLine(f),
          el("p", { class: "ca-fb-tip" }, `💡 ${h.es}`, el("span", { class: "h-en", lang: "en" }, ` ${h.en}`)),
          comm ? el("p", { class: "ca-comm" }, `🔄 ${comm.es}`) : null,
          requeue ? el("p", { class: "ca-requeue" }, "↺ Esta vuelve al final para practicar. ", en("This one comes back at the end.")) : null);
        announce(`Casi. ${frase(f)}.`);
      }
      const last = i >= queue.length;
      let timer = 0;
      const cancel = () => {
        clearTimeout(timer);
        document.removeEventListener("pointerdown", cancel, true);
        document.removeEventListener("keydown", cancel, true);
      };
      onLeave(cancel);
      const next = el("button", {
        class: "btn primary ca-next", type: "button",
        onclick: () => {
          cancel();
          if (!next.isConnected) return;
          if (last) onDone({ score, total, misses });
          else renderItem();
        },
      }, last ? "Ver resultados ▶" : "Siguiente ▶");
      feedback.append(el("div", {}, next));
      setKeyHandler((e) => { if (e.key === "Enter" && !document.activeElement?.closest?.("button, a")) next.click(); });
      // focus after the submitting key's own events have finished
      setTimeout(() => { if (next.isConnected) next.focus({ preventScroll: true }); next.scrollIntoView?.({ block: "nearest" }); }, 120);
      if (correct) {
        const go = () => { cancel(); if (next.isConnected) next.click(); };
        timer = setTimeout(() => (kind === LISTEN_ACT ? echoP.then(() => setTimeout(go, 300)) : go()), AUTO_ADVANCE_MS);
        document.addEventListener("pointerdown", cancel, true);
        setTimeout(() => { if (next.isConnected) document.addEventListener("keydown", cancel, true); }, 150);
      }
    });
    fill(stage, promptCard(item, kind, q.retry), widget.el, hintToggle(f), feedback);
    setKeyHandler((e) => { if (widget.handleKey(e)) e.preventDefault(); });
    if (kind === LISTEN_ACT) speak(item.speak); // the one mute exemption
  }

  renderItem();
}

function roundShell({ crumbsRow, title, infoKey }) {
  const lola = createLola(44);
  const header = el("div", { class: "play-header ca-play-header" });
  const stage = el("div", { class: "stage ca-stage" });
  mount(crumbsRow, el("h1", { class: "ca-round-title" }, title), header, stage, renderFooter());
  return { lola, header, stage, infoKey };
}

function renderJuego(t, act) {
  if (act === LISTEN_ACT && !escuchaAvailable(t)) { location.hash = `#/tabla/${t}`; return; }
  const meta = actMeta(act);
  const shell = roundShell({
    crumbsRow: crumbs(tablaCrumb(t), el("a", { href: `#/estudia/${t}` }, "📖 Estudia")),
    title: [actIcon(meta.icon), ` ${meta.es} `, el("span", { class: "ca-round-sub" }, `· tabla del ${t}`)],
  });
  const items = BUILDERS[act](OP, t);
  runRound({
    ...shell, infoKey: act,
    entries: items.map((item) => ({ item, kind: act })),
    onDone: (r) => showRoundResults(t, act, r),
  });
}

function missList(misses) {
  if (!misses.length) return null;
  return el("div", { class: "review ca-misses" },
    el("h2", {}, "Para repasar ", el("span", { class: "h-en", lang: "en" }, "(to review)")),
    el("ul", {}, misses.map((f) => el("li", {}, echoLine(f)))));
}

function showRoundResults(t, act, { score, total, misses }) {
  setKeyHandler(null);
  const { stars } = store.recordResult(OP, t, act, score, total, now());
  const listen = act === LISTEN_ACT;
  const pct = Math.round((score / total) * 100);
  const msg = stars === 3 ? ["¡Increíble! ¡Todas bien!", "Amazing! All correct."] :
    stars === 2 ? ["¡Muy bien! Ya casi la tienes.", "Great! Almost there."] :
      stars === 1 ? ["¡Buen trabajo! Sigue practicando.", "Good work! Keep practicing."] :
        ["Lola sabe que puedes. Estudia la tabla y ¡vuelve a intentarlo!", "Lola knows you can. Study the table and try again!"];
  const lola = createLola(116);
  lola.setState(stars === 3 ? "is-spin" : stars >= 1 ? "is-celebrate" : "is-idle");
  const nextAct = listen ? null : STAR_ACTS[STAR_ACTS.indexOf(act) + 1] || (escuchaAvailable(t) ? LISTEN_ACT : null);
  let primary;
  if (stars <= 1) primary = el("a", { class: "btn primary ca-restudy", href: `#/estudia/${t}` }, "📖 Estudia la tabla ", en("Study the table"));
  else if (nextAct) {
    const m = actMeta(nextAct);
    primary = el("a", { class: "btn primary ca-next-act", href: `#/juego/${t}/${nextAct}` }, `Siguiente: ${m.icon} ${m.es} `, en("Next game"));
  } else primary = el("a", { class: "btn primary ca-next-act", href: `#/tabla/${t}` }, `✖️ ${tableName(t)}`);
  const h1 = el("h1", { tabindex: "-1" }, "Resultados ", el("span", { class: "h-en", lang: "en" }, "/ Results"));
  window.scrollTo(0, 0);
  app.replaceChildren(
    crumbs(tablaCrumb(t)),
    el("div", { class: "results ca-results", role: "region", "aria-label": "Resultados" },
      h1, lola.el,
      el("div", { class: "big-stars" }, listen ? badgeRow(stars) : starRow(stars)),
      // CW-14: the next step sits right under the stars (above the fold at 360 px)
      el("div", { class: "result-actions ca-primary-next" }, primary),
      el("p", { class: "score-line" }, `${score} / ${total} · ${pct}%`),
      el("p", { class: "result-msg" }, msg[0], en(msg[1])),
      listen ? el("p", { class: "ca-badge-note" }, "🎧 Las insignias de escucha son aparte de las estrellas ⭐. ",
        el("span", { class: "h-en", lang: "en" }, "Listening badges are separate from stars.")) : null,
      stars < 3 ? el("p", { class: "ca-star-hint" }, listen ? "Para 🎧🎧🎧: ¡todas bien a la primera! " : "Para ★★★: ¡todas bien a la primera! ",
        el("span", { class: "h-en", lang: "en" }, "3 = all correct on the first try.")) : null,
      missList(misses),
      el("div", { class: "result-actions" },
        el("a", { class: "btn ca-retry", href: `#/juego/${t}/${act}`, onclick: () => setTimeout(render, 0) }, "🔁 Otra vez ", en("Try again")),
        el("a", { class: "btn", href: `#/tabla/${t}` }, `✖️ ${tableName(t)}`))),
    renderFooter(),
  );
  h1.focus({ preventScroll: true });
  announce(`Resultados: ${score} de ${total}. ${listen ? `${stars} insignias` : `${stars} estrellas`}. ${msg[0]}`);
}

// ------------------------------------------------------------ Repasa

function renderRepasa() {
  const facts = factsOf();
  const list = buildRepasa(facts, now(), 13);
  const crumbsRow = crumbs(homeCrumb());
  if (!list.length) {
    const lola = createLola(96);
    mount(crumbsRow,
      el("h1", { class: "ca-h1" }, "🔁 Repasa ", infoButton("repasa")),
      el("div", { class: "ca-empty" }, lola.el,
        el("p", { class: "ca-empty-msg" }, "¡Todavía no hay nada que repasar! Juega una tabla y Lola guardará aquí lo que practiques.",
          en("Nothing to review yet! Play a table first.")),
        el("a", { class: "btn primary", href: `#/tabla/${RUTA.find((t) => !tablePlayed(t, facts)) ?? 0}` }, "✖️ Elige una tabla ", en("Pick a table"))),
      renderFooter());
    return;
  }
  const dueN = store.dueFacts(now()).length;
  const shell = roundShell({
    crumbsRow,
    title: ["🔁 Repasa ", el("span", { class: "ca-round-sub" }, dueN ? `· ${dueN} para hoy` : "· tus datos más difíciles")],
  });
  runRound({
    ...shell, infoKey: "repasa",
    entries: list.map((f, i) => ({ item: makeItem(f, i % 2 ? "escribe" : "elige"), kind: i % 2 ? "escribe" : "elige" })),
    onDone: ({ score, total, misses }) => {
      setKeyHandler(null);
      const lola = createLola(116);
      lola.setState(score === total ? "is-spin" : "is-celebrate");
      const h1 = el("h1", { tabindex: "-1" }, "¡Repaso hecho! ", el("span", { class: "h-en", lang: "en" }, "/ Review done"));
      app.replaceChildren(crumbs(homeCrumb()),
        el("div", { class: "results ca-results", role: "region", "aria-label": "Resultados" },
          h1, lola.el,
          el("p", { class: "score-line" }, `${score} / ${total}`),
          el("p", { class: "result-msg" }, "Repasar un poco cada día ayuda a recordar.", en("A little review every day helps you remember.")),
          missList(misses),
          el("div", { class: "result-actions" },
            el("a", { class: "btn primary", href: "#/" }, "← Inicio"),
            el("a", { class: "btn ca-retry", href: "#/repasa", onclick: () => setTimeout(render, 0) }, "🔁 Otra vez ", en("Again")))),
        renderFooter());
      h1.focus({ preventScroll: true });
      announce(`Repaso hecho: ${score} de ${total}.`);
    },
  });
}

// ------------------------------------------------------------ Mapa

const M_RANK = { new: 0, learning: 1, growing: 2, fluent: 3 };

function renderMapa() {
  const facts = factsOf();
  const counts = { new: 0, learning: 0, growing: 0, fluent: 0 };
  // NH-7 / CW-16: a × b and b × a are ONE fact to learn — a cell shows the
  // better mastery of the pair, with 🔄 when the colour comes from the mirror
  const rows = TABLES.map((a) => el("tr", {},
    el("th", { scope: "row" }, String(a)),
    TABLES.map((b) => {
      const own = mastery(facts[factId(OP, a, b)]);
      const mirror = a === b ? own : mastery(facts[factId(OP, b, a)]);
      const fromMirror = M_RANK[mirror] > M_RANK[own];
      const m = fromMirror ? mirror : own;
      counts[m]++;
      return el("td", {},
        el("a", {
          class: `ca-cell ca-m-${m}${fromMirror ? " ca-mirror" : ""}`, href: `#/tabla/${a}`, "data-m": m,
          "aria-label": `${a} por ${b} es ${a * b}: ${MASTERY[m].es}${fromMirror ? ` (por ${b} × ${a})` : ""}`,
        }, el("span", { class: "ca-cell-n", "aria-hidden": "true" }, String(a * b)),
        MASTERY[m].glyph ? el("span", { class: "ca-glyph", "aria-hidden": "true" }, MASTERY[m].glyph) : null,
        fromMirror ? el("span", { class: "ca-mirror-mark", "aria-hidden": "true" }, "🔄") : null));
    })));
  const scroll = el("div", { class: "table-scroll ca-map-scroll", tabindex: "0", role: "region", "aria-label": "Mapa 13 × 13 / Fact map" },
    el("table", { class: "ca-map" },
      el("caption", { class: "sr-only" }, "Tabla de multiplicar del 0 al 12, coloreada por dominio"),
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "×"), TABLES.map((b) => el("th", { scope: "col" }, String(b))))),
      el("tbody", {}, rows)));
  // NH-8: right-edge fade while more columns hide to the right
  const wrap = el("div", { class: "ca-map-wrap" }, scroll);
  const edge = () => wrap.classList.toggle("ca-more-right", scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 2);
  scroll.addEventListener("scroll", edge, { passive: true });
  mount(
    crumbs(homeCrumb()),
    el("h1", { class: "ca-h1" }, "🗺️ Tu mapa de la multiplicación ", infoButton("mapa")),
    el("p", { class: "ca-map-intro" }, "Cada casilla es un dato. Toca una para ir a su tabla. ", en("Each square is a fact. Tap one to open its table.")),
    el("ul", { class: "ca-legend", "aria-label": "Leyenda / Legend" },
      MASTERY_ORDER.map((k) => el("li", { class: "ca-legend-item" },
        el("span", { class: `ca-swatch ca-m-${k}`, "aria-hidden": "true" }, MASTERY[k].glyph || "·"),
        `${MASTERY[k].es} `, el("span", { class: "h-en", lang: "en" }, `${MASTERY[k].en}`), el("strong", {}, ` ${counts[k]}`))),
      el("li", { class: "ca-legend-item" }, el("span", { class: "ca-swatch", "aria-hidden": "true" }, "🔄"),
        "ya lo sabes al revés ", el("span", { class: "h-en", lang: "en" }, "known the other way round"))),
    el("p", { class: "ca-map-note" }, "🔄 3 × 4 y 4 × 3 son el mismo producto: ¡169 casillas, 91 datos para aprender! ",
      en("Order doesn't matter: 169 squares, 91 facts to learn.")),
    el("p", { class: "ca-swipe-hint", "aria-hidden": "true" }, "👉 Desliza para ver más ", en("Swipe for more")),
    wrap,
    renderFooter(),
  );
  edge();
}

// ------------------------------------------------------------ Informe

function sigLabel(sig) {
  const m = /^[a-z]+\|([\d,]+)\|(\d+|calma)$/.exec(sig);
  if (!m) return { tables: sig, time: "" };
  const tables = m[1].split(",");
  return {
    tables: tables.length === 13 ? "Todas (0–12)" : tables.join(", "),
    time: m[2] === "calma" ? "🌿 Modo calma" : `${Number(m[2]) / 60} min`,
  };
}
const fmtTime = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function renderInforme() {
  const facts = factsOf();
  const today = new Date(now()).toLocaleDateString("es", { year: "numeric", month: "long", day: "numeric" });
  const total = store.totalStars(OP);
  const totalBadges = TABLES.reduce((s, t) => s + store.badges(OP, t), 0);
  const starActs = ACTIVITIES.filter((a) => a.track === "stars");
  const timed = Object.entries(store.allTimed());
  // NH-11: no 🎧 column/totals on a voiceless device that never earned one
  const showBadges = anyAudio() || totalBadges > 0;
  // NH-11 / CW-10: the facts to practise — box ≤ 1 or accuracy < 60 %,
  // in Repasa priority order, top 12
  const trouble = repasaPriority(facts, now()).filter(({ entry }) => {
    const acc = (Number(entry.right) || 0) / (Number(entry.seen) || 1);
    return (Number(entry.box) || 0) <= 1 || acc < 0.6;
  }).slice(0, 12);
  mount(
    crumbs(homeCrumb()),
    el("div", { class: "report ca-report" },
      el("h1", {}, "Informe de matemáticas ", el("span", { class: "h-en", lang: "en" }, "/ Status"), " — Calcula", infoButton("report")),
      el("p", { class: "report-fields" }, "Nombre: ", el("span", { class: "fill-line" }, ""), "  Fecha: ", el("span", { class: "fill-line short" }, today)),
      el("p", { class: "report-total" }, `⭐ Total: ${total} / ${TOTAL_STARS} estrellas`,
        showBadges ? ` · 🎧 ${totalBadges} / ${TABLES.length * 3} insignias` : null),
      el("div", { class: "table-scroll", tabindex: "0", role: "region", "aria-label": "Tabla de progreso / Progress table" },
        el("table", { class: "conj-table report-table ca-report-table" },
          el("caption", { class: "sr-only" }, "Estrellas y dominio por tabla"),
          el("thead", {}, el("tr", {},
            el("th", { scope: "col" }, "Tabla"),
            starActs.map((a) => el("th", { scope: "col" }, `${a.icon} ${a.es}`)),
            showBadges ? el("th", { scope: "col" }, "🎧 Escucha (insignias)") : null,
            el("th", { scope: "col" }, "Total ⭐"),
            el("th", { scope: "col" }, "Dominio 🌳 / 🌿 / 🌱 / nuevos"))),
          el("tbody", {}, TABLES.map((t) => {
            const c = tableMastery(facts, OP, t);
            return el("tr", { "data-table": String(t) },
              el("th", { scope: "row" }, tableName(t)),
              starActs.map((a) => el("td", {}, `${store.getBest(OP, t, a.key)?.stars ?? 0}/3`)),
              showBadges ? el("td", { class: "ca-badge-cell" }, `🎧 ${store.badges(OP, t)}/3`) : null,
              el("td", { class: "report-row-total" }, `${store.tableStars(OP, t)}/${STARS_PER_TABLE}`),
              el("td", { class: "ca-mastery-cell" }, `${c.fluent} / ${c.growing} / ${c.learning} / ${c.new}`));
          })))),
      el("h2", {}, "🌱 Datos difíciles ", el("span", { class: "h-en", lang: "en" }, "(trouble facts)")),
      trouble.length
        ? el("ul", { class: "ca-trouble" }, trouble.map(({ fact, entry }) => {
          const wrong = Number(entry.wrong) || 0;
          return el("li", { "data-fact": factId(fact) },
            el("strong", {}, `${ecuacion(fact)}`),
            ` · ${wrong} ${wrong === 1 ? "fallo" : "fallos"}`,
            el("span", { class: "h-en", lang: "en" }, ` (${wrong} miss${wrong === 1 ? "" : "es"})`));
        }))
        : el("p", { class: "ca-none" }, "¡Ninguno por ahora! ", en("No trouble facts right now.")),
      el("h2", {}, "⏱️ Mejores marcas ", el("span", { class: "h-en", lang: "en" }, "(timed personal bests)")),
      timed.length
        ? el("div", { class: "table-scroll", tabindex: "0", role: "region", "aria-label": "Mejores marcas / Timed bests" },
          el("table", { class: "conj-table report-table ca-timed-table" },
            el("caption", { class: "sr-only" }, "Mejores marcas del Contrarreloj"),
            el("thead", {}, el("tr", {},
              el("th", { scope: "col" }, "Tablas"), el("th", { scope: "col" }, "Tiempo"),
              el("th", { scope: "col" }, "Mejor marca"), el("th", { scope: "col" }, "Tiempo usado"),
              el("th", { scope: "col" }, "Datos/min"), el("th", { scope: "col" }, "Veces"))),
            el("tbody", {}, timed.map(([sig, b]) => {
              const l = sigLabel(sig);
              const perMin = b.ms > 0 ? (b.correct / (b.ms / 60000)).toFixed(1) : "—";
              return el("tr", { "data-sig": sig },
                el("th", { scope: "row" }, l.tables), el("td", {}, l.time),
                el("td", {}, `${b.correct}/${b.total}`), el("td", {}, fmtTime(b.ms)),
                el("td", {}, perMin), el("td", {}, String(b.plays ?? 1)));
            }))))
        : el("p", { class: "ca-none" }, "Todavía no hay marcas. El Contrarreloj es opcional. ", en("No timed runs yet — timed practice is optional.")),
      el("p", { class: "report-note" },
        "Estrellas por actividad: ★ ≥60% · ★★ ≥80% · ★★★ 100%. ",
        "Las insignias 🎧 (escucha) son aparte y no cuentan en el total de estrellas. ",
        "Dominio: 🌳 dominado (rápido y seguro) · 🌿 creciendo · 🌱 aprendiendo. ",
        "Datos/min solo aparece aquí (vista de adultos); el niño solo compite contra su propia marca. ",
        "El progreso vive solo en este dispositivo (sin cuentas, sin datos personales). ",
        el("span", { lang: "en" }, "Facts per minute is shown only here (adult view). Progress is stored only on this device — no accounts, no personal data.")),
      el("div", { class: "study-actions no-print" },
        el("button", { class: "btn primary", type: "button", onclick: () => window.print() }, "🖨️ Imprimir"))),
    renderFooter(),
  );
}

// ------------------------------------------------------------ footer

function renderFooter() {
  return el("footer", { class: "site-footer" },
    el("div", { class: "footer-top" },
      el("span", { class: "footer-site" }, "Dual-Language Immersion (DLI) Skills")),
    el("div", { class: "footer-links" },
      el("a", { class: "linklike", href: "#/informe" }, "Informe / Status"),
      el("a", { class: "linklike", href: "../about.html" }, "Acerca de / Standards"),
      el("a", { class: "linklike footer-docs", href: "../docs/" }, "Documentación / Docs"),
      el("button", { class: "linklike ca-borrar", type: "button", onclick: (e) => eraseDialog(e.currentTarget) }, "Borrar progreso")),
    el("p", { class: "footer-note" },
      "Gratis y sin registro · Free, no login · Aligned to ",
      el("a", { class: "footer-std", href: "https://www.nbpts.org/wp-content/uploads/2021/09/ECYA-WL.pdf", target: "_blank", rel: "noopener" }, "NBPTS"),
      ", ",
      el("a", { class: "footer-std", href: "https://www.actfl.org/uploads/files/general/Professional-Learning/Can-Do-Intro-Overview.pdf", target: "_blank", rel: "noopener" }, "NCSSFL-ACTFL"),
      " World Language standards and ",
      el("a", { class: "footer-std", href: MATH_STD.href, target: "_blank", rel: "noopener" }, MATH_STD.label)),
    el("p", { class: "footer-credits", lang: "en" },
      "Created by Lucia Perales, EdD (wife/mother/educator) and Aaron Soto, MHCID (husband/father/technologist)",
      el("br"),
      "DLI K-5 Graduate “A1” (daughter/consultant) and DLI 3rd Grader “A2” (son/consultant)"),
  );
}

// ------------------------------------------------------------ ⏱️ context for reloj.js

const ctx = {
  OP, app, now, el, en, fill, mount, announce, crumbs, homeCrumb, infoButton, renderFooter,
  render, setKeyHandler, onLeave, ssGet, ssSet, say, sayBtn, speakable, echoLine, strategyCard,
  answerWidget, promptText, frase, createLola, store, tablePlayed, fmtTime, actIcon, reducedMotion, tableName,
  guardLeave, factHint, headerIntoView, openDialog,
};

// boot: learn whether clips exist, then paint (offline → instant fallback)
// Wait for clips AND the browser's voice list before the first paint
// (Chrome reports voices asynchronously), then re-render if a voice turns
// up later — otherwise every 🔊 / chant / 🎧 stays hidden (2026-12-02).
Promise.all([initClips("../audio/"), voicesSettled()]).finally(() => { if (!painted) render(); });
onVoicesChange(() => { if (!LIVE_SCREENS.includes(parseRoute().screen)) render(); });
