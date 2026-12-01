/**
 * ⏱️ Contrarreloj — timed practice (binding spec: docs/CALCULA.md §8).
 * Setup (#/reloj) → run (#/reloj/jugar) → results in place. Opt-in,
 * private, self-referenced: the ONLY comparison is the learner's own
 * personal best for the exact signature (tables + limit). Never stars.
 * Anxiety guardrails: Modo calma (no clock), hideable clock, a calm
 * shrinking bar that never turns red, timer state announced only at
 * start and end, immediate ~1 s correction on a miss, untimed
 * "Corrige tus errores" afterwards.
 * All UI helpers arrive through `ctx` from app.js (no circular import);
 * all time is read through ctx.now() so e2e can drive the clock.
 */
import {
  TABLES, RUTA, TIME_LIMITS, defaultSeconds, buildTimed, timedSignature, makeItem, factId,
} from "./facts.js";
import { palabra } from "./numeros.js";

const MODES = [
  { key: "escribe", label: "✏️ Teclado", en: "Keypad" },
  { key: "elige", label: "🔢 Opciones", en: "Choices" },
  { key: "palabras", label: "🔤 Palabras", en: "Spanish words" },
];
const CLOCKS = [
  { key: "barra", label: "📏 Barra", en: "Bar" },
  { key: "segundos", label: "🔢 Segundos", en: "Seconds" },
  { key: "escondido", label: "🙈 Escondido", en: "Hidden" },
];
const OK_FLASH_MS = 350;
const MISS_SHOW_MS = 1000;
const TICK_MS = 200;
const CFG_KEY = "calcula.reloj";

const timeLabel = (s) => (s == null ? "🌿 Sin reloj (Modo calma)" : `${s / 60} min`);
/** Personal best, child-facing (NH-2): "correct within the limit" — "3 bien en 3 min". */
const bestText = (best, seconds) => `${best.correct} bien ${seconds == null ? "en Modo calma" : `en ${seconds / 60} min`}`;
const tablesText = (ts) => (ts.length === 13 ? "todas las tablas" : ts.length === 1 ? `la tabla del ${ts[0]}` : `las tablas del ${ts.slice(0, -1).join(", ")} y del ${ts[ts.length - 1]}`);

function loadCfg(ctx) {
  let cfg = null;
  try { cfg = JSON.parse(ctx.ssGet(CFG_KEY) || "null"); } catch { cfg = null; }
  const ok = cfg && Array.isArray(cfg.tables);
  const tables = ok ? cfg.tables.map(Number).filter((t) => TABLES.includes(t)) : [];
  return {
    tables,
    seconds: ok && (cfg.seconds === null || TIME_LIMITS.includes(cfg.seconds)) ? cfg.seconds : defaultSeconds(tables),
    userTime: !!cfg?.userTime,
    mode: MODES.some((m) => m.key === cfg?.mode) ? cfg.mode : "escribe",
    clock: CLOCKS.some((c) => c.key === cfg?.clock) ? cfg.clock : "barra",
  };
}

/** A row of aria-pressed toggle buttons acting as a single choice. */
function choiceGroup(ctx, { label, options, value, onPick, cls }) {
  const { el } = ctx;
  const buttons = options.map((o) => el("button", {
    class: `ca-opt-btn ${cls}`, type: "button", "aria-pressed": String(o.value === value), "data-value": String(o.value),
    onclick: () => {
      for (const b of buttons) b.setAttribute("aria-pressed", String(b === btnOf(o)));
      onPick(o.value);
    },
  }, o.label, o.en ? ctx.en(o.en) : null));
  const btnOf = (o) => buttons[options.indexOf(o)];
  return el("div", { class: "ca-opt-group", role: "group", "aria-label": label }, buttons);
}

// ------------------------------------------------------------ setup

/**
 * NH-3: never open on an empty setup — the table last played this session,
 * else the first played table on the Ruta sugerida, else the 2s.
 */
function preselect(ctx) {
  const last = Number(ctx.ssGet("calcula.lastTable"));
  if (ctx.ssGet("calcula.lastTable") && TABLES.includes(last)) return [last];
  const played = RUTA.find((t) => ctx.tablePlayed(t));
  return [played ?? 2];
}

export function renderRelojSetup(ctx) {
  const { el, en, fill, store, OP } = ctx;
  const cfg = loadCfg(ctx);
  const pre = ctx.ssGet("calcula.reloj.pre");
  if (pre != null && pre !== "") {
    ctx.ssSet("calcula.reloj.pre", "");
    cfg.tables = [Number(pre)];
    cfg.userTime = false;
    cfg.seconds = defaultSeconds(cfg.tables);
  } else if (!cfg.tables.length) {
    cfg.tables = preselect(ctx);
    cfg.userTime = false;
    cfg.seconds = defaultSeconds(cfg.tables);
  }
  const save = () => ctx.ssSet(CFG_KEY, JSON.stringify(cfg));

  const tableBtns = TABLES.map((t) => el("button", {
    class: "ca-tchip", type: "button", "data-table": String(t), "aria-pressed": String(cfg.tables.includes(t)),
    "aria-label": `Tabla del ${t}`,
    onclick: () => {
      cfg.tables = cfg.tables.includes(t) ? cfg.tables.filter((x) => x !== t) : [...cfg.tables, t].sort((a, b) => a - b);
      sync();
    },
  }, `×${t}`));
  const shortcut = (label, list) => el("button", {
    class: "ca-shortcut", type: "button",
    onclick: () => { cfg.tables = [...list]; sync(); },
  }, label);

  const timeBox = el("div", { class: "ca-time-box" });
  const clockSection = el("section", { class: "ca-setup-sec ca-clock-sec" });
  const nudge = el("div", { class: "ca-nudge", role: "status" });
  const summary = el("p", { class: "ca-summary" });
  const pickHint = el("p", { class: "ca-pick-hint", role: "status" });
  function start() {
    if (!cfg.tables.length) {
      // aria-disabled (NH-3): explain and take her to the chips instead of doing nothing
      tableBtns[0].scrollIntoView({ block: "center", behavior: ctx.reducedMotion() ? "auto" : "smooth" });
      tableBtns[0].focus({ preventScroll: true });
      ctx.announce("Elige al menos una tabla. / Pick at least one table.");
      return;
    }
    save();
    location.hash = "#/reloj/jugar";
  }
  const startBtn = el("button", { class: "btn primary ca-start", type: "button", onclick: start }, "▶️ ¡Empezar! ", en("Start"));

  function paintTime() {
    fill(timeBox, choiceGroup(ctx, {
      label: "Tiempo / Time limit", cls: "ca-time-opt",
      options: TIME_LIMITS.map((s) => ({
        value: s == null ? "calma" : s,
        label: timeLabel(s) + (s === defaultSeconds(cfg.tables) && cfg.tables.length ? " ★" : ""),
      })),
      value: cfg.seconds == null ? "calma" : cfg.seconds,
      onPick: (v) => { cfg.seconds = v === "calma" ? null : v; cfg.userTime = true; sync(false); },
    }), el("p", { class: "ca-setup-note" }, "★ = sugerido: 1 minuto por tabla. ", en("★ = suggested: 1 minute per table.")));
  }

  function sync(repaintTime = true) {
    for (const b of tableBtns) b.setAttribute("aria-pressed", String(cfg.tables.includes(Number(b.dataset.table))));
    if (!cfg.userTime) cfg.seconds = defaultSeconds(cfg.tables);
    if (repaintTime) paintTime();
    clockSection.hidden = cfg.seconds == null;
    const fresh = cfg.tables.filter((t) => !ctx.tablePlayed(t));
    fill(nudge, fresh.length
      ? [el("p", {}, `🤔 ¿Estudiamos primero ${fresh.length === 1 ? `la tabla del ${fresh[0]}` : `las tablas del ${fresh.slice(0, 3).join(", ")}`}? `,
        en("Study first? (just a suggestion)")),
      el("p", { class: "ca-nudge-links" }, fresh.slice(0, 3).map((t) => el("a", { class: "btn ca-nudge-link", href: `#/estudia/${t}` }, `📖 Estudia la tabla del ${t}`)))]
      : null);
    nudge.hidden = !fresh.length;
    const n = cfg.tables.length * 13;
    fill(pickHint, cfg.tables.length ? null : ["👇 Toca una tabla para empezar. ", en("Tap a table to start.")]);
    pickHint.hidden = !!cfg.tables.length;
    if (!cfg.tables.length) fill(summary, "Elige al menos una tabla. ", en("Pick at least one table."));
    else {
      const best = store.getTimed(timedSignature(OP, cfg.tables, cfg.seconds));
      fill(summary, `${n} preguntas · ${cfg.seconds == null ? "🌿 sin reloj" : `${cfg.seconds / 60} min`}`,
        best ? el("span", { class: "ca-summary-best" }, ` · 🏆 ${bestText(best, cfg.seconds)}`) : null);
    }
    startBtn.setAttribute("aria-disabled", String(!cfg.tables.length));
    save();
  }

  fill(clockSection,
    el("h2", {}, "4 · Reloj ", el("span", { class: "h-en", lang: "en" }, "(clock display)")),
    choiceGroup(ctx, {
      label: "Reloj / Clock display", cls: "ca-clock-opt",
      options: CLOCKS.map((c) => ({ value: c.key, label: c.label, en: c.en })),
      value: cfg.clock, onPick: (v) => { cfg.clock = v; save(); },
    }));

  ctx.mount(
    ctx.crumbs(ctx.homeCrumb()),
    el("h1", { class: "ca-h1" }, "⏱️ Contrarreloj ", ctx.infoButton("reloj")),
    el("p", { class: "ca-reloj-intro" }, "Tú eliges las tablas y el tiempo. Solo compites contra tu mejor marca. Es opcional: las estrellas ⭐ no dependen del reloj.",
      en("You choose. You only race your own best. Optional — stars never depend on the clock.")),
    el("section", { class: "ca-setup-sec" },
      el("h2", {}, "1 · Tablas ", el("span", { class: "h-en", lang: "en" }, "(tables)")),
      pickHint,
      el("div", { class: "ca-tchips", role: "group", "aria-label": "Tablas / Tables" }, tableBtns),
      el("div", { class: "ca-shortcuts", role: "group", "aria-label": "Atajos / Shortcuts" },
        shortcut("0–5", [0, 1, 2, 3, 4, 5]), shortcut("6–12", [6, 7, 8, 9, 10, 11, 12]),
        shortcut("Todas", TABLES), shortcut("Ninguna", []))),
    nudge,
    el("section", { class: "ca-setup-sec" },
      el("h2", {}, "2 · Tiempo ", el("span", { class: "h-en", lang: "en" }, "(time)")), timeBox),
    el("section", { class: "ca-setup-sec" },
      el("h2", {}, "3 · Respuestas ", el("span", { class: "h-en", lang: "en" }, "(answer with)")),
      choiceGroup(ctx, {
        label: "Respuestas / Answer mode", cls: "ca-mode-opt",
        options: MODES.map((m) => ({ value: m.key, label: m.label, en: m.en })),
        value: cfg.mode, onPick: (v) => { cfg.mode = v; save(); },
      })),
    clockSection,
    // CW-3: sticky summary + start bar (≤ 768 px) — always in reach
    el("div", { class: "ca-start-row" }, summary, startBtn),
    ctx.renderFooter(),
  );
  sync();
  // Enter starts the run when focus is not on a button/link (CW-3)
  ctx.setKeyHandler((e) => {
    if (e.key === "Enter" && !document.activeElement?.closest?.("button, a, input, summary")) {
      e.preventDefault();
      start();
    }
  });
}

// ------------------------------------------------------------ run

export function renderRelojRun(ctx) {
  const { el, en, fill, store, OP, now } = ctx;
  const cfg = loadCfg(ctx);
  if (!cfg.tables.length) { location.hash = "#/reloj"; return; }
  const sig = timedSignature(OP, cfg.tables, cfg.seconds);
  const prev = store.getTimed(sig);
  const facts = buildTimed(OP, cfg.tables);
  const total = facts.length;
  const queue = facts.map((f) => ({ fact: f }));
  const limitMs = cfg.seconds == null ? null : cfg.seconds * 1000;
  const start = now();
  let pos = 0;
  let answered = 0;
  let correct = 0;
  const wrong = [];
  let over = false;
  let pending = 0;
  // NH-4: the clock stops while feedback (✓ flash, miss correction) or the
  // leave dialog is on screen — `pausedMs` is time that never counts
  let pausedMs = 0;
  let pausedAt = null;
  const pause = () => { if (pausedAt == null) pausedAt = now(); };
  const resume = () => { if (pausedAt != null) { pausedMs += now() - pausedAt; pausedAt = null; } };
  const elapsedNow = () => now() - start - pausedMs - (pausedAt == null ? 0 : now() - pausedAt);

  // timer display — never red, no sounds; numbers only in "segundos".
  // CW-2: amber/sand, ⏱️ + a visible "Tiempo / Time" label, so it can't be
  // mistaken for a progress bar ("Pregunta 3 de 13" is the progress).
  const fillBar = el("span", { class: "ca-timefill", style: "width:100%" });
  const srTime = el("span", { class: "sr-only" });
  const secText = el("span", { class: "ca-timesecs" });
  const timeLbl = () => el("span", { class: "ca-time-label" }, "⏱️ Tiempo ", el("span", { class: "h-en", lang: "en" }, "Time"));
  let timerBox;
  if (limitMs == null) timerBox = el("p", { class: "ca-timer ca-timer-calma" }, "🌿 Modo calma — sin reloj ", en("No clock"));
  else if (cfg.clock === "escondido") timerBox = el("p", { class: "ca-timer ca-timer-hidden" }, "🙈 Reloj escondido ", en("Clock hidden"));
  else if (cfg.clock === "segundos") timerBox = el("div", { class: "ca-timer ca-timer-secs", role: "timer", "aria-label": "Tiempo / Time" }, timeLbl(), " ", secText);
  else timerBox = el("div", { class: "ca-timer ca-timer-bar", role: "timer", "aria-label": "Tiempo / Time" },
    timeLbl(), el("span", { class: "ca-timebar", "aria-hidden": "true" }, fillBar), srTime);

  const progress = el("p", { class: "ca-run-progress" });
  const lolaObj = ctx.createLola(44);
  const setLola = (st) => lolaObj.setState(st);
  const head = el("div", { class: "ca-run-head" }, timerBox, el("span", { class: "ca-round-lola" }, lolaObj.el));
  const stage = el("div", { class: "stage ca-stage ca-run-stage" });
  ctx.mount(
    ctx.crumbs(el("a", { href: "#/reloj" }, "← Contrarreloj")),
    el("h1", { class: "ca-round-title" }, ctx.actIcon("⏱️"), " Contrarreloj ",
      el("span", { class: "ca-round-sub" }, `· ${cfg.tables.length === 13 ? "todas" : cfg.tables.join(", ")} · ${cfg.seconds == null ? "calma" : `${cfg.seconds / 60} min`}`)),
    head,
    progress,
    stage,
    ctx.renderFooter(),
  );

  function tick() {
    if (over) return;
    if (limitMs != null) {
      const elapsed = elapsedNow();
      const left = Math.max(0, limitMs - elapsed);
      fillBar.style.width = `${(left / limitMs) * 100}%`;
      const t = ctx.fmtTime(left);
      secText.textContent = t;
      srTime.textContent = `Quedan ${t}`;
      if (elapsed >= limitMs) finish(true);
    }
  }
  const iv = setInterval(tick, TICK_MS);
  ctx.onLeave(() => { over = true; clearInterval(iv); clearTimeout(pending); });
  // NH-5: leaving mid-run asks first; the clock waits while she decides
  ctx.guardLeave({ pause, resume });
  tick();
  ctx.announce(limitMs == null ? `¡Empieza! Modo calma: ${total} preguntas, sin reloj.` : `¡Empieza! ${total} preguntas en ${cfg.seconds / 60} ${cfg.seconds === 60 ? "minuto" : "minutos"}.`);

  const endBtn = () => el("button", {
    class: "btn ca-end", type: "button",
    onclick: () => { if (!over) finish(false, true); },
  }, "🏁 Terminar ", en("Finish"));

  function renderItem() {
    resume();
    if (over) return;
    if (pos >= queue.length) return finish(false);
    const f = queue[pos].fact;
    progress.textContent = `Pregunta ${answered + 1} de ${total}`;
    setLola("is-idle");
    ctx.headerIntoView(head);
    const shown = now();
    const item = makeItem(f, cfg.mode);
    const flash = el("div", { class: "ca-flash", "aria-hidden": "true" });
    const card = el("div", { class: "prompt ca-prompt ca-run-prompt", "data-fact": item.id }, ctx.infoButton("reloj"),
      el("p", { class: "ca-q", lang: "es" }, `${ctx.promptText(f)} = ?`), flash);
    const widget = ctx.answerWidget(item, cfg.mode, (ok, given) => {
      if (over) return;
      ctx.setKeyHandler(null);
      passBtn.disabled = true;
      store.recordFact(OP, f.a, f.b, { correct: ok, ms: now() - shown }, now());
      answered++;
      pos++;
      pause(); // NH-4: feedback time is never clock time
      if (ok) {
        correct++;
        card.classList.add("ca-flash-ok");
        flash.textContent = "✓";
        setLola("is-hop");
        pending = setTimeout(renderItem, OK_FLASH_MS);
      } else {
        wrong.push({ fact: f, given });
        card.classList.add("ca-flash-miss");
        fill(flash, el("span", { class: "ca-flash-eq" }, `${f.a} × ${f.b} = `), el("strong", {}, String(f.answer)));
        flash.removeAttribute("aria-hidden");
        ctx.announce(`${f.a} por ${f.b} es ${f.answer}`);
        pending = setTimeout(renderItem, MISS_SHOW_MS);
      }
    });
    const passBtn = el("button", {
      class: "btn ca-pass", type: "button",
      onclick: () => {
        if (over) return;
        queue.push({ fact: f });
        pos++;
        renderItem();
      },
    }, "⏭️ Pasa ", en("Skip"));
    fill(stage, card, widget.el, el("div", { class: "ca-pass-row" }, passBtn, endBtn()));
    ctx.setKeyHandler((e) => { if (widget.handleKey(e)) e.preventDefault(); });
  }

  function finish(expired, early = false) {
    if (over) return;
    resume();
    over = true;
    clearInterval(iv);
    clearTimeout(pending);
    ctx.setKeyHandler(null);
    ctx.guardLeave(null);
    const elapsed = elapsedNow();
    const ms = limitMs == null ? elapsed : Math.min(elapsed, limitMs);
    const unanswered = total - answered;
    // NH-2: a run where nothing was answered is not a run — no 🏆, no history
    const rec = answered > 0 ? store.recordTimed(sig, { correct, total, ms, answered }, now()) : null;
    ctx.announce(expired ? `¡Se acabó el tiempo! Contestaste ${answered}: ${correct} bien.` : `¡Terminaste! ${correct} de ${answered} bien.`);
    renderResults(ctx, { cfg, sig, prev, rec, correct, answered, total, ms, expired, early, unanswered, wrong, limitMs });
  }

  renderItem();
}

// ------------------------------------------------------------ results

function historyChart(ctx, history, best) {
  const { el } = ctx;
  if (!history.length) return null;
  // NH-17: one bar is not a trend — a text line until there are 2 runs
  if (history.length < 2) {
    return el("p", { class: "ca-history-first" }, "📈 Juega otra vez para ver tu progreso. ",
      el("span", { class: "h-en", lang: "en" }, "Play again to see your progress."));
  }
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    for (const k of kids) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  };
  const W = 320;
  const H = 150;
  const top = 22;
  const base = 120;
  const slot = W / 10;
  const bw = 20;
  const total = history[history.length - 1].total || 1;
  const yOf = (c) => base - (c / total) * (base - top);
  const bars = history.map((r, i) => {
    const x = i * slot + (slot - bw) / 2;
    const y = yOf(r.correct);
    const last = i === history.length - 1;
    return s("g", { class: last ? "ca-hbar ca-hbar-last" : "ca-hbar" },
      s("title", {}, `Vuelta ${i + 1}: ${r.correct} bien`),
      s("rect", { x, y: Math.min(y, base - 2), width: bw, height: Math.max(2, base - y), rx: 4 }),
      s("text", { x: x + bw / 2, y: Math.min(y, base - 2) - 5, "text-anchor": "middle", class: "ca-hval" }, String(r.correct)),
      s("text", { x: x + bw / 2, y: base + 16, "text-anchor": "middle", class: "ca-hlab" }, last ? "hoy" : String(i + 1)));
  });
  const by = yOf(best.correct);
  const summary = `Tus últimas ${history.length} vueltas: ${history.map((r) => `${r.correct} bien`).join(", ")}. Mejor marca: ${best.correct} bien.`;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "ca-hchart", role: "img", "aria-label": summary },
    s("line", { x1: 0, x2: W, y1: base, y2: base, class: "ca-haxis" }),
    s("line", { x1: 0, x2: W, y1: by, y2: by, class: "ca-hbest" }),
    s("text", { x: W - 2, y: by - 4, "text-anchor": "end", class: "ca-hlab" }, "mejor"),
    ...bars);
  return el("figure", { class: "ca-history" },
    el("figcaption", {}, `📈 Tus últimas vueltas (${history.length}) `, el("span", { class: "h-en", lang: "en" }, `· your last runs, correct answers`)),
    svg);
}

function renderResults(ctx, r) {
  const { el, en, fill, store, app } = ctx;
  const { cfg, sig, prev, rec, correct, answered, total, ms, expired, early, unanswered, wrong, limitMs } = r;
  const pct = answered ? Math.round((correct / answered) * 100) : 0;
  const lola = ctx.createLola(110);
  const none = answered === 0;
  lola.setState(none ? "is-idle" : rec.isNewBest ? "is-spin" : "is-celebrate");
  const seconds = cfg.seconds;

  // a re-run of the same tables with no clock (CW-4)
  const calmaRun = () => {
    ctx.ssSet("calcula.reloj", JSON.stringify({ ...cfg, seconds: null, userTime: true }));
    if (location.hash === "#/reloj/jugar") setTimeout(ctx.render, 0);
  };
  const calmaBtn = (cls = "btn") => el("a", { class: `${cls} ca-calma-again`, href: "#/reloj/jugar", onclick: calmaRun },
    "🌿 Prueba sin reloj ", en("Try with no clock"));

  let best = null;
  if (none) best = null;
  else if (rec.isNewBest) {
    best = el("p", { class: "ca-best ca-best-new" }, `🏆 ¡Tu mejor marca! ${bestText(rec.best, seconds)}`,
      !rec.isFirst && prev && correct === prev.correct ? " ¡Y más rápido!" : null, en("Your personal best!"));
  } else if (prev && correct === prev.correct) {
    best = el("p", { class: "ca-best ca-best-tie" }, `🤝 Igualaste tu mejor marca: ${bestText(prev, seconds)}.`, en("You matched your best."));
  } else {
    best = el("p", { class: "ca-best ca-best-chase" }, `Tu mejor marca: ${bestText(rec.best, seconds)} — ¡a por ella!`, en("Your best — go for it!"));
  }
  // NH-2 / CW-4: lead with what she DID; accuracy is over answered items
  const headline = none
    ? el("p", { class: "score-line ca-acc ca-acc-none" }, "Esta vez no contestaste ninguna. ¡No pasa nada! ",
      el("span", { class: "h-en", lang: "en" }, "You didn't answer any this time — that's OK."))
    : expired
      ? el("p", { class: "score-line ca-acc" }, `¡Contestaste ${answered}! ${correct} bien ✓`, el("span", { class: "ca-acc-pct" }, ` · ${pct}%`))
      : el("p", { class: "score-line ca-acc" }, `${correct} de ${answered} bien`, el("span", { class: "ca-acc-pct" }, ` · ${pct}%`));
  const leftWord = expired ? "sin tiempo" : "sin responder";
  const used = limitMs == null ? `🌿 Modo calma · ${ctx.fmtTime(ms)}` : `en ${ctx.fmtTime(ms)}`;
  const timeLine = el("p", { class: "ca-time-line" },
    expired ? "⏰ ¡Se acabó el tiempo! " : early ? "🏁 Terminaste antes. " : "",
    `Respondiste ${answered} de ${total} ${used}`,
    unanswered ? ` · ⏳ ${unanswered} ${leftWord}` : null,
    el("span", { class: "h-en", lang: "en" }, ` You answered ${answered} of ${total}.`));
  const fix = el("div", { class: "ca-fix" });
  const practica = wrong.length
    ? el("a", {
      class: "btn ca-practica", href: "#/tarjetas/practica",
      onclick: () => ctx.ssSet("calcula.deck", [...new Set(wrong.map((w) => factId(w.fact)))].join(",")),
    }, "🃏 Practica estas ", en("Flash cards of these"))
    : null;
  const fixBtn = wrong.length
    ? el("button", { class: "btn primary ca-fix-start", type: "button", onclick: () => startFix() },
      `✏️ Corrige tus errores (${wrong.length}) `, en("Fix your mistakes — no clock"))
    : null;
  // after a stressful run (expired, or < 60 %), offer the calm path (CW-4)
  const offerCalma = limitMs != null && !none && (expired || pct < 60);
  const h1 = el("h1", { tabindex: "-1" }, "Resultados ", el("span", { class: "h-en", lang: "en" }, "/ Results"));
  window.scrollTo(0, 0);
  app.replaceChildren(
    ctx.crumbs(el("a", { href: "#/reloj" }, "← Contrarreloj")),
    el("div", { class: "results ca-results ca-reloj-results", role: "region", "aria-label": "Resultados" },
      h1, lola.el,
      headline,
      timeLine,
      none
        ? el("div", { class: "result-actions ca-primary-next" },
          limitMs != null ? calmaBtn("btn primary") : null,
          el("a", { class: `btn ${limitMs == null ? "primary" : ""} ca-again`.trim(), href: "#/reloj/jugar", onclick: () => setTimeout(ctx.render, 0) }, "🔁 Otra vez ", en("Again")))
        : el("div", { class: "result-actions ca-primary-next" }, fixBtn, practica, offerCalma ? calmaBtn() : null),
      none ? null : el("ul", { class: "ca-run-counts" },
        el("li", {}, `✓ ${correct} bien`),
        el("li", {}, `✗ ${wrong.length} por corregir`),
        el("li", { class: "ca-sin-tiempo" }, `⏳ ${unanswered} ${leftWord}`)),
      best,
      none ? null : historyChart(ctx, store.timedHistory(sig), rec.best),
      fix,
      el("div", { class: "result-actions" },
        none ? null : el("a", { class: `btn ${wrong.length || offerCalma ? "" : "primary"} ca-again`.trim(), href: "#/reloj/jugar", onclick: () => setTimeout(ctx.render, 0) }, "🔁 Otra vez ", en("Again")),
        el("a", { class: "btn ca-change", href: "#/reloj" }, "⚙️ Cambiar ", en("Change settings")),
        el("a", { class: "btn", href: "#/" }, "← Inicio"))),
    ctx.renderFooter(),
  );
  h1.focus({ preventScroll: true });

  // ✏️ Corrige tus errores: untimed re-answer with the fact's own worked
  // hint (CW-6 — never the table's rule for a ×0 fact) + "Antes escribiste"
  function startFix() {
    fixBtn.hidden = true;
    let k = 0;
    const step = () => {
      if (k >= wrong.length) {
        ctx.setKeyHandler(null);
        fill(fix, el("p", { class: "ca-fix-done", tabindex: "-1" }, "✅ ¡Listo! Corregiste tus errores. ", en("Done — mistakes fixed.")));
        fix.querySelector(".ca-fix-done").focus();
        ctx.announce("¡Listo! Corregiste tus errores.");
        return;
      }
      const { fact: f, given } = wrong[k];
      const item = makeItem(f, cfg.mode);
      const hint = ctx.factHint(f, { reveal: false });
      const fb = el("div", { class: "feedback ca-feedback" });
      const widget = ctx.answerWidget(item, cfg.mode, (ok) => {
        fb.className = `feedback ${ok ? "good" : "bad"} ca-feedback`;
        k++;
        const next = el("button", { class: "btn primary ca-fix-next", type: "button", onclick: step },
          k >= wrong.length ? "Terminar ▶" : "Siguiente ▶");
        fill(fb, el("p", { class: "ca-fb-line" }, ok ? "✓ ¡Muy bien!" : `La respuesta es ${f.answer}.`), ctx.echoLine(f),
          el("p", { class: "ca-fb-tip" }, `💡 ${ctx.factHint(f).es}`), next);
        ctx.say(ctx.frase(f));
        ctx.announce(ctx.frase(f));
        ctx.setKeyHandler(null);
        setTimeout(() => next.isConnected && next.focus({ preventScroll: true }), 120);
      });
      const givenText = cfg.mode === "palabras" ? palabra(given) : String(given);
      const verb = cfg.mode === "escribe" ? "escribiste" : "elegiste";
      fill(fix,
        el("h2", { class: "ca-fix-title" }, `✏️ Corrige ${k + 1} de ${wrong.length} `, el("span", { class: "h-en", lang: "en" }, "(no clock)")),
        el("div", { class: "ca-strategy ca-fix-hint" },
          el("p", { class: "ca-fix-gave" }, `Antes ${verb} ${givenText}. `, el("span", { class: "h-en", lang: "en" }, `You answered ${givenText}.`)),
          el("p", { class: "ca-strategy-es" }, `💡 ${hint.es}`),
          el("p", { class: "ca-strategy-en h-en", lang: "en" }, hint.en)),
        el("div", { class: "prompt ca-prompt ca-fix-prompt", "data-fact": item.id }, el("p", { class: "ca-q", lang: "es" }, `${ctx.promptText(f)} = ?`)),
        widget.el, fb);
      ctx.setKeyHandler((e) => { if (widget.handleKey(e)) e.preventDefault(); });
      fix.scrollIntoView?.({ block: "start", behavior: ctx.reducedMotion() ? "auto" : "smooth" });
    };
    step();
  }
}
