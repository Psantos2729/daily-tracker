// mathView.js — the "Zona Matemática": theorems, concepts and problems by category

import { createIcon, SECTION_COLORS } from "./icons.js";
import { createItemListPanel, closeItemList } from "./itemList.js";

// The 4 categories. Fixed here: to change one, change this list.
// color: a SECTION_COLORS key, picked so most don't repeat a section's color
export const MATH_CATEGORIES = [
  { id: "arithmetic", name: "Aritmética", color: "sand" },
  { id: "algebra", name: "Álgebra", color: "sky" },
  { id: "geometry", name: "Geometría", color: "green" },
  { id: "calculus", name: "Cálculo", color: "purple" },
];

// The three lists of each category, in the order of the tabs.
// fields: what each item has (types explained in itemList.js)
const MATH_LISTS = [
  {
    key: "theorems", label: "Teoremas", one: "teorema", many: "teoremas",
    fields: [
      { key: "name", label: "Nombre", type: "text", placeholder: "Ej. Teorema de Pitágoras" },
      { key: "statement", label: "Concepto", type: "long", placeholder: "Qué dice el teorema" },
      { key: "applicability", label: "Aplicabilidad", type: "long", placeholder: "Cuándo y para qué se usa" },
      { key: "example", label: "Ejemplo", type: "long", placeholder: "Un caso resuelto" },
      { key: "imageUrl", label: "Imagen", type: "image", placeholder: "Opcional: enlace a una imagen" },
    ],
  },
  {
    key: "concepts", label: "Conceptos", one: "concepto", many: "conceptos",
    fields: [
      { key: "name", label: "Nombre", type: "text", placeholder: "Ej. Diferencia de cuadrados" },
      { key: "explanation", label: "Explicación", type: "long", placeholder: "Qué es y cuándo sirve" },
      { key: "example", label: "Ejemplo", type: "long", placeholder: "Ej. 99² − 1 = (99 − 1)(99 + 1) = 9800" },
      { key: "link", label: "Enlace", type: "url", placeholder: "Opcional: un video o artículo" },
    ],
  },
  {
    key: "problems", label: "Problemas", one: "problema", many: "problemas",
    fields: [
      { key: "title", label: "Título", type: "text", placeholder: "Ej. OMCC 2024, problema 3" },
      { key: "description", label: "Enunciado", type: "long", placeholder: "El problema tal como venía" },
      { key: "attempt", label: "Lo que intenté", type: "long", placeholder: "Mi solución o hasta dónde llegué" },
      { key: "solution", label: "Solución real", type: "long", placeholder: "La solución correcta" },
      { key: "mistakes", label: "Errores que cometí", type: "long", placeholder: "¿Qué errores cometí?" },
      { key: "betterApproach", label: "Cómo lo hubiera resuelto", type: "long", placeholder: "¿Cómo lo hubiera resuelto?" },
    ],
  },
];

// What is open. Only lives while the app is open (like viewedMonday in habitsView.js).
let viewedCategory = null; // a category id, or null = the start screen
let viewedList = "theorems"; // a MATH_LISTS key

// Opening the zone from the menu always starts on the 4 categories
export function openMathHome() {
  viewedCategory = null;
  closeItemList();
}

// ---------- Small helpers ----------

// Older data may not have it yet (the migration adds it, but just in case)
function getMath(data) {
  if (!data.math) {
    data.math = { theorems: [], concepts: [], problems: [] };
  }
  return data.math;
}

// How many items of one list belong to a category
function countInCategory(math, listKey, categoryId) {
  return math[listKey].filter((item) => item.category === categoryId).length;
}

// "1 teorema", "0 conceptos"
function formatCount(count, list) {
  return `${count} ${count === 1 ? list.one : list.many}`;
}

function getCategoryColor(category) {
  return SECTION_COLORS[category.color].hex;
}

// ---------- Screens ----------

export function renderMathView(container, data, actions) {
  container.innerHTML = "";
  const category = MATH_CATEGORIES.find((c) => c.id === viewedCategory);
  if (category) {
    renderCategory(container, category, data, actions);
  } else {
    renderHome(container, data, actions);
  }
}

// Start screen: one card per category with its counts
function renderHome(container, data, actions) {
  const math = getMath(data);

  const head = document.createElement("header");
  head.className = "page-head";
  const title = document.createElement("h1");
  title.className = "page-title page-title-icon";
  const icon = createIcon("calculator", 24);
  icon.classList.add("math-icon");
  title.append(icon, "Zona Matemática");
  const sub = document.createElement("p");
  sub.className = "page-sub";
  sub.textContent = "Teoremas, conceptos y problemas que vas aprendiendo.";
  head.append(title, sub);
  container.appendChild(head);

  const grid = document.createElement("div");
  grid.className = "math-grid";

  for (const category of MATH_CATEGORIES) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "panel panel-section math-card";
    card.style.setProperty("--section", getCategoryColor(category));

    const name = document.createElement("span");
    name.className = "math-card-name";
    name.textContent = category.name;
    const arrow = createIcon("chevron", 18);
    arrow.classList.add("math-card-arrow");
    name.appendChild(arrow);

    const counts = document.createElement("span");
    counts.className = "math-card-counts";
    counts.textContent = MATH_LISTS
      .map((list) => formatCount(countInCategory(math, list.key, category.id), list))
      .join(" · ");

    card.append(name, counts);
    card.addEventListener("click", () => {
      viewedCategory = category.id;
      actions.render();
      window.scrollTo(0, 0);
    });
    grid.appendChild(card);
  }
  container.appendChild(grid);
}

// One category: breadcrumb, the 3 tabs and the open list
function renderCategory(container, category, data, actions) {
  const math = getMath(data);
  container.style.setProperty("--section", getCategoryColor(category));

  // ----- Breadcrumb: Zona Matemática › Álgebra -----
  const head = document.createElement("header");
  head.className = "page-head";

  const crumbs = document.createElement("nav");
  crumbs.className = "math-crumbs";
  crumbs.setAttribute("aria-label", "Ruta");
  const homeButton = document.createElement("button");
  homeButton.type = "button";
  homeButton.className = "math-crumb-link";
  homeButton.textContent = "Zona Matemática";
  homeButton.addEventListener("click", () => {
    openMathHome();
    actions.render();
  });
  const separator = createIcon("chevron", 14);
  separator.classList.add("math-crumb-separator");
  crumbs.append(homeButton, separator);

  const title = document.createElement("h1");
  title.className = "page-title";
  title.textContent = category.name;
  head.append(crumbs, title);
  container.appendChild(head);

  // ----- Tabs: Teoremas · Conceptos · Problemas -----
  const tabs = document.createElement("div");
  tabs.className = "segmented math-tabs";
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Lista");
  for (const list of MATH_LISTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "segment-button";
    button.textContent = list.label;
    button.setAttribute("aria-pressed", String(list.key === viewedList));
    button.addEventListener("click", () => {
      viewedList = list.key;
      actions.render();
    });
    tabs.appendChild(button);
  }
  container.appendChild(tabs);

  // ----- The open list -----
  const list = MATH_LISTS.find((l) => l.key === viewedList);
  container.appendChild(createItemListPanel(list, category, math, actions));
}
