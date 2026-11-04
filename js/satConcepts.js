// satConcepts.js — "Conceptos y trucos" of SAT Prep: like the math zone's concepts,
// split into the two parts of the SAT. Shown at the end of the section's window.

import { createItemListPanel } from "./itemList.js";

// The two parts of the SAT. Fixed here: to change one, change this list.
const SAT_CATEGORIES = [
  { id: "reading-writing", name: "Reading & Writing" },
  { id: "sat-math", name: "Math" },
];

// What each concept has (types explained in itemList.js)
const SAT_CONCEPTS = {
  key: "concepts", label: "Conceptos y trucos", one: "concepto", many: "conceptos",
  fields: [
    { key: "name", label: "Nombre", type: "text", placeholder: "Ej. Comma splice" },
    { key: "explanation", label: "Explicación", type: "long", placeholder: "Qué es y cuándo sirve" },
    { key: "example", label: "Ejemplo", type: "long", placeholder: "Una pregunta del test y cómo se resuelve" },
    { key: "link", label: "Enlace", type: "url", placeholder: "Opcional: un video o artículo" },
  ],
};

// The part shown. Only lives while the app is open (like viewedMonday in habitsView.js).
let viewedCategory = SAT_CATEGORIES[0].id;

// Older data may not have it yet (the migration adds it, but just in case)
function getSat(data) {
  if (!data.sat) {
    data.sat = { concepts: [] };
  }
  return data.sat;
}

// The list panel, with Reading & Writing | Math under its title
export function createSatConceptsPanel(data, actions) {
  const tabs = document.createElement("div");
  tabs.className = "segmented sat-tabs";
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Parte del SAT");
  for (const category of SAT_CATEGORIES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "segment-button";
    button.textContent = category.name;
    button.setAttribute("aria-pressed", String(category.id === viewedCategory));
    button.addEventListener("click", () => {
      viewedCategory = category.id;
      actions.render();
    });
    tabs.appendChild(button);
  }

  const category = SAT_CATEGORIES.find((c) => c.id === viewedCategory);
  const panel = createItemListPanel(SAT_CONCEPTS, category, getSat(data), actions);
  panel.classList.add("sat-concepts");
  panel.insertBefore(tabs, panel.firstChild.nextSibling); // right after the title
  return panel;
}
