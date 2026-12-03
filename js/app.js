// app.js — starts the app, draws the navigation and switches screens

import { loadData, saveData, replaceAllData, getTodayString } from "./storage.js";
import { renderJournalView, setJournalDate } from "./journalView.js";
import { renderHistoryView } from "./historyView.js";
import { renderHabitsView } from "./habitsView.js";
import { renderOverviewView } from "./overviewView.js";
import { renderTodayView } from "./todayView.js";
import { renderSectionView } from "./sectionView.js";
import { renderEditView, setOpenSection } from "./editView.js";
import { renderKimsGameView } from "./kimsGameView.js";
import { renderStroopView } from "./stroopView.js";
import { renderNbackView } from "./nbackView.js";
import { renderMathView, openMathHome } from "./mathView.js";
import { createSectionIcon } from "./components.js";
import { countDayItems, countDayDone, fillLinkedBasics } from "./dayScore.js";
import { startNewDayIfNeeded } from "./dayReset.js";
import { mountTimer } from "./pomodoroTimer.js";

// Everything the app needs to remember while it is open
const state = {
  data: loadData(),
  currentTab: "today", // "today", "habits", "overview", "journal", "history", "math", "settings", "kims", "stroop", "nback", or a section id
};

// Functions the views use to save changes and redraw the screen.
// flash: what just happened (e.g. { checkedId }) so the next draw can animate it.
const actions = {
  save: () => {
    fillLinkedBasics(state.data); // an extra done today fills its basic
    saveData(state.data);
  },
  render: (flash) => render(flash),
  refreshNav: () => renderNav(), // redraw only the navigation (keeps the cursor in inputs)
  openTab: (tabId) => openTab(tabId),
  openEditor: (sectionId) => {
    setOpenSection(sectionId);
    openTab("settings");
  },
  // Replaces everything with imported data (a backup file from another device)
  importData: (data) => {
    replaceAllData(data);
    state.data = data;
    // The file may be from an earlier day: archive that day like on any new day
    if (startNewDayIfNeeded(state.data)) {
      saveData(state.data);
    }
    openTab("today");
  },
  flash: {},
};

const sidebarNav = document.getElementById("sidebar-nav");
const mobileNav = document.getElementById("mobile-nav");
const topbarDate = document.getElementById("topbar-date");
const topbarCount = document.getElementById("topbar-count");
const timerContainer = document.getElementById("timer-container");
const content = document.getElementById("content");

function openTab(tabId) {
  // The math zone always opens on its start screen (the 4 categories)
  if (tabId === "math") {
    openMathHome();
  }
  state.currentTab = tabId;
  updateAddress();
  render();
  window.scrollTo(0, 0);
}

// ---------- Direct addresses (e.g. a desktop shortcut to the journal) ----------

// Tabs that have their own address: http://localhost:8000/#diario opens the journal,
// #habitos the weekly grid, #resumen the summary, #historial the history table,
// #matematica the math zone, #kim Kim's Game, #stroop the Stroop Test, #nback the N-Back Test
const TAB_ADDRESSES = {
  habits: "habitos", overview: "resumen", journal: "diario", math: "matematica", history: "historial",
  kims: "kim", stroop: "stroop", nback: "nback",
};

// The tab named in the address, or null
function getTabFromAddress() {
  const hash = location.hash.slice(1);
  return Object.keys(TAB_ADDRESSES).find((tabId) => TAB_ADDRESSES[tabId] === hash) || null;
}

// Keeps the address in sync, so reloading stays on the same screen.
// replaceState changes the address without adding a "back" step.
function updateAddress() {
  const name = TAB_ADDRESSES[state.currentTab];
  history.replaceState(null, "", name ? `#${name}` : location.pathname);
}

// Opening the journal from its address always starts on today
function openTabFromAddress() {
  const tabId = getTabFromAddress();
  if (tabId === "journal") {
    setJournalDate(getTodayString());
  }
  if (tabId) {
    state.currentTab = tabId;
  }
}

// ---------- Navigation (sidebar on laptop, tabs on phone) ----------

// section is optional: when given, its colored icon goes before the label
function createNavButton(tabId, label, section) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "nav-item";
  if (section) {
    button.appendChild(createSectionIcon(section, 16));
  }
  // A text node (not innerHTML) so names typed by the user are shown as plain text
  button.append(label);
  if (tabId === state.currentTab) {
    button.classList.add("is-active");
    button.setAttribute("aria-current", "page");
  }
  button.addEventListener("click", () => openTab(tabId));
  return button;
}

function renderNav() {
  // Sidebar
  sidebarNav.innerHTML = "";
  sidebarNav.appendChild(createNavButton("today", "Hoy"));
  sidebarNav.appendChild(createNavButton("habits", "Hábitos"));
  sidebarNav.appendChild(createNavButton("overview", "Resumen"));
  sidebarNav.appendChild(createNavButton("journal", "Diario"));
  sidebarNav.appendChild(createNavButton("math", "Zona Matemática"));
  sidebarNav.appendChild(createNavButton("history", "Historial"));

  const groupLabel = document.createElement("p");
  groupLabel.className = "nav-group";
  groupLabel.textContent = "Secciones";
  sidebarNav.appendChild(groupLabel);

  for (const section of state.data.sections) {
    sidebarNav.appendChild(createNavButton(section.id, section.name, section));
  }

  const settings = createNavButton("settings", "Editar");
  settings.classList.add("nav-bottom");
  sidebarNav.appendChild(settings);

  // Phone tabs
  mobileNav.innerHTML = "";
  mobileNav.appendChild(createNavButton("today", "Hoy"));
  mobileNav.appendChild(createNavButton("habits", "Hábitos"));
  mobileNav.appendChild(createNavButton("overview", "Resumen"));
  mobileNav.appendChild(createNavButton("journal", "Diario"));
  mobileNav.appendChild(createNavButton("math", "Zona Matemática"));
  mobileNav.appendChild(createNavButton("history", "Historial"));
  for (const section of state.data.sections) {
    mobileNav.appendChild(createNavButton(section.id, section.name));
  }
  mobileNav.appendChild(createNavButton("settings", "Editar"));

  // Keep the active phone tab visible when it is far to the right
  const active = mobileNav.querySelector(".is-active");
  if (active) {
    active.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

// ---------- Topbar (date, day count) ----------

function renderTopbar() {
  topbarDate.textContent = new Date().toLocaleDateString("es-GT", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const total = countDayItems(state.data.sections);
  const done = countDayDone(state.data.sections, state.data.today);
  topbarCount.textContent = `${done} de ${total} hoy`;
}

// ---------- Content area ----------

function renderContent() {
  content.style.removeProperty("--section"); // a section view sets it again

  if (state.currentTab === "today") {
    renderTodayView(content, state.data, actions, openTab);
    return;
  }
  if (state.currentTab === "settings") {
    renderEditView(content, state.data, actions);
    return;
  }
  if (state.currentTab === "journal") {
    renderJournalView(content, state.data, actions);
    return;
  }
  if (state.currentTab === "habits") {
    renderHabitsView(content, state.data, actions);
    return;
  }
  if (state.currentTab === "overview") {
    renderOverviewView(content, state.data, actions, openTab);
    return;
  }
  if (state.currentTab === "math") {
    renderMathView(content, state.data, actions);
    return;
  }
  if (state.currentTab === "history") {
    renderHistoryView(content, state.data);
    return;
  }
  if (state.currentTab === "kims") {
    renderKimsGameView(content, state.data, actions, openTab);
    return;
  }
  if (state.currentTab === "stroop") {
    renderStroopView(content, state.data, actions, openTab);
    return;
  }
  if (state.currentTab === "nback") {
    renderNbackView(content, state.data, actions, openTab);
    return;
  }

  const section = state.data.sections.find((s) => s.id === state.currentTab);
  if (section) {
    renderSectionView(content, section, state.data, actions);
  } else {
    // The section no longer exists: go back to "Hoy"
    state.currentTab = "today";
    renderTodayView(content, state.data, actions, openTab);
  }
}

// ---------- Daily reset ----------

// Checks the date; if it changed, archives yesterday and redraws a clean day
function checkForNewDay() {
  if (startNewDayIfNeeded(state.data)) {
    saveData(state.data);
    render();
  }
}

// ---------- Start ----------

function render(flash = {}) {
  actions.flash = flash;
  renderNav();
  renderTopbar();
  renderContent();

  // A just-created item: put the cursor in its name so you can type right away
  if (flash.focusId) {
    const input = content.querySelector(`[data-focus-id="${flash.focusId}"]`);
    if (input) {
      input.focus();
      input.select();
    }
  }
  actions.flash = {}; // animations only play once
}

// When the app opens on a new day, archive the old one first
if (startNewDayIfNeeded(state.data)) {
  saveData(state.data);
}
openTabFromAddress();
render();
mountTimer(timerContainer); // Pomodoro in the top bar: drawn once, it updates itself

// The address changed while the app is open (e.g. a shortcut opened again)
window.addEventListener("hashchange", () => {
  openTabFromAddress();
  render();
});

// Offline support: the service worker (sw.js) keeps a copy of the app's files.
// Browsers only allow it on https or on localhost.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((error) => {
    console.error("Could not start offline mode", error);
  });
}

// If the app stays open past midnight: check every minute...
setInterval(checkForNewDay, 60 * 1000);
// ...and when you come back to the tab or app (phones pause timers in the background)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    checkForNewDay();
  }
});
