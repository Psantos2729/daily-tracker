// formulas.js — math formulas (MathLive) for the long text fields of the Math Zone and SAT Prep.
//
// MathLive 0.111.1 (MIT license, js/vendor/mathlive/LICENSE.txt) is copied into the project:
// no CDN, no npm. It is loaded only the first time a formula is needed (dynamic import),
// so the app starts as fast as before.

import { createIcon } from "./icons.js";

const MATHLIVE_PATH ="./vendor/mathlive/mathlive.min.mjs";

// A tab of the virtual keyboard. Each key inserts its LaTeX: #? is an empty box to fill,
// #@ is what was just before the cursor (so "5" then "n!" gives 5!).
const CALCULUS_LAYOUT = {
  label: "∑ ∫",
  tooltip: "Calculus",
  rows: [
    ["\\sum_{#?}^{#?}", "\\prod_{#?}^{#?}", "\\int_{#?}^{#?}", "\\lim_{#?\\to#?}", "\\infty", "\\binom{#?}{#?}"],
    ["\\frac{#@}{#?}", "\\frac{d}{dx}", "\\frac{d#?}{d#?}", "#@'", "#@!", "\\sqrt[#?]{#?}"],
    ["\\log_{#?}", "\\ln", "\\sin", "\\cos", "\\tan", "|#?|"],
    ["[left]", "[right]", "[backspace]", "[return]"],
  ].map((row) => row.map((key) => (key.startsWith("[") ? key : { latex: key }))),
};

// The promise of the first import, reused by every later call (the library loads only once).
let mathLivePromise = null;

/** Loads MathLive once and returns the library module. */
export function loadMathLive() {
  if (!mathLivePromise) {
    mathLivePromise = import(MATHLIVE_PATH).then((mathLive) => {
      const { MathfieldElement } = mathLive;
      // Relative to mathlive.min.mjs: js/vendor/mathlive/fonts/ (works offline and on GitHub Pages).
      MathfieldElement.fontsDirectory = "./fonts";
      // No keyboard sounds (decided by Paolo, 2026-11-03): nothing to load.
      MathfieldElement.soundsDirectory = null;
      // The virtual keyboard's tabs: MathLive's own, plus one with what the default ones
      // lack (sums, combinations…). Its texts stay in English (decided by Paolo, 2026-11-04).
      window.mathVirtualKeyboard.layouts = ["numeric", CALCULUS_LAYOUT, "symbols", "alphabetic", "greek"];
      return mathLive;
    }).catch((error) => {
      // Allow a retry later (for example, if the file failed to load once).
      mathLivePromise = null;
      throw error;
    });
  }
  return mathLivePromise;
}

// ---------- Reading formulas inside a text ----------

// A formula lives inside the text between \( and \): "La raíz es \(\sqrt{2}\) aprox."
// ($…$ is not used: SAT problems talk about money, "$5 y $6").
const OPEN = "\\(";
const CLOSE = "\\)";

/**
 * Where each complete formula is: [{ start, end, latex }], where text.slice(start, end)
 * is the whole "\(…\)" (delimiters included) and latex is what is inside, trimmed.
 * A \( without its \) is not a formula.
 */
export function findFormulaRanges(text) {
  const ranges = [];
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf(OPEN, index);
    const close = start === -1 ? -1 : text.indexOf(CLOSE, start + OPEN.length);
    if (start === -1 || close === -1) {
      break; // no more complete formulas
    }
    const end = close + CLOSE.length;
    ranges.push({ start, end, latex: text.slice(start + OPEN.length, close).trim() });
    index = end;
  }
  return ranges;
}

/** The formula that has the cursor (position) strictly inside it, or null. */
export function findFormulaAt(text, position) {
  return findFormulaRanges(text).find((range) => range.start < position && position < range.end) || null;
}

/**
 * Splits a text into pieces of plain text and formulas, in order.
 * "a \(x^2\) b" → [{ type: "text", value: "a " }, { type: "math", value: "x^2" }, { type: "text", value: " b" }]
 * A \( without its \) stays as text. An empty formula \(\) is dropped.
 */
export function splitFormulas(text) {
  const parts = [];
  let plain = ""; // text collected since the last formula
  let index = 0;

  for (const range of findFormulaRanges(text)) {
    plain += text.slice(index, range.start);
    if (range.latex !== "") {
      if (plain !== "") {
        parts.push({ type: "text", value: plain });
        plain = "";
      }
      parts.push({ type: "math", value: range.latex });
    }
    index = range.end;
  }

  plain += text.slice(index);
  if (plain !== "") {
    parts.push({ type: "text", value: plain });
  }
  return parts;
}

/** The text with each formula replaced by "[fórmula]" (for one-line previews). */
export function hideFormulas(text) {
  return splitFormulas(text)
    .map((part) => (part.type === "math" ? "[fórmula]" : part.value))
    .join("");
}

/**
 * A <p> with the text, where each formula is drawn by MathLive.
 * Plain text goes in text nodes (never innerHTML). While MathLive loads, a formula is
 * shown as its LaTeX; if it can't load (very rare), it stays like that.
 */
export function createRichText(text, className) {
  const paragraph = document.createElement("p");
  paragraph.className = className;

  for (const part of splitFormulas(text)) {
    if (part.type === "text") {
      paragraph.appendChild(document.createTextNode(part.value));
      continue;
    }
    // <math-field> is a "custom element": an HTML tag that MathLive defines. Until the
    // library loads, the browser treats it as an unknown tag and just shows its text.
    const formula = document.createElement("math-field");
    formula.className = "formula-read";
    formula.setAttribute("read-only", "");
    formula.tabIndex = -1; // reading only: Tab skips it
    formula.textContent = part.value;
    // A wrapper that slides sideways when the formula is wider than the row
    // (the formula itself ignores touches, so the swipe reaches the wrapper)
    const scroller = document.createElement("span");
    scroller.className = "formula-scroll";
    scroller.appendChild(formula);
    paragraph.appendChild(scroller);
  }

  if (paragraph.querySelector("math-field")) {
    loadMathLive().catch((error) => console.error("MathLive no cargó:", error));
  }
  return paragraph;
}

// ---------- Writing formulas: the "Σ Fórmula" button ----------

/**
 * The "Σ Fórmula" button for a textarea, and the panel it opens below it.
 * The panel has a MathLive field (what you type is drawn right away) and
 * Insertar · Cancelar. Insertar puts "\(…\)" where the textarea's cursor was;
 * if the cursor was inside a formula, it opens with that formula and replaces it.
 * It only changes the textarea (and fires "input"): saving is still the form's "Guardar",
 * and it never calls actions.render (that would rebuild the form and lose what is written).
 */
export function createFormulaTools(textarea) {
  const tools = document.createElement("div");
  tools.className = "formula-tools";

  const button = document.createElement("button");
  button.type = "button"; // not "submit": it must not save the form
  button.className = "add-button formula-button";
  button.append(createIcon("sigma", 16), "Fórmula");
  tools.appendChild(button);

  let panel = null; // the open panel, or null

  // On a phone the virtual keyboard covers the bottom of the screen: leave room below the
  // page for it and scroll so Insertar · Cancelar stay just above it.
  function keepAboveKeyboard() {
    const keyboard = window.mathVirtualKeyboard;
    const height = keyboard.visible ? keyboard.boundingRect.height : 0;
    document.body.style.paddingBottom = height > 0 ? `${height}px` : "";
    if (height > 0 && panel) {
      const limit = window.innerHeight - height - 12;
      const bottom = panel.getBoundingClientRect().bottom;
      if (bottom > limit) {
        window.scrollBy(0, bottom - limit);
      }
    }
  }

  function closePanel() {
    if (panel) {
      window.mathVirtualKeyboard?.removeEventListener("geometrychange", keepAboveKeyboard);
      window.mathVirtualKeyboard?.hide();
      document.body.style.paddingBottom = "";
      panel.remove();
      panel = null;
      button.setAttribute("aria-expanded", "false");
    }
  }

  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", async () => {
    if (panel) {
      closePanel(); // a second tap closes it, like Cancelar
      return;
    }

    // Remember where to put the formula before the cursor leaves the textarea
    const text = textarea.value;
    const existing = findFormulaAt(text, textarea.selectionStart);
    const target = existing
      ? { start: existing.start, end: existing.end, latex: existing.latex }
      : { start: textarea.selectionStart, end: textarea.selectionEnd, latex: "" };

    panel = document.createElement("div");
    panel.className = "formula-panel is-entering";
    button.setAttribute("aria-expanded", "true");
    tools.appendChild(panel);
    const thisPanel = panel;

    let mathLive;
    try {
      mathLive = await loadMathLive();
    } catch (error) {
      console.error("MathLive no cargó:", error);
      closePanel();
      return;
    }
    if (panel !== thisPanel) {
      return; // closed while the library was loading
    }

    const field = new mathLive.MathfieldElement();
    field.className = "formula-edit";
    field.value = target.latex;
    field.setAttribute("aria-label", "Fórmula");

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "button-secondary";
    cancel.textContent = "Cancelar";

    const insert = document.createElement("button");
    insert.type = "button";
    insert.className = "button-secondary math-save";
    insert.textContent = existing ? "Reemplazar" : "Insertar";

    const footer = document.createElement("div");
    footer.className = "formula-panel-footer";
    footer.append(cancel, insert);
    panel.append(field, footer);

    function insertFormula() {
      // Without the empty boxes (\placeholder{}) of keys like ∑ that were left unfilled
      const latex = field.getValue("latex-without-placeholders").trim();
      closePanel();
      if (latex === "") {
        textarea.focus();
        return; // an empty formula inserts nothing
      }
      // If the text was changed while the panel was open, the remembered spot may be
      // wrong: then the formula goes where the cursor is now, replacing nothing.
      const changed = textarea.value !== text;
      const start = changed ? textarea.selectionStart : target.start;
      const end = changed ? textarea.selectionStart : target.end;
      const formula = `${OPEN}${latex}${CLOSE}`;
      textarea.value = textarea.value.slice(0, start) + formula + textarea.value.slice(end);
      textarea.focus();
      textarea.setSelectionRange(start + formula.length, start + formula.length);
      textarea.dispatchEvent(new Event("input", { bubbles: true })); // grows the box (fitToText)
    }

    function cancelFormula() {
      closePanel();
      textarea.focus();
    }

    insert.addEventListener("click", insertFormula);
    cancel.addEventListener("click", cancelFormula);
    // Enter inserts, Esc cancels (capture: before MathLive uses the key itself)
    field.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          insertFormula();
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancelFormula();
        }
      },
      { capture: true }
    );
    // The ↵ key of the virtual keyboard doesn't send a keydown: MathLive reports it as
    // an "input" of type "insertLineBreak" instead
    field.addEventListener("input", (event) => {
      if (event.inputType === "insertLineBreak") {
        insertFormula();
      }
    });

    window.mathVirtualKeyboard.addEventListener("geometrychange", keepAboveKeyboard);
    field.focus();
  });

  return tools;
}
