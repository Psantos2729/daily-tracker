// todayView.js — the "Hoy" panel: the whole day at a glance

import {
  countDone, getPercent, createProgressStrip, createActivityControl, createSectionIcon, formatValues,
  hasWorkout, getWorkout, getChosenRoutine, isWorkoutDone, isActivityFull,
  countSectionItems, countSectionDone, getSectionEarned, getSectionPossible, getDailyGoal,
} from "./components.js";
import {
  findBasics, getScoredSections, countDayItems, countDayDone, getDayEarned, getDayPossible, getDayBonus,
} from "./dayScore.js";
import { getSectionColor, createIcon } from "./icons.js";
import { getUrgentTasks, getTasksForToday, createTaskRow } from "./tasksView.js";
import { setJournalDate, countWords, formatWords } from "./journalView.js";
import { getTodayString, parseDate } from "./storage.js";
import { getImproveNames } from "./habitsView.js";
import { isGameActivity, createActivityGameRow } from "./games.js";

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

// "1 tarea" / "3 tareas" due today or late, from every tasks section
function countUrgentTasks(sections) {
  return sections
    .filter((s) => s.type === "tasks")
    .reduce((sum, s) => sum + getUrgentTasks(s).length, 0);
}

// One line that says what still needs attention today.
// done/total: activities touched; earned/possible: points
function getFinding(sections, today, done, total, earned, possible) {
  const urgent = countUrgentTasks(sections);
  const urgentText = urgent === 1 ? "1 tarea para hoy" : `${urgent} tareas para hoy`;

  if (total === 0) {
    return "Todavía no hay actividades. Agrégalas en Editar.";
  }
  if (earned === possible) {
    if (urgent > 0) {
      return `Actividades completas. Queda ${urgentText}.`;
    }
    return "Día completo. Todo lo de hoy está hecho.";
  }
  if (done === total) {
    // Everything has points, but not all of them
    const left = possible - earned;
    let text = `Todo marcado. Te ${left === 1 ? "falta 1 punto" : `faltan ${left} puntos`} para el máximo.`;
    if (urgent > 0) {
      text += ` Tienes ${urgentText}.`;
    }
    return text;
  }

  const missing = total - done;
  let text = missing === 1 ? "Te falta 1 actividad." : `Te faltan ${missing} actividades.`;

  // Sections that have activities but nothing checked yet
  const notStarted = sections
    .filter((s) => countSectionItems(s) > 0 && countSectionDone(s, today) === 0)
    .map((s) => s.name);

  if (notStarted.length > 0 && done > 0) {
    const shown = notStarted.slice(0, 3).join(", ");
    const extra = notStarted.length > 3 ? ` y ${notStarted.length - 3} más` : "";
    text += ` Sin empezar: ${shown}${extra}.`;
  }
  if (urgent > 0) {
    text += ` Tienes ${urgentText}.`;
  }
  return text;
}

// With basics, what matters is winning the day, not doing everything
function getBasicsFinding(sections, earned, goal) {
  const left = goal - earned;
  let text = "Día ganado.";
  if (left > 0) {
    text = `Te ${left === 1 ? "falta 1 punto" : `faltan ${left} puntos`} para ganar el día (meta ${goal}).`;
  }
  const urgent = countUrgentTasks(sections);
  if (urgent > 0) {
    text += ` Tienes ${urgent === 1 ? "1 tarea" : `${urgent} tareas`} para hoy.`;
  }
  return text;
}

// "Escribir en el diario" or "Diario de hoy · 120 palabras": a shortcut to the journal
function createJournalLine(journal, openTab) {
  const entry = (journal || {})[getTodayString()];

  const button = document.createElement("button");
  button.type = "button";
  button.className = "day-journal";
  const text = entry ? `Diario de hoy · ${formatWords(countWords(entry.text))}` : "Escribir en el diario";
  button.append(createIcon("notebook", 16), text);
  button.addEventListener("click", () => {
    setJournalDate(getTodayString());
    openTab("journal");
  });
  return button;
}

// "Plan 60 días · Día 3 de 60 · Semana 1: Setup de app, hábitos base".
// Returns null when there is no plan or today is outside it.
function createPlanLine(plan) {
  if (!plan) {
    return null;
  }
  const dayMs = 24 * 60 * 60 * 1000;
  const start = parseDate(plan.startDate);
  // Math.round: a day with a daylight-saving change is not exactly 24 h
  const totalDays = Math.round((parseDate(plan.endDate) - start) / dayMs) + 1;
  const day = Math.round((parseDate(getTodayString()) - start) / dayMs) + 1;
  if (day < 1 || day > totalDays) {
    return null;
  }
  const week = Math.ceil(day / 7);
  const milestone = (plan.milestones || []).find((m) => m.week === week);

  const line = document.createElement("p");
  line.className = "day-improve";
  line.textContent = `Plan ${totalDays} días · Día ${day} de ${totalDays} · Semana ${week}`;
  if (milestone) {
    line.textContent += `: ${milestone.focus}`;
  }
  return line;
}

// "Meta: 14 · Cumplida" or "Te faltan 3 para la meta"
function createGoalLine(earned, goal) {
  const line = document.createElement("p");
  line.className = "day-goal";
  if (earned >= goal) {
    line.classList.add("is-met");
    line.textContent = `Meta: ${goal} · Cumplida`;
  } else {
    line.textContent = `Te faltan ${goal - earned} para la meta (${goal})`;
  }
  return line;
}

// openSection: opens a tab by id
export function renderTodayView(container, data, actions, openSection) {
  container.innerHTML = "";
  const sections = data.sections;
  const today = data.today;

  const total = countDayItems(sections); // activities + "Entrenamiento"
  const done = countDayDone(sections, today);
  const earned = getDayEarned(sections, today);
  const possible = getDayPossible(sections);
  const percent = getPercent(earned, possible);
  const isComplete = possible > 0 && earned >= possible; // extras can pass the maximum
  const basics = findBasics(sections);
  const bonus = getDayBonus(sections, today);
  // With every activity worth 1 point, points and activities are the same number
  const usesPoints = possible !== total;

  // Did this click just finish the day? Then play the small celebration.
  const justCompleted = actions.flash.checkedId && isComplete;

  // ----- Title -----
  const head = document.createElement("header");
  head.className = "page-head";

  const title = document.createElement("h1");
  title.className = "page-title";
  title.textContent = getGreeting(); // no name: the public app is for anyone

  const date = document.createElement("p");
  date.className = "page-sub";
  date.textContent = new Date().toLocaleDateString("es-GT", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  head.append(title, date);

  // ----- Day progress: the biggest thing on the screen -----
  const dayPanel = document.createElement("section");
  dayPanel.className = "panel day-panel";
  if (isComplete) {
    dayPanel.classList.add("is-complete");
  }
  if (justCompleted) {
    dayPanel.classList.add("is-celebrating");
  }

  const figure = document.createElement("div");
  figure.className = "day-figure";

  const percentText = document.createElement("span");
  percentText.className = "day-percent";
  percentText.textContent = `${percent}%`;

  const countText = document.createElement("span");
  countText.className = "day-count";
  countText.textContent = usesPoints
    ? `${earned} de ${possible} puntos`
    : `${done} de ${total} actividades`;
  if (bonus > 0) {
    countText.textContent += ` · ${bonus} de extras`;
  }

  figure.append(percentText, countText);

  const stripLabel = usesPoints ? `${earned} de ${possible} puntos` : `${done} de ${total} actividades hechas`;
  const strip = createProgressStrip(getScoredSections(sections), today, actions.flash, stripLabel);

  const finding = document.createElement("p");
  finding.className = "day-finding";
  const settings = data.settings || {};
  const goal = getDailyGoal(settings, possible);
  finding.textContent = basics && total > 0
    ? getBasicsFinding(sections, earned, goal)
    : getFinding(sections, today, done, total, earned, possible);

  dayPanel.append(figure, strip, finding);

  // The goal line appears once points are in use or a goal was set (step 6).
  // With basics the text above already says it.
  if (!basics && total > 0 && (usesPoints || Number.isInteger(settings.dailyGoal))) {
    dayPanel.appendChild(createGoalLine(earned, goal));
  }
  // "Esta semana mejorar: Correr, Lectura bíblica" (marked in Hábitos)
  const improve = getImproveNames(data);
  if (improve.length > 0) {
    const line = document.createElement("p");
    line.className = "day-improve";
    line.textContent = `Esta semana mejorar: ${improve.join(", ")}`;
    dayPanel.appendChild(line);
  }
  const planLine = createPlanLine(data.plan);
  if (planLine) {
    dayPanel.appendChild(planLine);
  }
  dayPanel.appendChild(createJournalLine(data.journal, openSection));

  // ----- One panel per section -----
  const columns = document.createElement("div");
  columns.className = "section-columns";

  for (const section of sections) {
    if (section !== basics) {
      columns.appendChild(createSectionPanel(section, data, actions, openSection));
    }
  }

  container.append(head, dayPanel);
  if (basics) {
    // The basics go first, on their own; everything else is optional
    const basicsPanel = createSectionPanel(basics, data, actions, openSection);
    basicsPanel.classList.add("basics-panel");
    container.append(basicsPanel, createExtrasHead());
  }
  container.appendChild(columns);
}

function createExtrasHead() {
  const head = document.createElement("header");
  head.className = "extras-head";
  const title = document.createElement("h2");
  title.className = "extras-title";
  title.textContent = "Extras";
  const note = document.createElement("p");
  note.className = "extras-note";
  note.textContent = "Opcionales. Con una cosa que hagas, la sección ya cuenta.";
  head.append(title, note);
  return head;
}

function createSectionPanel(section, data, actions, openSection) {
  const today = data.today;
  const panel = document.createElement("section");
  panel.className = "panel panel-section";
  panel.style.setProperty("--section", getSectionColor(section)); // tints the panel and its checks

  const total = countSectionItems(section);
  const done = countSectionDone(section, today);

  const panelHead = document.createElement("div");
  panelHead.className = "panel-head";

  const name = document.createElement("h2");
  name.className = "panel-title";
  name.textContent = section.name;

  const count = document.createElement("span");
  count.className = "panel-count";
  if (total > 0 && getSectionEarned(section, today) === getSectionPossible(section)) {
    count.classList.add("is-complete");
  }
  count.textContent = `${done}/${total}`;
  // With basics, an extra section counts as one thing
  if (findBasics(data.sections) && !section.isBasics) {
    count.textContent = done > 0 ? "Hecha" : "";
    count.classList.toggle("is-complete", done > 0);
  }

  const open = document.createElement("button");
  open.type = "button";
  open.className = "text-button";
  open.textContent = "Abrir";
  open.setAttribute("aria-label", `Abrir ${section.name}`);
  open.addEventListener("click", () => openSection(section.id));

  panelHead.append(createSectionIcon(section), name, count, open);
  panel.appendChild(panelHead);

  if (total > 0) {
    const miniStrip = createProgressStrip([section], today, actions.flash, `${done} de ${total} hechas`);
    miniStrip.classList.add("strip-mini");
    panel.appendChild(miniStrip);
  }

  if (total === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "Sin actividades.";
    panel.appendChild(empty);
    appendTodayTasks(panel, section, actions);
    return panel;
  }

  const list = document.createElement("ul");
  list.className = "rows";

  if (hasWorkout(section)) {
    list.appendChild(createWorkoutRow(section, today, openSection));
  }

  for (const activity of section.activities) {
    // "Kim's Game · Nivel 2 · 90%": opens the game instead of checking it
    if (isGameActivity(activity)) {
      list.appendChild(createActivityGameRow(activity, data, openSection));
      continue;
    }
    const row = document.createElement("li");
    row.className = "row";
    if (isActivityFull(activity, today)) {
      row.classList.add("is-done");
    }
    row.appendChild(createActivityControl(activity, today, actions));

    const summary = formatValues(activity, today);
    if (summary !== "") {
      const values = document.createElement("span");
      values.className = "row-values";
      values.textContent = summary;
      row.appendChild(values);
    }
    list.appendChild(row);
  }

  panel.appendChild(list);
  appendTodayTasks(panel, section, actions);
  return panel;
}

// "Entrenamiento · Push · 3/5 ejercicios". Exercises are logged in the section,
// so this row is a shortcut there instead of a checkbox.
function createWorkoutRow(section, today, openSection) {
  const routine = getChosenRoutine(section, today);
  const isDone = isWorkoutDone(section, today);

  const row = document.createElement("li");
  row.className = "row";
  if (isDone) {
    row.classList.add("is-done");
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "check workout-row";

  // Looks like the round checkbox, but only shows the state
  const status = document.createElement("span");
  status.className = "check-input workout-status";
  if (isDone) {
    status.classList.add("is-done");
  }

  const name = document.createElement("span");
  name.className = "check-name";
  name.textContent = "Entrenamiento";

  const detail = document.createElement("span");
  detail.className = "workout-detail";
  if (routine === null) {
    detail.textContent = "¿Qué entrenaste hoy?";
  } else {
    const done = countDone(routine.exercises, getWorkout(today, section));
    detail.textContent = `${routine.name} · ${done}/${routine.exercises.length} ejercicios`;
  }

  button.append(status, name, detail);
  button.addEventListener("click", () => openSection(section.id));
  row.appendChild(button);
  return row;
}

// Homework due today or late (and what was finished today), under the section's activities.
// Tasks don't count in the day's %: they come and go, activities repeat every day.
function appendTodayTasks(panel, section, actions) {
  if (section.type !== "tasks") {
    return;
  }
  const tasks = getTasksForToday(section);
  if (tasks.length === 0) {
    return;
  }

  const label = document.createElement("p");
  label.className = "task-group-label";
  label.textContent = "Para entregar";

  const list = document.createElement("ul");
  list.className = "rows";
  for (const task of tasks) {
    list.appendChild(createTaskRow(task, section, actions, false));
  }
  panel.append(label, list);
}
