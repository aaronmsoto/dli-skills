/**
 * 🔢 Calcula — on-screen number keypad (docs/CALCULA.md §7 Escribe, §11).
 * Phone-style 3×4 grid (1-2-3 / 4-5-6 / 7-8-9 / ⌫-0-✓), keys ≥ 56 px.
 * The physical keyboard (digits, Backspace, Enter) is routed in by the
 * host through `handleKey(e)` so one global key handler owns the screen.
 * Answers are 0–144, so entry is capped at 3 digits.
 */
import { el } from "../../js/menu.js";

const MAX_DIGITS = 3;

/**
 * createKeypad({ onSubmit(value:number), label }) →
 *   { el, handleKey(e) → bool, clear(), disable(bool), focus(), value() }
 */
export function createKeypad({ onSubmit, label = "Tu respuesta / Your answer" } = {}) {
  let text = "";
  let disabled = false;
  const entry = el("output", { class: "ca-entry", "aria-label": label, "data-empty": "true" }, "?");
  const keys = [];
  const ok = el("button", {
    class: "ca-key ca-key-ok", type: "button", "aria-label": "Comprobar / Check", disabled: true,
    onclick: () => submit(),
  }, "✓");
  const del = el("button", {
    class: "ca-key ca-key-del", type: "button", "aria-label": "Borrar / Delete",
    onclick: () => back(),
  }, "⌫");
  const digit = (d) => {
    const b = el("button", { class: "ca-key", type: "button", "data-key": String(d), onclick: () => press(d) }, String(d));
    keys.push(b);
    return b;
  };
  const grid = el("div", { class: "ca-keypad", role: "group", "aria-label": "Teclado numérico / Number pad" },
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit), del, digit(0), ok);

  function paint() {
    entry.textContent = text || "?";
    entry.setAttribute("data-empty", String(!text));
    ok.disabled = disabled || !text;
    del.disabled = disabled || !text;
    for (const k of keys) k.disabled = disabled;
  }
  function press(d) {
    if (disabled) return;
    if (text === "0") text = ""; // no leading zeros
    if (text.length >= MAX_DIGITS) return;
    text += String(d);
    paint();
  }
  function back() {
    if (disabled) return;
    text = text.slice(0, -1);
    paint();
  }
  function submit() {
    if (disabled || !text) return;
    onSubmit?.(Number(text));
  }
  paint();

  return {
    el: el("div", { class: "ca-pad-wrap" }, entry, grid),
    entry,
    /** Physical keyboard: returns true when the key was handled. */
    handleKey(e) {
      if (disabled) return false;
      if (/^[0-9]$/.test(e.key)) { press(Number(e.key)); return true; }
      if (e.key === "Backspace") { e.preventDefault(); back(); return true; }
      if (e.key === "Enter") {
        // a focused button handles its own Enter (native click)
        if (document.activeElement?.closest?.(".ca-keypad")) return false;
        e.preventDefault();
        submit();
        return true;
      }
      return false;
    },
    clear() { text = ""; paint(); },
    disable(v = true) { disabled = v; paint(); },
    value: () => (text ? Number(text) : null),
    focus() { (keys[0])?.focus({ preventScroll: true }); },
  };
}
