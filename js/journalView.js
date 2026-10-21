// journalView.js — the "Diario": one free-text entry per day, editable any day

import { getTodayString, toDateString, parseDate, addDays } from "./storage.js";
import { createIcon } from "./icons.js";

const LONG_DATE = { weekday: "long", day: "numeric", month: "long" };
const SHORT_DATE = { weekday: "short", day: "numeric", month: "short" };
const RECENT_ENTRIES = 30;  // how many entries "Entradas anteriores" lists
const PREVIEW_LETTERS = 90;

// The day shown in the journal. Only lives while the app is open.
let viewedDate = null;

// Lets other screens open the journal on a given day (e.g. "Hoy" opens today)
export function setJournalDate(dateString) {
  viewedDate = dateString;
}

// ---------- Small helpers ----------

export function countWords(text) {
  return text.trim().split(/\s+/).filter((word) => word !== "").length;
}

export function formatWords(count) {
  return count === 1 ? "1 palabra" : `${count} palabras`;
}

// "martes, 20 de octubre" (+ the year when it isn't this year)
function formatLongDate(dateString) {
  const date = parseDate(dateString);
  const options = { ...LONG_DATE };
  if (date.getFullYear() !== new Date().getFullYear()) {
    options.year = "numeric";
  }
  return date.toLocaleDateString("es-GT", options);
}

// "Guardado · 21:14", or with the date when it was saved another day
function formatSaved(entry) {
  const saved = new Date(entry.updatedAt);
  const time = saved.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (toDateString(saved) === getTodayString()) {
    return `Guardado · ${time}`;
  }
  return `Guardado · ${saved.toLocaleDateString("es-GT", { day: "numeric", month: "short" })}, ${time}`;
}

// The textarea grows with the text instead of scrolling inside itself
function fitToText(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

// The journal also tolerates data saved before step 4
function getJournal(data) {
  if (!data.journal) {
    data.journal = {};
  }
  return data.journal;
}

// ---------- The screen ----------

export function renderJournalView(container, data, actions) {
  container.innerHTML = "";
  const journal = getJournal(data);
  const today = getTodayString();

  // No date yet, or a future one (e.g. the app stayed open past midnight): show today
  if (viewedDate === null || viewedDate > today) {
    viewedDate = today;
  }
  const date = viewedDate;
  const isToday = date === today;

  // ----- Title -----
  const head = document.createElement("header");
  head.className = "page-head";

  const title = document.createElement("h1");
  title.className = "page-title page-title-icon";
  const icon = createIcon("notebook", 24);
  icon.classList.add("journal-icon");
  title.append(icon, "Diario");
  head.appendChild(title);
  container.appendChild(head);

  // ----- The entry of the viewed day -----
  const panel = document.createElement("section");
  panel.className = "panel journal-panel";

  // Day switcher: ← date → · Hoy
  const dayBar = document.createElement("div");
  dayBar.className = "journal-daybar";

  const previous = createArrowButton("left", "Día anterior", false, () => openDay(addDays(date, -1), actions));
  const next = createArrowButton("chevron", "Día siguiente", isToday, () => openDay(addDays(date, 1), actions));

  const dateText = document.createElement("h2");
  dateText.className = "journal-date";
  dateText.textContent = formatLongDate(date);

  const todayButton = document.createElement("button");
  todayButton.type = "button";
  todayButton.className = "button-secondary journal-today";
  todayButton.textContent = "Hoy";
  todayButton.disabled = isToday;
  todayButton.addEventListener("click", () => openDay(today, actions));

  dayBar.append(previous, dateText, next, todayButton);

  // Writing area
  const entry = journal[date];
  const textarea = document.createElement("textarea");
  textarea.className = "journal-text";
  textarea.rows = 12;
  textarea.placeholder = isToday ? "¿Qué pensaste hoy?" : "¿Qué pensaste ese día?";
  textarea.setAttribute("aria-label", `Diario del ${formatLongDate(date)}`);
  textarea.value = entry ? entry.text : "";

  // "Guardado · 21:14" and the word count
  const footer = document.createElement("p");
  footer.className = "journal-footer";
  const savedText = document.createElement("span");
  const wordsText = document.createElement("span");
  wordsText.className = "journal-words";
  footer.append(savedText, wordsText);

  const updateFooter = () => {
    const current = journal[date];
    savedText.textContent = current ? formatSaved(current) : "Sin escribir";
    wordsText.textContent = formatWords(countWords(textarea.value));
  };
  updateFooter();

  // Save on every keystroke without redrawing (that would lose the cursor).
  // An empty entry is removed instead of saved.
  textarea.addEventListener("input", () => {
    if (textarea.value.trim() === "") {
      delete journal[date];
    } else {
      journal[date] = { text: textarea.value, updatedAt: new Date().toISOString() };
    }
    actions.save();
    updateFooter();
    fitToText(textarea);
  });

  panel.append(dayBar, textarea, footer);
  container.appendChild(panel);
  fitToText(textarea); // after it is on the page, so its height can be measured

  // ----- Previous entries -----
  container.appendChild(createEntryList(journal, date, actions));
}

function createArrowButton(iconKey, label, disabled, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.disabled = disabled;
  button.appendChild(createIcon(iconKey, 18));
  button.addEventListener("click", onClick);
  return button;
}

function openDay(dateString, actions) {
  viewedDate = dateString;
  actions.render();
}

// "Entradas anteriores": the latest entries, newest first; tapping one opens that day
function createEntryList(journal, viewed, actions) {
  const section = document.createElement("section");
  section.className = "journal-entries";

  const title = document.createElement("h2");
  title.className = "journal-entries-title";
  title.textContent = "Entradas anteriores";
  section.appendChild(title);

  // "YYYY-MM-DD" keys sort like dates
  const dates = Object.keys(journal).sort().reverse().slice(0, RECENT_ENTRIES);
  if (dates.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "Todavía no hay entradas.";
    section.appendChild(empty);
    return section;
  }

  const list = document.createElement("ul");
  list.className = "journal-list";
  for (const date of dates) {
    const item = document.createElement("li");

    const button = document.createElement("button");
    button.type = "button";
    button.className = "journal-entry";
    if (date === viewed) {
      button.setAttribute("aria-current", "date");
    }
    button.addEventListener("click", () => {
      openDay(date, actions);
      window.scrollTo(0, 0);
    });

    const dateText = document.createElement("span");
    dateText.className = "journal-entry-date";
    dateText.textContent = parseDate(date).toLocaleDateString("es-GT", SHORT_DATE);

    // First ~90 letters on one line
    const flat = journal[date].text.replace(/\s+/g, " ").trim();
    const preview = document.createElement("span");
    preview.className = "journal-entry-preview";
    preview.textContent = flat.length > PREVIEW_LETTERS ? `${flat.slice(0, PREVIEW_LETTERS).trim()}…` : flat;

    button.append(dateText, preview);
    item.appendChild(button);
    list.appendChild(item);
  }
  section.appendChild(list);
  return section;
}
