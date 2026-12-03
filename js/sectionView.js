// sectionView.js — draws one section: today's workout, checkable activities and their fields

import {
  countDone, getPercent, createProgressStrip, createCheck, createSectionIcon, getSafeUrl,
  hasWorkout, getWorkout, getChosenRoutine, countSectionItems, countSectionDone,
  createActivityControl, isActivityFull, getSectionEarned, getSectionPossible,
} from "./components.js";
import { findBasics, getLinkedBasic } from "./dayScore.js";
import { getSectionColor, createIcon } from "./icons.js";
import { createTasksPanel } from "./tasksView.js";
import { isGameActivity, createActivityGameRow } from "./games.js";
import { createSatConceptsPanel } from "./satConcepts.js";

// container: element where the view is drawn
// section:   the section object from data.sections
// data:      all the data (today's points and values, and the brain games' progress)
// actions:   { save, render, flash, openEditor, openTab } provided by app.js
export function renderSectionView(container, section, data, actions) {
  const today = data.today;
  container.innerHTML = "";
  container.style.setProperty("--section", getSectionColor(section)); // color for checks and lane

  const total = countSectionItems(section); // activities + "Entrenamiento"
  const done = countSectionDone(section, today);
  const percent = getPercent(getSectionEarned(section, today), getSectionPossible(section)); // by points

  // ----- Title + progress of this section -----
  const head = document.createElement("header");
  head.className = "page-head page-head-row";

  const titleBlock = document.createElement("div");

  const title = document.createElement("h1");
  title.className = "page-title page-title-icon";
  title.append(createSectionIcon(section, 24), section.name);

  const sub = document.createElement("p");
  sub.className = "page-sub";
  sub.textContent = total === 0 ? "Sin actividades" : `${done} de ${total} hechas · ${percent}%`;

  titleBlock.append(title, sub);

  // With basics, this section counts as one thing: say what it gives
  if (total > 0 && findBasics(data.sections) && !section.isBasics) {
    const basic = getLinkedBasic(data.sections, section);
    const rule = basic ? `completa "${basic.name}"` : "vale 1 punto extra";
    sub.textContent = `${done > 0 ? "Hecha" : "Sin hacer"} · Hacer al menos una ${rule}`;
  }

  // Shortcut to edit this section's activities
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "button-secondary";
  edit.textContent = "Editar actividades";
  edit.addEventListener("click", () => actions.openEditor(section.id));

  head.append(titleBlock, edit);
  container.appendChild(head);

  const resources = createResourceLinks(section);
  if (resources) {
    container.appendChild(resources);
  }

  // The section's lane goes at the top of the first panel
  const strip = createProgressStrip([section], today, actions.flash, `${done} de ${total} hechas`);

  if (total === 0) {
    const empty = document.createElement("section");
    empty.className = "panel panel-section";
    const note = document.createElement("p");
    note.className = "empty-note";
    note.textContent = "Esta sección no tiene actividades todavía. Agrégalas con Editar actividades.";
    empty.appendChild(note);
    container.appendChild(empty);
  }

  // Sections with routines (Gym): pick today's routine and log its exercises
  if (hasWorkout(section)) {
    container.appendChild(createWorkoutPanel(section, today, actions, strip));
  }

  if (section.activities.length > 0) {
    const panel = document.createElement("section");
    panel.className = "panel panel-section";
    if (!hasWorkout(section)) {
      panel.appendChild(strip);
    }

    const list = document.createElement("ul");
    list.className = "rows rows-detail";
    for (const activity of section.activities) {
      // A brain game is played on its own screen: the row opens it
      if (isGameActivity(activity)) {
        list.appendChild(createActivityGameRow(activity, data, actions.openTab));
        continue;
      }
      const control = createActivityControl(activity, today, actions);
      const item = createActivityItem(activity, today, control, isActivityFull(activity, today), actions);
      appendLinkField(item, activity, actions);
      list.appendChild(item);
    }
    panel.appendChild(list);
    container.appendChild(panel);
  }

  // "Tareas" also has a list of homework with due dates
  if (section.type === "tasks") {
    container.appendChild(createTasksPanel(section, actions));
  }

  // SAT Prep also has its "Conceptos y trucos"
  if (section.conceptZone === "sat") {
    container.appendChild(createSatConceptsPanel(data, actions));
  }
}

// "Recursos": one pill per link, opening in a new tab. Returns null when there are none.
function createResourceLinks(section) {
  // Only links with a usable address (see getSafeUrl)
  const links = (section.links || [])
    .map((link) => ({ label: link.label, url: getSafeUrl(link.url) }))
    .filter((link) => link.url !== null);
  if (links.length === 0) {
    return null;
  }

  const row = document.createElement("nav");
  row.className = "resources";
  row.setAttribute("aria-label", "Recursos");

  const caption = document.createElement("span");
  caption.className = "resources-label";
  caption.textContent = "Recursos";
  row.appendChild(caption);

  for (const link of links) {
    const anchor = document.createElement("a");
    anchor.className = "resource-link";
    anchor.href = link.url;
    anchor.target = "_blank";           // new tab
    anchor.rel = "noopener noreferrer"; // the new page can't control this one
    // No name: show the site, e.g. "leetcode.com"
    anchor.append(link.label || new URL(link.url).hostname, createIcon("external", 14));
    row.appendChild(anchor);
  }
  return row;
}

// ---------- Today's workout (routines) ----------

// "Entrenamiento de hoy": a Push | Pull | Legs control, then the chosen routine's exercises
function createWorkoutPanel(section, today, actions, strip) {
  const workout = getWorkout(today, section);
  const routine = getChosenRoutine(section, today);

  const panel = document.createElement("section");
  panel.className = "panel panel-section workout-panel";
  panel.appendChild(strip);

  const head = document.createElement("div");
  head.className = "panel-head";

  const title = document.createElement("h2");
  title.className = "panel-title";
  title.textContent = "Entrenamiento de hoy";
  head.appendChild(title);

  if (routine !== null) {
    const count = document.createElement("span");
    count.className = "panel-count";
    count.textContent = `${countDone(routine.exercises, workout)}/${routine.exercises.length}`;
    head.appendChild(count);
  }
  panel.appendChild(head);

  // Segmented control: one equal button per routine, the chosen one filled
  const segmented = document.createElement("div");
  segmented.className = "segmented";
  segmented.setAttribute("role", "group");
  segmented.setAttribute("aria-label", "Rutina de hoy");
  for (const option of section.routines) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "segment-button";
    button.textContent = option.name;
    button.setAttribute("aria-pressed", String(option.id === workout.routineId));
    button.addEventListener("click", () => chooseRoutine(option, routine, workout, actions));
    segmented.appendChild(button);
  }
  panel.appendChild(segmented);

  if (routine === null) {
    const prompt = document.createElement("p");
    prompt.className = "empty-note workout-note";
    prompt.textContent = "¿Qué entrenaste hoy?";
    panel.appendChild(prompt);
  } else if (routine.exercises.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note workout-note";
    empty.textContent = `${routine.name} no tiene ejercicios todavía. Agrégalos con Editar actividades.`;
    panel.appendChild(empty);
  } else {
    const list = document.createElement("ul");
    list.className = "rows rows-detail";
    for (const exercise of routine.exercises) {
      const isChecked = workout.done[exercise.id] === true;
      const check = createCheck(exercise, isChecked, (checked) => {
        if (checked) {
          workout.done[exercise.id] = true;
        } else {
          delete workout.done[exercise.id];
        }
      }, actions);
      list.appendChild(createActivityItem(exercise, workout, check, isChecked, actions));
    }
    panel.appendChild(list);
  }
  return panel;
}

// Picks a routine. Tapping the chosen one again unselects it.
// Changing or unselecting clears today's exercises, so it asks first if something was logged.
function chooseRoutine(option, current, workout, actions) {
  const isSame = workout.routineId === option.id;
  const hasLog = Object.keys(workout.done).length > 0 || Object.keys(workout.values).length > 0;

  if (hasLog) {
    const currentName = current ? current.name : "la rutina anterior";
    const message = isSame
      ? `¿Quitar ${currentName} de hoy? Se borran los ejercicios que anotaste.`
      : `¿Cambiar a ${option.name}? Se borran los ejercicios que anotaste en ${currentName}.`;
    if (!confirm(message)) {
      return;
    }
  }

  workout.routineId = isSame ? null : option.id;
  workout.done = {};
  workout.values = {};
  actions.save();
  actions.render();
}

// ---------- Activities and exercises ----------

// One row: the check (or point buttons) with the name, and the fields below.
// store:   where the field values live — data.today for activities, the workout for exercises
// control: the check or point buttons to show; isDone: draw it crossed out
function createActivityItem(activity, store, control, isDone, actions) {
  const item = document.createElement("li");
  item.className = "row";
  if (isDone) {
    item.classList.add("is-done");
  }
  item.appendChild(control);

  if (activity.fields.length > 0) {
    const fieldsRow = document.createElement("div");
    fieldsRow.className = "fields";
    for (const field of activity.fields) {
      fieldsRow.appendChild(createFieldInput(activity, field, store, actions));
    }
    item.appendChild(fieldsRow);
  }

  return item;
}

// One input box for a field (number or text)
function createFieldInput(activity, field, store, actions) {
  const wrapper = document.createElement("label");
  wrapper.className = "field";

  const caption = document.createElement("span");
  caption.className = "field-label";
  caption.textContent = field.label;

  const input = document.createElement("input");
  input.className = "field-input";
  if (field.type === "number") {
    input.type = "number";
    input.step = "any";         // allow decimals, e.g. 4.5 km
    input.inputMode = "decimal"; // number keyboard on phones
  } else {
    input.type = "text";
    input.classList.add("is-text");
  }

  const activityValues = store.values[activity.id] || {};
  const savedValue = activityValues[field.id];
  input.value = savedValue === undefined ? "" : savedValue;

  // Save on every keystroke, but don't redraw (that would lose the cursor)
  input.addEventListener("input", () => {
    saveFieldValue(store, activity.id, field, input.value);
    actions.save();
  });

  wrapper.append(caption, input);
  return wrapper;
}

// "Link" box of an activity, next to its fields. The link belongs to the activity
// (activity.link), so it stays every day; "Abrir" opens it in a new tab.
function appendLinkField(item, activity, actions) {
  let fieldsRow = item.querySelector(".fields");
  if (!fieldsRow) {
    fieldsRow = document.createElement("div");
    fieldsRow.className = "fields";
    item.appendChild(fieldsRow);
  }

  const wrapper = document.createElement("div");
  wrapper.className = "field";

  const input = document.createElement("input");
  input.type = "url";
  input.className = "field-input is-text";
  input.placeholder = "https://…";
  input.value = activity.link || "";
  input.setAttribute("aria-label", `Link de ${activity.name}`);

  const caption = document.createElement("label");
  caption.className = "field-label";
  caption.textContent = "Link";
  input.id = `link-${activity.id}`;
  caption.htmlFor = input.id;

  const open = document.createElement("a");
  open.className = "resource-link activity-link";
  open.target = "_blank";           // new tab
  open.rel = "noopener noreferrer"; // the new page can't control this one
  open.append("Abrir", createIcon("external", 14));

  // Only a safe http/https link gets "Abrir"; anything else turns the input red
  const update = () => {
    const url = getSafeUrl(input.value);
    open.hidden = url === null;
    if (url !== null) {
      open.href = url;
    }
    input.classList.toggle("is-invalid", input.value.trim() !== "" && url === null);
  };
  update();

  // Save on every keystroke, but don't redraw (that would lose the cursor)
  input.addEventListener("input", () => {
    activity.link = input.value.trim();
    update();
    actions.save();
  });

  const line = document.createElement("div");
  line.className = "link-line";
  line.append(input, open);

  wrapper.append(caption, line);
  fieldsRow.appendChild(wrapper);
}

// Stores the value in store.values; empty values are removed
function saveFieldValue(store, activityId, field, rawValue) {
  if (!store.values[activityId]) {
    store.values[activityId] = {};
  }
  const values = store.values[activityId];

  if (rawValue.trim() === "") {
    delete values[field.id];
  } else if (field.type === "number") {
    const number = Number(rawValue);
    if (!Number.isNaN(number)) {
      values[field.id] = number;
    }
  } else {
    values[field.id] = rawValue;
  }

  // Don't keep empty objects around
  if (Object.keys(values).length === 0) {
    delete store.values[activityId];
  }
}
