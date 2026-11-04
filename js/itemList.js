// itemList.js — a list of things learned (theorems, concepts, problems…): rows that open to
// read, a form to add or edit, and delete. Used by the math zone and by SAT Prep.
// The look comes from the math-* styles in css/styles.css.

import { createId, getTodayString } from "./storage.js";
import { createIcon } from "./icons.js";
import { getSafeUrl } from "./components.js";
import { createFormulaTools, createRichText, hideFormulas } from "./formulas.js";

// fields of a list: what each item has, in the order they are shown and asked in the form.
//   type "text" = one line, "long" = a box that grows with the text, "url" = a link,
//   "image" = a link to a picture (both checked with getSafeUrl). The first field is the
//   item's name on its row.

// What is open. Only one list is on screen at a time, so one set is enough.
// Only lives while the app is open (like viewedMonday in habitsView.js).
let shownListId = null; // the list these belong to ("algebra-concepts")
let openItemId = null; // the item expanded to read it (one at a time)
let editingItemId = null; // the item whose form is open, "new" = adding one, null = none

// Nothing expanded and no form open
export function closeItemList() {
  openItemId = null;
  editingItemId = null;
}

// ---------- One list ----------

// Title and count, "Agregar" (or the form to add), and the rows, newest first.
// list:     { key, label, one, many, fields } (see MATH_LISTS in mathView.js)
// category: { id, name }; only the items with item.category === category.id are shown
// store:    the object that holds the array, e.g. data.math (store[list.key] = the items)
export function createItemListPanel(list, category, store, actions) {
  // Another list than last time (other tab, category or screen): start closed
  const listId = `${category.id}-${list.key}`;
  if (listId !== shownListId) {
    closeItemList();
    shownListId = listId;
  }

  // New items are pushed at the end, so reversing puts the newest first
  const items = store[list.key].filter((item) => item.category === category.id).reverse();

  const panel = document.createElement("section");
  panel.className = "panel panel-section math-list";

  const head = document.createElement("div");
  head.className = "math-list-head";
  const title = document.createElement("h2");
  title.className = "panel-title";
  title.textContent = list.label;
  const count = document.createElement("span");
  count.className = "panel-count";
  count.textContent = String(items.length);
  head.append(title, count);
  panel.appendChild(head);

  if (editingItemId === "new") {
    panel.appendChild(createItemForm(list, null, category, store, actions));
  } else {
    const add = document.createElement("button");
    add.type = "button";
    add.className = "button-secondary add-button math-add";
    add.append(createIcon("plus", 16), "Agregar");
    add.addEventListener("click", () => {
      editingItemId = "new";
      actions.render({ focusId: `${listId}-new` });
    });
    head.appendChild(add);
  }

  if (items.length === 0 && editingItemId !== "new") {
    const empty = document.createElement("p");
    empty.className = "math-empty";
    empty.textContent = `Todavía no hay ${list.many} en ${category.name}.`;
    panel.appendChild(empty);
  }

  const rows = document.createElement("ul");
  rows.className = "rows rows-detail math-rows";
  for (const item of items) {
    rows.appendChild(createItemRow(item, list, category, store, actions));
  }
  panel.appendChild(rows);
  return panel;
}

// A row: the name and the first line of its text. Tapping it opens it to read.
function createItemRow(item, list, category, store, actions) {
  const row = document.createElement("li");
  row.className = "row math-row";
  const [titleField, ...otherFields] = list.fields;
  const isOpen = item.id === openItemId;

  // While editing, the form takes the place of the row
  if (item.id === editingItemId) {
    row.appendChild(createItemForm(list, item, category, store, actions));
    return row;
  }

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "math-toggle";
  toggle.setAttribute("aria-expanded", String(isOpen));

  const name = document.createElement("span");
  name.className = "math-row-name";
  name.textContent = item[titleField.key];
  toggle.appendChild(name);

  const firstLong = otherFields.find((field) => field.type === "long");
  // First line, with each formula as "[fórmula]" (it is too small to draw here)
  const preview = firstLong ? hideFormulas((item[firstLong.key] || "").split("\n")[0]).trim() : "";
  if (!isOpen && preview !== "") {
    const previewText = document.createElement("span");
    previewText.className = "math-row-preview";
    previewText.textContent = preview;
    toggle.appendChild(previewText);
  }

  const chevron = createIcon(isOpen ? "up" : "down", 18);
  chevron.classList.add("math-row-chevron");
  toggle.appendChild(chevron);

  toggle.addEventListener("click", () => {
    openItemId = isOpen ? null : item.id;
    actions.render({ expandedId: openItemId });
  });
  row.appendChild(toggle);

  if (isOpen) {
    row.appendChild(createItemDetails(item, list, store, actions));
  }
  return row;
}

// The open item: one block per field that has something, then Editar · Borrar
function createItemDetails(item, list, store, actions) {
  const details = document.createElement("div");
  details.className = "math-details";
  if (actions.flash.expandedId === item.id) {
    details.classList.add("is-entering");
  }

  for (const field of list.fields.slice(1)) {
    const value = (item[field.key] || "").trim();
    if (value === "") {
      continue;
    }

    if (field.type === "url") {
      // Only a safe http/https link is shown
      const url = getSafeUrl(value);
      if (url === null) {
        continue;
      }
      const link = document.createElement("a");
      link.className = "resource-link math-link";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.append("Abrir enlace", createIcon("external", 14));
      details.appendChild(link);
      continue;
    }

    if (field.type === "image") {
      // Only a safe http/https link is shown. Without internet, pictures from other
      // sites don't load (the service worker only keeps the app's own files).
      const url = getSafeUrl(value);
      if (url !== null) {
        details.appendChild(createImageBlock(url, item[list.fields[0].key]));
      }
      continue;
    }

    const block = document.createElement("div");
    block.className = "math-block";
    const label = document.createElement("p");
    label.className = "field-label";
    label.textContent = field.label;
    // Text with its formulas \(…\) drawn; white-space: pre-wrap keeps the line breaks
    const text = createRichText(value, "math-block-text");
    block.append(label, text);
    details.appendChild(block);
  }

  const footer = document.createElement("div");
  footer.className = "math-details-footer";

  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "button-secondary add-button";
  edit.append(createIcon("edit", 16), "Editar");
  edit.addEventListener("click", () => {
    editingItemId = item.id;
    actions.render({ focusId: `item-${item.id}` });
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button-secondary add-button";
  remove.append(createIcon("trash", 16), "Borrar");
  remove.addEventListener("click", () => {
    const name = item[list.fields[0].key];
    if (!confirm(`¿Borrar el ${list.one} "${name}"?`)) {
      return;
    }
    store[list.key] = store[list.key].filter((other) => other.id !== item.id);
    closeItemList();
    actions.save();
    actions.render();
  });

  footer.append(edit, remove);
  details.appendChild(footer);
  return details;
}

// A picture from a link, or a note when it can't be loaded (wrong link, no internet)
function createImageBlock(url, name) {
  const block = document.createElement("div");
  block.className = "math-block";

  const image = document.createElement("img");
  image.className = "math-image";
  image.src = url;
  image.alt = name;
  image.loading = "lazy"; // only downloaded when it is about to be seen
  image.addEventListener("error", () => {
    const note = document.createElement("p");
    note.className = "math-empty";
    note.textContent = "No se pudo cargar la imagen";
    image.replaceWith(note);
  });

  block.appendChild(image);
  return block;
}

// ---------- Form to add or edit an item ----------

// A long text box grows with what is written
function fitToText(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

// One control for a field, filled with value
function createFieldInput(field, value) {
  let input;
  if (field.type === "long") {
    input = document.createElement("textarea");
    input.rows = 3;
    input.className = "name-input math-textarea";
    input.addEventListener("input", () => fitToText(input));
  } else {
    input = document.createElement("input");
    input.type = "text";
    input.className = "name-input";
  }
  input.placeholder = field.placeholder || "";
  input.value = value || "";

  // A link that can't be used turns the input red (it is saved, but not shown)
  if (field.type === "url" || field.type === "image") {
    const check = () => {
      input.classList.toggle("is-invalid", input.value.trim() !== "" && getSafeUrl(input.value) === null);
    };
    check();
    input.addEventListener("input", check);
  }
  return input;
}

// item: the one being edited, or null to add a new one.
// Unlike the editor, it saves only with "Guardar" (several long texts are easier
// to write calmly and cancel). Leaving the screen without saving drops the changes.
function createItemForm(list, item, category, store, actions) {
  const form = document.createElement("form");
  form.className = "math-form is-entering";

  const inputs = {};
  for (const field of list.fields) {
    const input = createFieldInput(field, item ? item[field.key] : "");
    inputs[field.key] = input;

    const label = document.createElement("label");
    label.className = "field";
    const caption = document.createElement("span");
    caption.className = "field-label";
    caption.textContent = field.label;
    label.append(caption, input);
    form.appendChild(label);

    // Long texts can carry formulas: "Σ Fórmula" goes right below the box.
    // Outside the <label>, so tapping the formula doesn't jump to the textarea.
    if (field.type === "long") {
      form.appendChild(createFormulaTools(input));
    }
  }

  // The first field (the name) gets the cursor when the form opens (app.js does it)
  const titleKey = list.fields[0].key;
  inputs[titleKey].dataset.focusId = item ? `item-${item.id}` : `${category.id}-${list.key}-new`;

  // Grow the long boxes to fit their text once they are on the page
  requestAnimationFrame(() => {
    for (const input of Object.values(inputs)) {
      if (input.tagName === "TEXTAREA") {
        fitToText(input);
      }
    }
  });

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "button-secondary";
  cancel.textContent = "Cancelar";
  cancel.addEventListener("click", () => {
    editingItemId = null;
    actions.render();
  });

  const save = document.createElement("button");
  save.type = "submit";
  save.className = "button-secondary math-save";
  save.textContent = "Guardar";

  const footer = document.createElement("div");
  footer.className = "math-form-footer";
  footer.append(cancel, save);
  form.appendChild(footer);

  form.addEventListener("submit", (event) => {
    event.preventDefault(); // a form would reload the page otherwise
    if (inputs[titleKey].value.trim() === "") {
      inputs[titleKey].focus();
      return;
    }

    const target = item || {
      id: createId("m"),
      category: category.id,
      createdAt: getTodayString(),
    };
    for (const field of list.fields) {
      target[field.key] = field.type === "long" ? inputs[field.key].value : inputs[field.key].value.trim();
    }
    target.updatedAt = getTodayString();
    if (!item) {
      store[list.key].push(target);
    }

    editingItemId = null;
    openItemId = target.id; // show what was just saved
    actions.save();
    actions.render({ expandedId: target.id });
  });
  return form;
}
