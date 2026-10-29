// habitsView.js — "Hábitos": the week like Paolo's spreadsheet.
// Rows = activities grouped by section, columns = Monday..Sunday, cells = points.
// Past days can be corrected here (history), today writes to today.points.

import { getTodayString, parseDate, addDays, getMondayOf } from "./storage.js";
import {
  getPercent, getPoints, setPoints, getMaxPoints, getDayEarned, getDayPossible, getDailyGoal,
  hasWorkout, isWorkoutDone, createSectionIcon,
} from "./components.js";
import { getSectionColor, createIcon } from "./icons.js";
import { isGameActivity, getGameStats } from "./games.js";

const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// The Monday of the week on screen, and where the table was scrolled sideways
// (so tapping a cell on the phone doesn't jump back to Monday). Only while the app is open.
let viewedMonday = null;
let tableScrollLeft = 0;

// ---------- Reading a day ----------

// "today", "future", "past" (it has a record in history) or "missing" (the app wasn't opened)
function getDayKind(data, date) {
  const today = getTodayString();
  if (date > today) return "future";
  if (date === today) return "today";
  return (data.history || {})[date] ? "past" : "missing";
}

// Points of an item saved in history. Days saved before step 5 only have "done" (= 1 of 1).
function getItemPoints(item) {
  return item.points !== undefined ? item.points : (item.done ? 1 : 0);
}

// { points, max } of an activity on a day, or null when there is nothing to show
export function getCell(data, date, activity) {
  const kind = getDayKind(data, date);
  if (kind === "today") {
    return { points: getPoints(activity, data.today), max: getMaxPoints(activity) };
  }
  if (kind !== "past") {
    return null;
  }
  const item = data.history[date].items.find((i) => i.activityId === activity.id);
  return item ? { points: getItemPoints(item), max: item.maxPoints || 1 } : null;
}

// "Entrenamiento" of a section on a day: 1 if a routine was trained, 0 if not, null if unknown
function getWorkoutCell(data, date, section) {
  const kind = getDayKind(data, date);
  if (kind === "today") {
    return isWorkoutDone(section, data.today) ? 1 : 0;
  }
  if (kind !== "past") {
    return null;
  }
  const workouts = data.history[date].workouts || [];
  return workouts.some((w) => w.section === section.name && w.exercises.some((e) => e.done)) ? 1 : 0;
}

// Points of a saved day that are not in its items: one per "Entrenamiento"
function getExtraPoints(record) {
  const items = record.items || [];
  const itemsEarned = items.reduce((sum, item) => sum + getItemPoints(item), 0);
  const itemsPossible = items.reduce((sum, item) => sum + (item.maxPoints || 1), 0);
  const workouts = record.workouts || [];
  const workoutsDone = workouts.filter((w) => w.exercises.some((e) => e.done)).length;
  return {
    earned: record.earned !== undefined ? record.earned - itemsEarned : workoutsDone,
    possible: record.possible !== undefined ? record.possible - itemsPossible : workouts.length,
  };
}

// { earned, possible, goal } of a day, or null for future days and days without a record
export function getDayTotals(data, date) {
  const kind = getDayKind(data, date);
  if (kind === "today") {
    const possible = getDayPossible(data.sections);
    return { earned: getDayEarned(data.sections, data.today), possible: possible, goal: getDailyGoal(data.settings, possible) };
  }
  if (kind !== "past") {
    return null;
  }
  const record = data.history[date];
  const extra = getExtraPoints(record);
  const items = record.items || [];
  const earned = items.reduce((sum, item) => sum + getItemPoints(item), 0) + extra.earned;
  const possible = items.reduce((sum, item) => sum + (item.maxPoints || 1), 0) + extra.possible;
  return { earned: earned, possible: possible, goal: record.goal || getDailyGoal(data.settings, possible) };
}

// ---------- Changing a day ----------

// One tap: 0 -> 1 -> … -> max -> 0
function nextPoints(points, max) {
  return points >= max ? 0 : points + 1;
}

// A day the app wasn't opened: a record with the current activities at 0
function createEmptyRecord(data, date) {
  const items = [];
  for (const section of data.sections) {
    for (const activity of section.activities) {
      items.push({
        activityId: activity.id, name: activity.name, section: section.name,
        done: false, points: 0, maxPoints: getMaxPoints(activity), values: {},
      });
    }
  }
  const possible = items.reduce((sum, item) => sum + item.maxPoints, 0);
  const record = { percent: 0, earned: 0, possible: possible, goal: getDailyGoal(data.settings, possible), items: items, workouts: [], tasks: [] };
  data.history[date] = record;
  return record;
}

// Tapping a cell of a past day: corrects history[date] and recalculates its totals.
// A day is corrected on the scale it had (an activity worth 1 point then stays 0–1).
export function cyclePastPoints(data, date, activity, section) {
  const record = data.history[date] || createEmptyRecord(data, date);
  const extra = getExtraPoints(record); // keep the "Entrenamiento" points as they were

  let item = record.items.find((i) => i.activityId === activity.id);
  if (!item) {
    // The activity didn't exist that day yet: add it
    item = { activityId: activity.id, name: activity.name, section: section.name, done: false, points: 0, maxPoints: getMaxPoints(activity), values: {} };
    record.items.push(item);
  }
  const max = item.maxPoints || 1;
  item.points = nextPoints(getItemPoints(item), max);
  item.maxPoints = max;
  item.done = item.points > 0;

  record.earned = record.items.reduce((sum, i) => sum + getItemPoints(i), 0) + extra.earned;
  record.possible = record.items.reduce((sum, i) => sum + (i.maxPoints || 1), 0) + extra.possible;
  record.percent = getPercent(record.earned, record.possible);
  if (!record.goal) {
    record.goal = getDailyGoal(data.settings, record.possible);
  }
}

function cycleCell(data, date, activity, section, actions) {
  if (getDayKind(data, date) === "today") {
    setPoints(activity, data.today, nextPoints(getPoints(activity, data.today), getMaxPoints(activity)));
  } else {
    cyclePastPoints(data, date, activity, section);
  }
  actions.save();
  actions.render({ habitCell: `${activity.id}:${date}` });
}

// The notes of a week; created the first time something is written
function getWeek(data, monday) {
  return (data.weeks || {})[monday] || { improve: [], reflection: "" };
}

function saveWeek(data, monday, week) {
  if (!data.weeks) {
    data.weeks = {};
  }
  data.weeks[monday] = week;
}

// Names of the activities marked "Mejorar" this week (shown on "Hoy")
export function getImproveNames(data) {
  const week = getWeek(data, getMondayOf(getTodayString()));
  const names = [];
  for (const section of data.sections) {
    for (const activity of section.activities) {
      if (week.improve.includes(activity.id)) {
        names.push(activity.name);
      }
    }
  }
  return names;
}

// ---------- Texts ----------

// "Semana del 19 al 25 de oct" / "Semana del 27 de oct al 2 de nov"
function formatWeekTitle(monday) {
  const start = parseDate(monday);
  const end = parseDate(addDays(monday, 6));
  const month = (date) => date.toLocaleDateString("es-GT", { month: "short" }).replace(".", "");
  if (start.getMonth() === end.getMonth()) {
    return `Semana del ${start.getDate()} al ${end.getDate()} de ${month(end)}`;
  }
  return `Semana del ${start.getDate()} de ${month(start)} al ${end.getDate()} de ${month(end)}`;
}

// ---------- The screen ----------

export function renderHabitsView(container, data, actions) {
  // Remember how far the table was scrolled sideways before redrawing
  const oldFrame = container.querySelector(".habits-frame");
  if (oldFrame) {
    tableScrollLeft = oldFrame.scrollLeft;
  }
  container.innerHTML = "";

  const today = getTodayString();
  const thisMonday = getMondayOf(today);
  if (viewedMonday === null || viewedMonday > thisMonday) {
    viewedMonday = thisMonday;
  }
  const monday = viewedMonday;
  const days = DAY_NAMES.map((name, i) => addDays(monday, i));
  const week = getWeek(data, monday);

  // ----- Title + week switcher -----
  const head = document.createElement("header");
  head.className = "page-head page-head-row";

  const titleBlock = document.createElement("div");
  const title = document.createElement("h1");
  title.className = "page-title";
  title.textContent = "Hábitos";
  const sub = document.createElement("p");
  sub.className = "page-sub";
  sub.textContent = "Toca una casilla para cambiar sus puntos. También puedes corregir días pasados.";
  titleBlock.append(title, sub);

  const switcher = document.createElement("div");
  switcher.className = "week-switcher";
  const prev = createArrow("left", "Semana anterior", false, () => openWeek(addDays(monday, -7), actions));
  const weekTitle = document.createElement("h2");
  weekTitle.className = "week-title";
  weekTitle.textContent = formatWeekTitle(monday);
  const next = createArrow("chevron", "Semana siguiente", monday === thisMonday, () => openWeek(addDays(monday, 7), actions));
  const current = document.createElement("button");
  current.type = "button";
  current.className = "button-secondary";
  current.textContent = "Esta semana";
  current.disabled = monday === thisMonday;
  current.addEventListener("click", () => openWeek(thisMonday, actions));
  switcher.append(prev, weekTitle, next, current);

  head.append(titleBlock, switcher);
  container.appendChild(head);

  // ----- Table + summary side by side (stacked on the phone) -----
  const layout = document.createElement("div");
  layout.className = "habits-layout";

  const frame = document.createElement("div");
  frame.className = "sheet-frame habits-frame";
  frame.appendChild(createTable(data, days, week, monday, actions));
  layout.append(frame, createSummary(data, days, actions));
  container.appendChild(layout);
  frame.scrollLeft = tableScrollLeft;

  container.appendChild(createReflection(data, monday, week, actions));
}

function createArrow(iconKey, label, disabled, onClick) {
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

function openWeek(monday, actions) {
  viewedMonday = monday;
  tableScrollLeft = 0;
  actions.render();
}

function createTable(data, days, week, monday, actions) {
  const today = getTodayString();
  const table = document.createElement("table");
  table.className = "sheet habits";

  // ----- Header: Acción · Lun 19 … Dom 25 · Total · Mejorar -----
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  const first = document.createElement("th");
  first.scope = "col";
  first.className = "sheet-day";
  first.textContent = "Acción";
  headRow.appendChild(first);
  days.forEach((date, i) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.className = "habit-daycol";
    if (date === today) {
      th.classList.add("is-today");
    }
    const name = document.createElement("span");
    name.className = "habit-dayname";
    name.textContent = DAY_NAMES[i];
    th.append(name, String(parseDate(date).getDate()));
    headRow.appendChild(th);
  });
  for (const text of ["Total", "Mejorar"]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = text;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  // ----- One group of rows per section -----
  const tbody = document.createElement("tbody");
  for (const section of data.sections) {
    if (section.activities.length === 0 && !hasWorkout(section)) {
      continue;
    }
    const color = getSectionColor(section);

    const groupRow = document.createElement("tr");
    groupRow.className = "habit-group";
    const groupCell = document.createElement("th");
    groupCell.scope = "rowgroup";
    groupCell.colSpan = days.length + 3;
    groupCell.style.setProperty("--section", color);
    const groupName = document.createElement("span");
    groupName.className = "habit-group-name";
    groupName.append(createSectionIcon(section, 16), section.name);
    groupCell.appendChild(groupName);
    groupRow.appendChild(groupCell);
    tbody.appendChild(groupRow);

    if (hasWorkout(section)) {
      tbody.appendChild(createWorkoutRow(data, days, section, color));
    }
    for (const activity of section.activities) {
      tbody.appendChild(createActivityRow(data, days, section, activity, color, week, monday, actions));
    }
  }

  // ----- Footer: Total · Posible · Meta, like the sheet -----
  const tfoot = document.createElement("tfoot");
  const totals = days.map((date) => getDayTotals(data, date));
  const weekEarned = totals.reduce((sum, t) => sum + (t ? t.earned : 0), 0);
  const weekPossible = totals.reduce((sum, t) => sum + (t ? t.possible : 0), 0);

  tfoot.appendChild(createFooterRow("Total", days, totals, (t) => String(t.earned), String(weekEarned)));
  tfoot.appendChild(createFooterRow("Posible", days, totals, (t) => String(t.possible), String(weekPossible)));
  tfoot.appendChild(createFooterRow("Meta", days, totals, (t) => (t.earned >= t.goal ? "Sí" : "No"), "", true));

  table.append(thead, tbody, tfoot);
  return table;
}

function createRowName(text) {
  const th = document.createElement("th");
  th.scope = "row";
  th.className = "sheet-day habit-name";
  th.textContent = text;
  return th;
}

// Under a game's name: "Nivel 3 · mejor 85%" this week, or "Sin jugar"
function createGameWeekLine(data, activity, days) {
  const stats = getGameStats(data, activity.game, days);
  const line = document.createElement("span");
  line.className = "habit-game-line";
  line.textContent = stats === null ? "Sin jugar" : `Nivel ${stats.level} · mejor ${stats.best}%`;
  return line;
}

function createActivityRow(data, days, section, activity, color, week, monday, actions) {
  const today = getTodayString();
  const row = document.createElement("tr");
  const isImprove = week.improve.includes(activity.id);
  if (isImprove) {
    row.className = "is-improve";
  }
  const name = createRowName(activity.name);
  if (isGameActivity(activity)) {
    name.appendChild(createGameWeekLine(data, activity, days));
  }
  row.appendChild(name);

  let weekTotal = 0;
  for (const date of days) {
    const kind = getDayKind(data, date);
    const cell = getCell(data, date, activity);
    const td = document.createElement("td");
    td.className = "sheet-cell habit-cell-wrap";
    td.style.setProperty("--section", color);
    if (date === today) {
      td.classList.add("is-today");
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "habit-cell";
    const dayName = parseDate(date).toLocaleDateString("es-GT", { weekday: "long", day: "numeric" });

    if (kind === "future") {
      button.textContent = "·";
      button.disabled = true;
      button.setAttribute("aria-label", `${activity.name}, ${dayName}: todavía no`);
    } else if (cell === null) {
      // Past day without a record (or before the activity existed): tap to create it
      button.textContent = "—";
      button.classList.add("is-empty");
      button.setAttribute("aria-label", `${activity.name}, ${dayName}: sin registro. Toca para dar 1 punto`);
    } else {
      button.textContent = String(cell.points);
      td.style.setProperty("--tint", cell.points / cell.max);
      button.setAttribute("aria-label", `${activity.name}, ${dayName}: ${cell.points} de ${cell.max} puntos`);
      weekTotal += cell.points;
    }
    if (actions.flash.habitCell === `${activity.id}:${date}`) {
      button.classList.add("just-scored");
    }
    if (!button.disabled) {
      button.addEventListener("click", () => cycleCell(data, date, activity, section, actions));
    }
    td.appendChild(button);
    row.appendChild(td);
  }

  const total = document.createElement("td");
  total.className = "sheet-num sheet-strong";
  total.textContent = String(weekTotal);
  row.appendChild(total);

  // "Mejorar": marks the activity to work on this week
  const improveCell = document.createElement("td");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "improve-toggle";
  toggle.setAttribute("aria-pressed", String(isImprove));
  toggle.setAttribute("aria-label", `Mejorar ${activity.name} esta semana`);
  toggle.textContent = isImprove ? "Sí" : "–";
  toggle.addEventListener("click", () => {
    const current = getWeek(data, monday);
    const improve = isImprove
      ? current.improve.filter((id) => id !== activity.id)
      : [...current.improve, activity.id];
    saveWeek(data, monday, { ...current, improve: improve });
    actions.save();
    actions.render();
  });
  improveCell.appendChild(toggle);
  row.appendChild(improveCell);
  return row;
}

// "Entrenamiento": read-only here, it is marked by choosing a routine in the section
function createWorkoutRow(data, days, section, color) {
  const today = getTodayString();
  const row = document.createElement("tr");
  row.appendChild(createRowName("Entrenamiento"));
  let weekTotal = 0;
  for (const date of days) {
    const value = getWorkoutCell(data, date, section);
    const td = document.createElement("td");
    td.className = "sheet-cell";
    td.style.setProperty("--section", color);
    if (date === today) {
      td.classList.add("is-today");
    }
    td.title = "Se marca eligiendo la rutina en la sección";
    if (value === null) {
      td.textContent = getDayKind(data, date) === "future" ? "·" : "—";
      td.classList.add("habit-muted");
    } else {
      td.textContent = String(value);
      td.style.setProperty("--tint", value);
      weekTotal += value;
    }
    row.appendChild(td);
  }
  const total = document.createElement("td");
  total.className = "sheet-num sheet-strong";
  total.textContent = String(weekTotal);
  row.append(total, document.createElement("td"));
  return row;
}

// One footer row. format(totals) gives the text of a day; future/missing days show "—"
function createFooterRow(label, days, totals, format, weekText, isGoal = false) {
  const today = getTodayString();
  const row = document.createElement("tr");
  row.appendChild(createRowName(label));
  days.forEach((date, i) => {
    const td = document.createElement("td");
    td.className = "sheet-num";
    if (date === today) {
      td.classList.add("is-today");
    }
    if (totals[i] === null) {
      td.textContent = "—";
      td.classList.add("habit-muted");
    } else {
      td.textContent = format(totals[i]);
      if (isGoal) {
        td.classList.add(totals[i].earned >= totals[i].goal ? "goal-yes" : "goal-no");
      }
    }
    row.appendChild(td);
  });
  const week = document.createElement("td");
  week.className = "sheet-num sheet-strong";
  week.textContent = weekText;
  row.append(week, document.createElement("td"));
  return row;
}

// ----- Summary: week total with its range, days with the goal met, the daily goal -----
function createSummary(data, days, actions) {
  const panel = document.createElement("aside");
  panel.className = "panel habits-summary";

  const totals = days.map((date) => getDayTotals(data, date));
  const weekEarned = totals.reduce((sum, t) => sum + (t ? t.earned : 0), 0);
  const counted = totals.filter((t) => t !== null);
  const metDays = counted.filter((t) => t.earned >= t.goal).length;

  // Range like the sheet's "Mínimo 96 máximo 210": goal × 7 and possible × 7, with today's numbers
  const possibleToday = getDayPossible(data.sections);
  const goalToday = getDailyGoal(data.settings, possibleToday);

  const total = document.createElement("p");
  total.className = "summary-figure";
  total.textContent = String(weekEarned);
  const totalLabel = document.createElement("p");
  totalLabel.className = "summary-label";
  totalLabel.textContent = `puntos esta semana · mínimo ${goalToday * 7}, máximo ${possibleToday * 7}`;

  const met = document.createElement("p");
  met.className = "summary-line";
  met.textContent = `Meta cumplida: ${metDays} de 7 días`;

  // Daily goal: empty = automatic (half of what is possible)
  const goalField = document.createElement("label");
  goalField.className = "field summary-goal";
  const caption = document.createElement("span");
  caption.className = "field-label";
  caption.textContent = "Meta diaria (puntos)";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "1";
  input.step = "1";
  input.inputMode = "numeric";
  input.className = "field-input";
  const saved = data.settings ? data.settings.dailyGoal : null;
  input.value = Number.isInteger(saved) ? String(saved) : "";
  input.placeholder = `Auto: ${Math.ceil(possibleToday / 2)}`;
  // "change" runs when you leave the box or press Enter, then everything is recalculated
  input.addEventListener("change", () => {
    const value = Number(input.value);
    if (!data.settings) {
      data.settings = { dailyGoal: null };
    }
    data.settings.dailyGoal = Number.isInteger(value) && value > 0 ? value : null;
    actions.save();
    actions.render();
  });
  const hint = document.createElement("span");
  hint.className = "summary-hint";
  hint.textContent = "Vacío = la mitad de lo posible. Cambia la meta de hoy y de los días que corrijas desde ahora.";
  goalField.append(caption, input, hint);

  panel.append(total, totalLabel, met, goalField);
  return panel;
}

// ----- "Reflexiones de la semana" -----
function createReflection(data, monday, week, actions) {
  const section = document.createElement("section");
  section.className = "panel habits-reflection";

  const label = document.createElement("label");
  label.className = "reflection-label";
  label.textContent = "Reflexiones de la semana";
  label.htmlFor = "week-reflection";

  const textarea = document.createElement("textarea");
  textarea.id = "week-reflection";
  textarea.className = "journal-text reflection-text";
  textarea.rows = 4;
  textarea.placeholder = "¿Qué salió bien? ¿Qué cambiarías la próxima semana?";
  textarea.value = week.reflection;
  // Saved on every keystroke without redrawing (keeps the cursor)
  textarea.addEventListener("input", () => {
    saveWeek(data, monday, { ...getWeek(data, monday), reflection: textarea.value });
    actions.save();
  });

  section.append(label, textarea);
  return section;
}
