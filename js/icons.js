// icons.js — the icon set (drawn as SVG, no library) and the section colors

// Section icons: key -> { label, svg inner markup on a 24x24 grid }
export const SECTION_ICONS = {
  ball: {
    label: "Balón",
    svg: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3.5 3 3.5 9.8 0 12.8M18.4 5.6c-3.5 3-3.5 9.8 0 12.8"/>',
  },
  cross: { label: "Cruz", svg: '<path d="M12 3v18M7 8.5h10"/>' },
  code: { label: "Código", svg: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>' },
  book: {
    label: "Libro",
    svg: '<path d="M3 5.5c2.5-1 6-1 9 1 3-2 6.5-2 9-1V19c-2.5-1-6-1-9 1-3-2-6.5-2-9-1z"/><path d="M12 6.5V20"/>',
  },
  checklist: {
    label: "Lista",
    svg: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5"/>',
  },
  stopwatch: {
    label: "Cronómetro",
    svg: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10M10 3h4M18 7l1.5-1.5"/>',
  },
  dumbbell: { label: "Pesa", svg: '<path d="M7 7v10M17 7v10M4 9.5v5M20 9.5v5M7 12h10"/>' },
  pen: { label: "Lápiz", svg: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>' },
  star: {
    label: "Estrella",
    svg: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  },
  heart: { label: "Corazón", svg: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>' },
  music: {
    label: "Música",
    svg: '<path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  },
  leaf: { label: "Hoja", svg: '<path d="M5 19C5 11 10 5 20 5c0 10-6 15-14 15"/><path d="M5 19l7-7"/>' },
  moon: { label: "Luna", svg: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>' },
  target: {
    label: "Diana",
    svg: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  },
};

// Small interface icons (buttons in the editor)
const UI_ICONS = {
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  notebook: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z"/><path d="M6 3v18M10 8h5M10 12h5"/>',
  external: '<path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5"/>', // "opens outside the app"
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', // export (save a file)
  upload: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>', // import (open a file)
};

// Section colors: key -> { label, hex }. Tuned to read well on the dark background.
export const SECTION_COLORS = {
  orange: { label: "Naranja", hex: "#f2934e" },
  gold: { label: "Dorado", hex: "#e7c160" },
  teal: { label: "Turquesa", hex: "#3fc8b4" },
  blue: { label: "Azul", hex: "#4a9eff" },
  rose: { label: "Rosa", hex: "#f27a93" },
  green: { label: "Verde", hex: "#7ed36d" },
  red: { label: "Rojo", hex: "#f0625a" },
  sky: { label: "Celeste", hex: "#6cc9f5" },
  sand: { label: "Arena", hex: "#cdab80" },
};

export function getSectionColor(section) {
  const color = SECTION_COLORS[section.color] || SECTION_COLORS.blue;
  return color.hex;
}

// Builds an <svg> element. key: a SECTION_ICONS key or a UI_ICONS key.
export function createIcon(key, size = 18) {
  const markup = SECTION_ICONS[key] ? SECTION_ICONS[key].svg : UI_ICONS[key] || SECTION_ICONS.star.svg;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  svg.innerHTML = markup; // our own constant strings, never user text
  return svg;
}
