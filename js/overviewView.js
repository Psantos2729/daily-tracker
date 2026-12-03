// overviewView.js — "Resumen": how a week or a month went.
// Reads history + today (still in progress), the journal and the week notes.
// Charts are plain HTML/CSS, no libraries.

import { getTodayString, parseDate, addDays, getMondayOf, toDateString } from "./storage.js";
import {
  getPercent, getSectionEarned, getSectionPossible, hasWorkout, getChosenRoutine, isWorkoutDone,
  createSectionIcon,
} from "./components.js";
import { findBasics } from "./dayScore.js";
import { getSectionColor, createIcon } from "./icons.js";
import { getValuesByLabel } from "./dayReset.js";
import { getDayTotals } from "./habitsView.js";
import { setJournalDate } from "./journalView.js";
import { getAllGameStats, openGame } from "./games.js";

const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// What is on screen: "week" or "month", and the first day of that period.
// Only lives while the app is open.
let mode = "week";
let periodStart = null;

// ---------- One day, read the same way for today and for saved days ----------

// Points of a saved item. Days saved before step 5 only have "done" (= 1 of 1).
function getItemPoints(item) {
  return item.points !== undefined ? item.points : (item.done ? 1 : 0);
}

// Everything the summary needs from one day, or null if there is no record (or it's in the future):
// { date, isToday, earned, possible, goal, percent,
//   sections: { name: { earned, possible } }, fields: { activity: { label: number } },
//   routines: [{ section, routine }], tasksDone: [name] }
export function getDayData(data, date) {
  const today = getTodayString();
  if (date > today) {
    return null;
  }
  const totals = getDayTotals(data, date);
  if (totals === null) {
    return null;
  }
  const day = {
    date: date,
    isToday: date === today,
    earned: totals.earned,
    possible: totals.possible,
    goal: totals.goal,
    percent: getPercent(totals.earned, totals.possible),
    sections: {},
    fields: {},
    routines: [],
    tasksDone: [],
  };
  const addFields = (name, values) => {
    for (const [label, value] of Object.entries(values)) {
      if (typeof value === "number") {
        if (!day.fields[name]) {
          day.fields[name] = {};
        }
        day.fields[name][label] = value;
      }
    }
  };

  if (day.isToday) {
    for (const section of data.sections) {
      day.sections[section.name] = { earned: getSectionEarned(section, data.today), possible: getSectionPossible(section) };
      for (const activity of section.activities) {
        addFields(activity.name, getValuesByLabel(activity.fields, data.today.values[activity.id]));
      }
      if (hasWorkout(section) && isWorkoutDone(section, data.today)) {
        day.routines.push({ section: section.name, routine: getChosenRoutine(section, data.today).name });
      }
      if (section.type === "tasks") {
        for (const task of section.tasks) {
          if (task.done && task.doneDate === date) {
            day.tasksDone.push(task.name);
          }
        }
      }
    }
    const basics = findBasics(data.sections);
    if (basics) {
      countExtrasAsOne(day.sections, basics.name);
    }
    return day;
  }

  const record = data.history[date];
  for (const item of record.items || []) {
    const section = day.sections[item.section] || (day.sections[item.section] = { earned: 0, possible: 0 });
    section.earned += getItemPoints(item);
    section.possible += item.maxPoints || 1;
    addFields(item.name, item.values || {});
  }
  for (const workout of record.workouts || []) {
    const isDone = workout.exercises.some((exercise) => exercise.done);
    const section = day.sections[workout.section] || (day.sections[workout.section] = { earned: 0, possible: 0 });
    section.earned += isDone ? 1 : 0;
    section.possible += 1;
    if (workout.routine && isDone) {
      day.routines.push({ section: workout.section, routine: workout.routine });
    }
  }
  if (record.basics) {
    const basicItem = record.items.find((item) => item.isBasic);
    countExtrasAsOne(day.sections, basicItem ? basicItem.section : null);
  }
  day.tasksDone = (record.tasks || []).map((task) => task.name);
  return day;
}

// With basics, an extra section counts as one thing: 1 of 1 when anything in it was done
function countExtrasAsOne(sections, basicsName) {
  for (const [name, points] of Object.entries(sections)) {
    if (name !== basicsName) {
      sections[name] = { earned: points.earned > 0 ? 1 : 0, possible: 1 };
    }
  }
}

// ---------- A whole period ----------

// All the numbers of a list of dates (a week or a month)
export function summarize(data, dates) {
  const today = getTodayString();
  const days = dates.map((date) => getDayData(data, date));
  const recorded = days.filter((day) => day !== null);

  const sections = {};
  const fields = {};
  const routines = {};
  const tasksDone = [];
  for (const day of recorded) {
    for (const [name, points] of Object.entries(day.sections)) {
      const total = sections[name] || (sections[name] = { earned: 0, possible: 0 });
      total.earned += points.earned;
      total.possible += points.possible;
    }
    for (const [activity, values] of Object.entries(day.fields)) {
      const total = fields[activity] || (fields[activity] = {});
      for (const [label, value] of Object.entries(values)) {
        total[label] = (total[label] || 0) + value;
      }
    }
    for (const { routine } of day.routines) {
      routines[routine] = (routines[routine] || 0) + 1;
    }
    tasksDone.push(...day.tasksDone);
  }

  let best = null;
  for (const day of recorded) {
    if (best === null || day.percent > best.percent) {
      best = day;
    }
  }

  return {
    days: days,
    recorded: recorded.length,
    // Past days (and not today) the app wasn't opened: left out of the average
    missing: dates.filter((date, i) => date < today && days[i] === null).length,
    average: recorded.length === 0 ? 0 : Math.round(recorded.reduce((sum, day) => sum + day.percent, 0) / recorded.length),
    goalDays: recorded.filter((day) => day.earned >= day.goal).length,
    best: best,
    sections: sections,
    fields: fields,
    routines: routines,
    tasksDone: tasksDone,
    journalDays: dates.filter((date) => date <= today && (data.journal || {})[date]),
  };
}

// ---------- Periods ----------

function getCurrentStart() {
  const today = getTodayString();
  return mode === "week" ? getMondayOf(today) : `${today.slice(0, 7)}-01`;
}

// The dates of the period that starts at `start`
function getPeriodDates(start) {
  if (mode === "week") {
    return DAY_NAMES.map((name, i) => addDays(start, i));
  }
  const dates = [];
  for (let date = start; date.slice(0, 7) === start.slice(0, 7); date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

// The start of the period before (-1) or after (+1)
function shiftPeriod(start, direction) {
  if (mode === "week") {
    return addDays(start, 7 * direction);
  }
  const date = parseDate(start);
  date.setMonth(date.getMonth() + direction);
  return toDateString(date);
}

function formatPeriodTitle(start, dates) {
  const first = parseDate(start);
  if (mode === "month") {
    const text = first.toLocaleDateString("es-GT", { month: "long", year: "numeric" });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  const last = parseDate(dates[dates.length - 1]);
  const month = (date) => date.toLocaleDateString("es-GT", { month: "short" }).replace(".", "");
  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()} al ${last.getDate()} de ${month(last)}`;
  }
  return `${first.getDate()} de ${month(first)} al ${last.getDate()} de ${month(last)}`;
}

function formatShortDate(date) {
  return parseDate(date).toLocaleDateString("es-GT", { weekday: "short", day: "numeric", month: "short" });
}

// 18.5 instead of 18.499999999
function formatNumber(value) {
  return String(Math.round(value * 100) / 100);
}

// ---------- The screen ----------

// openTab: opens another tab (used to jump to a journal day)
export function renderOverviewView(container, data, actions, openTab) {
  container.innerHTML = "";
  const currentStart = getCurrentStart();
  if (periodStart === null || periodStart > currentStart) {
    periodStart = currentStart;
  }
  const dates = getPeriodDates(periodStart);
  const summary = summarize(data, dates);
  const isCurrent = periodStart === currentStart;

  // ----- Title, Semana | Mes, period switcher -----
  const head = document.createElement("header");
  head.className = "page-head page-head-row";
  const title = document.createElement("h1");
  title.className = "page-title";
  title.textContent = "Resumen";

  const controls = document.createElement("div");
  controls.className = "overview-controls";

  const segmented = document.createElement("div");
  segmented.className = "segmented overview-mode";
  segmented.setAttribute("role", "group");
  segmented.setAttribute("aria-label", "Período");
  for (const [key, label] of [["week", "Semana"], ["month", "Mes"]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "segment-button";
    button.textContent = label;
    button.setAttribute("aria-pressed", String(mode === key));
    button.addEventListener("click", () => {
      mode = key;
      periodStart = null; // back to the current week / month
      actions.render();
    });
    segmented.appendChild(button);
  }

  const switcher = document.createElement("div");
  switcher.className = "week-switcher";
  const prev = createArrow("left", mode === "week" ? "Semana anterior" : "Mes anterior", false, () => {
    periodStart = shiftPeriod(periodStart, -1);
    actions.render();
  });
  const periodTitle = document.createElement("h2");
  periodTitle.className = "week-title";
  periodTitle.textContent = formatPeriodTitle(periodStart, dates);
  const next = createArrow("chevron", mode === "week" ? "Semana siguiente" : "Mes siguiente", isCurrent, () => {
    periodStart = shiftPeriod(periodStart, 1);
    actions.render();
  });
  const back = document.createElement("button");
  back.type = "button";
  back.className = "button-secondary";
  back.textContent = mode === "week" ? "Esta semana" : "Este mes";
  back.disabled = isCurrent;
  back.addEventListener("click", () => {
    periodStart = currentStart;
    actions.render();
  });
  switcher.append(prev, periodTitle, next, back);
  controls.append(segmented, switcher);
  head.append(title, controls);
  container.appendChild(head);

  // ----- Main figure + chart (week) or calendar (month) -----
  const main = document.createElement("section");
  main.className = "panel overview-main";
  main.appendChild(createFigure(summary, dates));
  main.appendChild(mode === "week" ? createWeekChart(data, summary, dates) : createCalendar(data, summary, dates, openTab));
  container.appendChild(main);

  // ----- Lists -----
  const grid = document.createElement("div");
  grid.className = "overview-grid";
  grid.append(
    createSectionList(data, summary),
    createFieldList(summary),
    createWorkoutList(summary),
    createGameList(data, dates, openTab),
    createTaskList(data, summary),
    createJournalList(summary, dates, openTab)
  );
  if (mode === "week") {
    const notes = createWeekNotes(data, periodStart);
    if (notes) {
      grid.appendChild(notes);
    }
  }
  container.appendChild(grid);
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

// "62%" · "4 de 7 días con la meta cumplida" · "2 días sin registro"
function createFigure(summary, dates) {
  const figure = document.createElement("div");
  figure.className = "overview-figure";

  const percent = document.createElement("span");
  percent.className = "day-percent";
  percent.textContent = summary.recorded === 0 ? "—" : `${summary.average}%`;

  const text = document.createElement("div");
  text.className = "overview-figure-text";
  const goal = document.createElement("p");
  goal.textContent = `${summary.goalDays} de ${dates.length} días con la meta cumplida`;
  const detail = document.createElement("p");
  detail.className = "overview-muted";
  const parts = ["promedio de los días con registro"];
  if (summary.missing > 0) {
    parts.push(summary.missing === 1 ? "1 día sin registro" : `${summary.missing} días sin registro`);
  }
  if (mode === "month" && summary.best) {
    parts.push(`mejor día: ${formatShortDate(summary.best.date)} (${summary.best.percent}%)`);
  }
  detail.textContent = parts.join(" · ");
  text.append(goal, detail);

  figure.append(percent, text);
  return figure;
}

// 7 bars, Lun–Dom: the % of each day, a faint line at the goal, dashed outline for days without record
function createWeekChart(data, summary, dates) {
  const chart = document.createElement("div");
  chart.className = "bar-chart";
  chart.setAttribute("role", "img");
  const described = summary.days.map((day, i) => `${DAY_NAMES[i]} ${day ? `${day.percent}%` : "sin registro"}`);
  chart.setAttribute("aria-label", `Porcentaje por día: ${described.join(", ")}`);

  // The goal as a % of what was possible, averaged over the days with a record
  const recorded = summary.days.filter((day) => day !== null && day.possible > 0);
  if (recorded.length > 0) {
    const goalPercent = recorded.reduce((sum, day) => sum + (day.goal / day.possible) * 100, 0) / recorded.length;
    const line = document.createElement("div");
    line.className = "bar-goal";
    line.style.setProperty("--goal", Math.min(goalPercent, 100));
    const label = document.createElement("span");
    label.textContent = "meta";
    line.appendChild(label);
    chart.appendChild(line);
  }

  const today = getTodayString();
  summary.days.forEach((day, i) => {
    const column = document.createElement("div");
    column.className = "bar-column";

    const value = document.createElement("span");
    value.className = "bar-value";
    const track = document.createElement("div");
    track.className = "bar-track";
    const bar = document.createElement("div");
    bar.className = "bar";

    if (day === null) {
      bar.classList.add(dates[i] > today ? "is-future" : "is-missing");
      value.textContent = dates[i] > today ? "" : "—";
    } else {
      bar.style.setProperty("--value", day.percent);
      value.textContent = `${day.percent}%`;
      if (day.earned >= day.goal) {
        bar.classList.add("is-met");
      }
    }
    track.appendChild(bar);

    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = `${DAY_NAMES[i]} ${parseDate(dates[i]).getDate()}`;
    if (dates[i] === today) {
      column.classList.add("is-today"); // bold label
      label.setAttribute("aria-label", `${label.textContent}, hoy`);
    }
    column.append(value, track, label);
    chart.appendChild(column);
  });
  return chart;
}

// Month: a Mon–Sun calendar, each day colored by its % (5 levels), a dot if there is a journal entry
function createCalendar(data, summary, dates, openTab) {
  const wrap = document.createElement("div");
  wrap.className = "calendar";

  for (const name of DAY_NAMES) {
    const head = document.createElement("span");
    head.className = "calendar-head";
    head.textContent = name;
    wrap.appendChild(head);
  }

  // Empty boxes before the 1st, so it falls under its weekday
  const offset = (parseDate(dates[0]).getDay() + 6) % 7;
  for (let i = 0; i < offset; i++) {
    wrap.appendChild(document.createElement("span"));
  }

  const today = getTodayString();
  summary.days.forEach((day, i) => {
    const date = dates[i];
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "calendar-day";
    const number = parseDate(date).getDate();
    cell.textContent = String(number);

    let label = formatShortDate(date);
    if (day === null) {
      cell.classList.add(date > today ? "is-future" : "is-missing");
      label += date > today ? "" : ", sin registro";
    } else {
      // 0 · 1–25 · 26–50 · 51–75 · 76–100
      const level = day.percent === 0 ? 0 : Math.min(4, Math.ceil(day.percent / 25));
      cell.classList.add(`level-${level}`);
      label += `, ${day.percent}%`;
    }
    if (date === today) {
      cell.classList.add("is-today");
    }
    if ((data.journal || {})[date]) {
      const dot = document.createElement("span");
      dot.className = "calendar-dot";
      cell.appendChild(dot);
      label += ", con diario";
    }
    cell.setAttribute("aria-label", label);
    cell.disabled = date > today;
    // Tapping a day opens its journal
    cell.addEventListener("click", () => {
      setJournalDate(date);
      openTab("journal");
    });
    wrap.appendChild(cell);
  });
  return wrap;
}

// ---------- Lists ----------

function createBlock(titleText) {
  const block = document.createElement("section");
  block.className = "panel overview-block";
  const title = document.createElement("h2");
  title.className = "overview-block-title";
  title.textContent = titleText;
  block.appendChild(title);
  return block;
}

function createEmpty(text) {
  const empty = document.createElement("p");
  empty.className = "empty-note";
  empty.textContent = text;
  return empty;
}

// One row per section with its % and a thin bar, the weakest first
function createSectionList(data, summary) {
  const block = createBlock("Por sección");
  const rows = data.sections
    .filter((section) => summary.sections[section.name] && summary.sections[section.name].possible > 0)
    .map((section) => {
      const points = summary.sections[section.name];
      return { section: section, percent: getPercent(points.earned, points.possible) };
    })
    .sort((a, b) => a.percent - b.percent);

  if (rows.length === 0) {
    block.appendChild(createEmpty("Todavía no hay días con registro en este período."));
    return block;
  }
  const list = document.createElement("ul");
  list.className = "overview-sections";
  for (const { section, percent } of rows) {
    const item = document.createElement("li");
    item.style.setProperty("--section", getSectionColor(section));
    const name = document.createElement("span");
    name.className = "overview-section-name";
    name.append(createSectionIcon(section, 16), section.name);
    const value = document.createElement("span");
    value.className = "overview-section-value";
    value.textContent = `${percent}%`;
    const track = document.createElement("span");
    track.className = "overview-section-track";
    const fill = document.createElement("span");
    fill.className = "overview-section-fill";
    fill.style.setProperty("--value", percent);
    track.appendChild(fill);
    item.append(name, value, track);
    list.appendChild(item);
  }
  block.appendChild(list);
  return block;
}

// "Correr · Km 18.5 · Minutos 96": the numbers typed, added up per activity
function createFieldList(summary) {
  const block = createBlock("Totales de campos");
  const entries = Object.entries(summary.fields);
  if (entries.length === 0) {
    block.appendChild(createEmpty("Sin números anotados en este período."));
    return block;
  }
  const list = document.createElement("ul");
  list.className = "overview-list";
  for (const [activity, values] of entries) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.className = "overview-strong";
    name.textContent = activity;
    const detail = document.createElement("span");
    detail.className = "overview-muted";
    detail.textContent = Object.entries(values).map(([label, value]) => `${label} ${formatNumber(value)}`).join(" · ");
    item.append(name, detail);
    list.appendChild(item);
  }
  block.appendChild(list);
  return block;
}

// "Push 2 · Pull 1 · Legs 1"
function createWorkoutList(summary) {
  const block = createBlock("Entrenamientos");
  const entries = Object.entries(summary.routines);
  if (entries.length === 0) {
    block.appendChild(createEmpty("Ninguna rutina registrada en este período."));
    return block;
  }
  const line = document.createElement("p");
  line.className = "overview-big-line";
  line.textContent = entries.map(([routine, count]) => `${routine} ${count}`).join(" · ");
  block.appendChild(line);
  return block;
}

// One row per brain game played: "4 partidas · promedio 78% · mejor 90% · nivel 3".
// Tapping a row opens the game.
function createGameList(data, dates, openTab) {
  const block = createBlock("Juegos cognitivos");
  const games = getAllGameStats(data, dates);
  if (games.length === 0) {
    block.appendChild(createEmpty("Ningún juego en este período."));
    return block;
  }
  const list = document.createElement("ul");
  list.className = "overview-list";
  for (const { game, name, stats } of games) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "overview-game";
    const title = document.createElement("span");
    title.className = "overview-strong";
    title.textContent = name;
    const detail = document.createElement("span");
    detail.className = "overview-muted";
    const played = stats.sessions === 1 ? "1 partida" : `${stats.sessions} partidas`;
    detail.textContent = `${played} · promedio ${stats.average}% · mejor ${stats.best}% · nivel ${stats.level}`;
    button.append(title, detail);
    button.addEventListener("click", () => openGame(game, openTab));
    item.appendChild(button);
    list.appendChild(item);
  }
  block.appendChild(list);
  return block;
}

// Finished in the period (how many and which) + still pending now
function createTaskList(data, summary) {
  const block = createBlock("Tareas");
  const pending = data.sections
    .filter((section) => section.type === "tasks")
    .flatMap((section) => section.tasks.filter((task) => !task.done));

  const done = document.createElement("p");
  done.className = "overview-big-line";
  done.textContent = summary.tasksDone.length === 1 ? "1 terminada" : `${summary.tasksDone.length} terminadas`;
  block.appendChild(done);
  if (summary.tasksDone.length > 0) {
    const names = document.createElement("p");
    names.className = "overview-muted";
    names.textContent = summary.tasksDone.join(", ");
    block.appendChild(names);
  }

  const left = document.createElement("p");
  left.className = "overview-line";
  left.textContent = pending.length === 0
    ? "No quedan pendientes."
    : `${pending.length} ${pending.length === 1 ? "sigue pendiente" : "siguen pendientes"}: ${pending.slice(0, 5).map((t) => t.name).join(", ")}${pending.length > 5 ? "…" : ""}`;
  block.appendChild(left);
  return block;
}

// "5 de 7 días", with a link to each day
function createJournalList(summary, dates, openTab) {
  const block = createBlock("Diario");
  const today = getTodayString();
  const daysSoFar = dates.filter((date) => date <= today).length;
  const count = document.createElement("p");
  count.className = "overview-big-line";
  count.textContent = `${summary.journalDays.length} de ${daysSoFar} días`;
  block.appendChild(count);

  if (summary.journalDays.length > 0) {
    const links = document.createElement("div");
    links.className = "overview-chips";
    for (const date of summary.journalDays) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "resource-link";
      link.textContent = formatShortDate(date);
      link.addEventListener("click", () => {
        setJournalDate(date);
        openTab("journal");
      });
      links.appendChild(link);
    }
    block.appendChild(links);
  }
  return block;
}

// What was marked "Mejorar" in Hábitos and the week's reflection, if any
function createWeekNotes(data, monday) {
  const week = (data.weeks || {})[monday];
  if (!week || (week.improve.length === 0 && week.reflection.trim() === "")) {
    return null;
  }
  const block = createBlock("Mejorar y reflexión");
  if (week.improve.length > 0) {
    const names = data.sections
      .flatMap((section) => section.activities)
      .filter((activity) => week.improve.includes(activity.id))
      .map((activity) => activity.name);
    const line = document.createElement("p");
    line.className = "overview-line";
    line.textContent = `Mejorar: ${names.join(", ")}`;
    block.appendChild(line);
  }
  if (week.reflection.trim() !== "") {
    const text = document.createElement("p");
    text.className = "overview-reflection";
    text.textContent = week.reflection;
    block.appendChild(text);
  }
  return block;
}
