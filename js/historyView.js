// historyView.js — "Historial": every saved day in one table, like a spreadsheet.
// One row per day (today first, still in progress), one column per activity.

import { getTodayString, parseDate } from "./storage.js";
import {
  getPercent, getPoints, getMaxPoints, countDone,
  hasWorkout, getWorkout, getChosenRoutine,
} from "./components.js";
import { getDayEarned, getDayPossible } from "./dayScore.js";
import { getSectionColor } from "./icons.js";
import { getValuesByLabel } from "./dayReset.js";
import { countWords } from "./journalView.js";

const ROW_DATE = { weekday: "short", day: "numeric", month: "short" };

// ---------- Columns ----------

// Groups of columns, one per section, in the app's order:
// [{ name, color, columns: [{ kind: "activity" | "workout", key, name, maxPoints }] }]
// Activities that only exist in old days (deleted later) are added at the end
// of their section, so their history is not hidden.
function getColumnGroups(data) {
  const groups = [];
  const known = new Set();

  for (const section of data.sections) {
    const columns = [];
    if (hasWorkout(section)) {
      columns.push({ kind: "workout", key: section.name, name: "Entrenamiento", maxPoints: 1 });
    }
    for (const activity of section.activities) {
      columns.push({ kind: "activity", key: activity.id, name: activity.name, maxPoints: getMaxPoints(activity) });
      known.add(activity.id);
    }
    if (columns.length > 0) {
      groups.push({ name: section.name, color: getSectionColor(section), columns: columns });
    }
  }

  for (const record of Object.values(data.history || {})) {
    for (const item of record.items || []) {
      if (known.has(item.activityId)) {
        continue;
      }
      known.add(item.activityId);
      let group = groups.find((g) => g.name === item.section);
      if (!group) {
        group = { name: item.section, color: null, columns: [] }; // a deleted section
        groups.push(group);
      }
      group.columns.push({ kind: "activity", key: item.activityId, name: item.name, maxPoints: item.maxPoints || 1 });
    }
  }
  return groups;
}

// ---------- Rows ----------

// Today in the same shape as a saved day, so both are drawn the same way
function getTodayRow(data) {
  const today = data.today;
  const activities = {};
  for (const section of data.sections) {
    for (const activity of section.activities) {
      activities[activity.id] = {
        points: getPoints(activity, today),
        maxPoints: getMaxPoints(activity),
        values: getValuesByLabel(activity.fields, today.values[activity.id]),
      };
    }
  }

  const workouts = {};
  for (const section of data.sections) {
    const routine = hasWorkout(section) ? getChosenRoutine(section, today) : null;
    if (routine !== null) {
      workouts[section.name] = {
        routine: routine.name,
        done: countDone(routine.exercises, getWorkout(today, section)),
        total: routine.exercises.length,
      };
    }
  }

  let tasksDone = 0;
  for (const section of data.sections) {
    if (section.type === "tasks") {
      tasksDone += section.tasks.filter((task) => task.done && task.doneDate === today.date).length;
    }
  }

  const earned = getDayEarned(data.sections, today);
  const possible = getDayPossible(data.sections);
  return {
    date: today.date,
    isToday: true,
    percent: getPercent(earned, possible),
    earned: earned,
    possible: possible,
    activities: activities,
    workouts: workouts,
    tasksDone: tasksDone,
  };
}

// A saved day. Days saved before step 5 have no points: "done" counts as 1 of 1.
function getHistoryRow(date, record) {
  const activities = {};
  let earned = 0;
  let possible = 0;
  for (const item of record.items || []) {
    const maxPoints = item.maxPoints || 1;
    const points = item.points !== undefined ? item.points : (item.done ? 1 : 0);
    activities[item.activityId] = { points: points, maxPoints: maxPoints, values: item.values || {} };
    earned += points;
    possible += maxPoints;
  }

  const workouts = {};
  for (const workout of record.workouts || []) {
    if (!workout.routine) {
      continue; // no routine chosen that day
    }
    workouts[workout.section] = {
      routine: workout.routine,
      done: workout.exercises.filter((exercise) => exercise.done).length,
      total: workout.exercises.length,
    };
  }

  return {
    date: date,
    isToday: false,
    percent: record.percent,
    // Saved since step 5; older days are added up from their items
    earned: record.earned !== undefined ? record.earned : earned,
    possible: record.possible !== undefined ? record.possible : possible,
    activities: activities,
    workouts: workouts,
    tasksDone: (record.tasks || []).length,
  };
}

// Today first, then every saved day, newest first
function getRows(data) {
  const history = data.history || {};
  const dates = Object.keys(history).filter((date) => date !== data.today.date).sort().reverse();
  return [getTodayRow(data), ...dates.map((date) => getHistoryRow(date, history[date]))];
}

// ---------- Cells ----------

function createCell(text, className) {
  const cell = document.createElement("td");
  if (className) {
    cell.className = className;
  }
  cell.textContent = text;
  return cell;
}

// ✓ (or 2/3), with the values typed that day underneath, tinted by how much was done
function createActivityCell(entry, color) {
  const cell = document.createElement("td");
  cell.className = "sheet-cell";
  if (!entry) {
    cell.classList.add("is-missing"); // the activity didn't exist that day
    return cell;
  }
  if (color) {
    cell.style.setProperty("--section", color);
  }
  cell.style.setProperty("--tint", entry.points / entry.maxPoints);

  const mark = document.createElement("span");
  mark.className = "sheet-mark";
  if (entry.maxPoints > 1) {
    mark.textContent = `${entry.points}/${entry.maxPoints}`;
  } else {
    mark.textContent = entry.points > 0 ? "✓" : "";
  }
  cell.appendChild(mark);

  const values = Object.entries(entry.values).map(([label, value]) => `${label} ${value}`);
  if (values.length > 0) {
    const detail = document.createElement("span");
    detail.className = "sheet-values";
    detail.textContent = values.join(" · ");
    cell.appendChild(detail);
  }
  return cell;
}

// "Push 3/5" for the routine trained that day
function createWorkoutCell(workout, color) {
  const cell = document.createElement("td");
  cell.className = "sheet-cell";
  if (color) {
    cell.style.setProperty("--section", color);
  }
  const isDone = workout !== undefined && workout.done > 0;
  cell.style.setProperty("--tint", isDone ? 1 : 0);
  if (workout) {
    const mark = document.createElement("span");
    mark.className = "sheet-mark";
    mark.textContent = workout.routine;
    const detail = document.createElement("span");
    detail.className = "sheet-values";
    detail.textContent = `${workout.done}/${workout.total} ejercicios`;
    cell.append(mark, detail);
  }
  return cell;
}

// ---------- The screen ----------

export function renderHistoryView(container, data) {
  container.innerHTML = "";

  const groups = getColumnGroups(data);
  const rows = getRows(data);

  const head = document.createElement("header");
  head.className = "page-head";
  const title = document.createElement("h1");
  title.className = "page-title";
  title.textContent = "Historial";
  const sub = document.createElement("p");
  sub.className = "page-sub";
  sub.textContent = rows.length === 1
    ? "Cada día que abras la app se guarda una fila nueva aquí."
    : `${rows.length - 1} ${rows.length === 2 ? "día guardado" : "días guardados"} más hoy.`;
  head.append(title, sub);
  container.appendChild(head);

  // The table slides sideways inside its frame; the page itself never does
  const frame = document.createElement("div");
  frame.className = "sheet-frame";
  const table = document.createElement("table");
  table.className = "sheet";

  // ----- Header: a row of section names, then a row of activity names -----
  const thead = document.createElement("thead");
  const groupRow = document.createElement("tr");
  const nameRow = document.createElement("tr");

  const fixedHeaders = [["Día", "sheet-day"], ["%", "sheet-num"], ["Puntos", "sheet-num"]];
  for (const [text, className] of fixedHeaders) {
    const th = document.createElement("th");
    th.rowSpan = 2;
    th.scope = "col";
    th.className = className;
    th.textContent = text;
    groupRow.appendChild(th);
  }

  for (const group of groups) {
    const th = document.createElement("th");
    th.colSpan = group.columns.length;
    th.scope = "colgroup";
    th.className = "sheet-group";
    if (group.color) {
      th.style.setProperty("--section", group.color);
    }
    th.textContent = group.name;
    groupRow.appendChild(th);

    for (const column of group.columns) {
      const name = document.createElement("th");
      name.scope = "col";
      name.className = "sheet-col";
      name.textContent = column.maxPoints > 1 ? `${column.name} (0–${column.maxPoints})` : column.name;
      nameRow.appendChild(name);
    }
  }

  for (const text of ["Tareas hechas", "Diario"]) {
    const th = document.createElement("th");
    th.rowSpan = 2;
    th.scope = "col";
    th.className = "sheet-num";
    th.textContent = text;
    groupRow.appendChild(th);
  }
  thead.append(groupRow, nameRow);

  // ----- One row per day -----
  const tbody = document.createElement("tbody");
  for (const row of rows) {
    const tr = document.createElement("tr");
    if (row.isToday) {
      tr.className = "is-today";
    }

    const day = document.createElement("th");
    day.scope = "row";
    day.className = "sheet-day";
    day.textContent = parseDate(row.date).toLocaleDateString("es-GT", ROW_DATE);
    if (row.isToday) {
      const now = document.createElement("span");
      now.className = "sheet-today";
      now.textContent = "Hoy · en curso";
      day.appendChild(now);
    }
    tr.appendChild(day);

    tr.appendChild(createCell(`${row.percent}%`, "sheet-num sheet-strong"));
    tr.appendChild(createCell(`${row.earned}/${row.possible}`, "sheet-num"));

    for (const group of groups) {
      for (const column of group.columns) {
        if (column.kind === "workout") {
          tr.appendChild(createWorkoutCell(row.workouts[column.key], group.color));
        } else {
          tr.appendChild(createActivityCell(row.activities[column.key], group.color));
        }
      }
    }

    tr.appendChild(createCell(row.tasksDone > 0 ? String(row.tasksDone) : "", "sheet-num"));
    const entry = (data.journal || {})[row.date];
    tr.appendChild(createCell(entry ? `${countWords(entry.text)} pal.` : "", "sheet-num"));
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  frame.appendChild(table);
  container.appendChild(frame);

  const note = document.createElement("p");
  note.className = "sheet-note";
  note.textContent = "Desliza la tabla de lado para ver todas las columnas.";
  container.appendChild(note);
}
