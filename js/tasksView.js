// tasksView.js — the homework list with due dates of a "tasks" section (Tareas)

import { getTodayString, makeTask, parseDate } from "./storage.js";
import { createIcon } from "./icons.js";

const SHORT_DATE = { weekday: "short", day: "numeric", month: "short" };

// Priority key -> text on screen. "medium" is the default.
const PRIORITIES = { high: "Alta", medium: "Media", low: "Baja" };
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 }; // for sorting: Alta first

// Pending "Alta" tasks show on "Hoy" this many days before they are due
const HIGH_PRIORITY_DAYS_AHEAD = 3;

// What was typed last in the form, so adding several tasks for the same
// subject, day or priority is quick. Only lives while the app is open.
const draft = { subject: "", due: "", priority: "medium" };

// Which task is expanded for editing (only one at a time, like the editor)
let openTaskId = null;

// ---------- Small helpers ----------

// Days from today to the date: 0 = today, 1 = tomorrow, -2 = two days ago
function daysUntil(dateString) {
  const msPerDay = 24 * 60 * 60 * 1000;
  // Math.round absorbs the hour lost or gained on daylight-saving days
  return Math.round((parseDate(dateString) - parseDate(getTodayString())) / msPerDay);
}

function formatShortDate(dateString) {
  return parseDate(dateString).toLocaleDateString("es-GT", SHORT_DATE);
}

// Old tasks may not have a priority yet: treat them as "medium"
function getPriority(task) {
  return PRIORITIES[task.priority] ? task.priority : "medium";
}

// Text and style for the due date, e.g. { text: "Vence mañana", tone: "" }
function describeDue(task) {
  if (!task.due) {
    return { text: "Sin fecha", tone: "" };
  }
  const days = daysUntil(task.due);
  if (days < -1) return { text: `Atrasada ${-days} días`, tone: "is-late" };
  if (days === -1) return { text: "Atrasada 1 día", tone: "is-late" };
  if (days === 0) return { text: "Vence hoy", tone: "is-today" };
  if (days === 1) return { text: "Vence mañana", tone: "" };
  return { text: `Vence ${formatShortDate(task.due)}`, tone: "" };
}

function describeDone(task) {
  return task.doneDate === getTodayString() ? "Hecha hoy" : `Hecha ${formatShortDate(task.doneDate)}`;
}

// Soonest first; same date -> Alta, Media, Baja; tasks without a date go last
function byDueDate(a, b) {
  if (a.due !== b.due) {
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due.localeCompare(b.due);
  }
  return PRIORITY_RANK[getPriority(a)] - PRIORITY_RANK[getPriority(b)];
}

// ---------- Used by "Hoy" ----------

// Pending tasks that are due today or late
export function getUrgentTasks(section) {
  return section.tasks.filter((task) => !task.done && task.due && daysUntil(task.due) <= 0);
}

// What "Hoy" shows: urgent tasks, "Alta" tasks due in the next few days,
// plus the ones finished today (so they can be undone)
export function getTasksForToday(section) {
  const today = getTodayString();
  const pending = section.tasks.filter((task) => {
    if (task.done || !task.due) {
      return false;
    }
    const days = daysUntil(task.due);
    return days <= 0 || (getPriority(task) === "high" && days <= HIGH_PRIORITY_DAYS_AHEAD);
  });
  const doneToday = section.tasks.filter((task) => task.done && task.doneDate === today);
  return [...pending.sort(byDueDate), ...doneToday];
}

// ---------- One task ----------

function createTaskCheckbox(task, actions) {
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "check-input";
  checkbox.checked = task.done;
  checkbox.addEventListener("change", () => {
    task.done = checkbox.checked;
    task.doneDate = checkbox.checked ? getTodayString() : null;
    actions.save();
    // Its own flash key, so finishing a task never plays the "day complete" wave
    actions.render({ taskCheckedId: checkbox.checked ? task.id : null });
  });
  return checkbox;
}

// Name, meta line (subject · due date · priority) and the first line of the description
function createTaskText(task) {
  const text = document.createElement("span");
  text.className = "task-text";

  const name = document.createElement("span");
  name.className = "check-name";
  name.textContent = task.name;

  const meta = document.createElement("span");
  meta.className = "task-meta";
  const parts = task.subject ? [task.subject] : [];
  if (task.done) {
    parts.push(describeDone(task));
  } else {
    const due = describeDue(task);
    parts.push(due.text);
    if (due.tone) {
      meta.classList.add(due.tone);
    }
  }
  meta.textContent = parts.join(" · ");

  // Priority: "Alta" gets a small red tag, "Baja" a gray word, "Media" nothing
  const priority = getPriority(task);
  if (!task.done && priority === "high") {
    const tag = document.createElement("span");
    tag.className = "priority-tag";
    tag.textContent = PRIORITIES.high;
    meta.appendChild(tag);
  } else if (!task.done && priority === "low") {
    const low = document.createElement("span");
    low.className = "priority-low";
    low.textContent = ` · ${PRIORITIES.low}`;
    meta.appendChild(low);
  }

  text.append(name, meta);

  const firstLine = (task.description || "").split("\n")[0].trim();
  if (firstLine !== "") {
    const description = document.createElement("span");
    description.className = "task-description";
    description.textContent = firstLine;
    text.appendChild(description);
  }
  return text;
}

// A row with a round checkbox, the task name and its details.
// canEdit: on the Tareas tab — the text opens the editor and there is a trash button.
//          On "Hoy" (false) tapping anywhere on the row checks it, as before.
export function createTaskRow(task, section, actions, canEdit) {
  const row = document.createElement("li");
  row.className = "row task-row";
  if (task.done) {
    row.classList.add("is-done");
  }

  const line = document.createElement("div");
  line.className = "task-line";

  const check = document.createElement("label");
  check.className = "check";
  if (actions.flash.taskCheckedId === task.id) {
    check.classList.add("just-checked");
  }
  const checkbox = createTaskCheckbox(task, actions);
  const text = createTaskText(task);

  if (!canEdit) {
    check.append(checkbox, text);
    line.appendChild(check);
    row.appendChild(line);
    return row;
  }

  // Tareas tab: the checkbox alone checks; the text opens the editor
  const isOpen = task.id === openTaskId;
  check.classList.add("task-check");
  checkbox.setAttribute("aria-label", task.name);
  check.appendChild(checkbox);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "task-toggle";
  toggle.setAttribute("aria-expanded", String(isOpen));
  toggle.appendChild(text);
  toggle.addEventListener("click", () => {
    openTaskId = isOpen ? null : task.id;
    actions.render({ expandedId: openTaskId });
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "icon-button";
  remove.setAttribute("aria-label", `Borrar tarea ${task.name}`);
  remove.title = "Borrar tarea";
  remove.appendChild(createIcon("trash", 18));
  remove.addEventListener("click", () => {
    if (!confirm(`¿Borrar la tarea "${task.name}"?`)) {
      return;
    }
    section.tasks = section.tasks.filter((t) => t.id !== task.id);
    actions.save();
    actions.render();
  });

  line.append(check, toggle, remove);
  row.appendChild(line);

  if (isOpen) {
    row.appendChild(createTaskEditor(task, text.querySelector(".check-name"), actions));
  }
  return row;
}

// ---------- Editing a task ----------

// A dropdown with Alta / Media / Baja
function createPrioritySelect(value) {
  const select = document.createElement("select");
  select.className = "type-select";
  for (const [key, label] of Object.entries(PRIORITIES)) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = label;
    option.selected = key === value;
    select.appendChild(option);
  }
  return select;
}

// A caption above a control, e.g. "Materia" + its input
function createEditorField(caption, control, isWide = false) {
  const field = document.createElement("label");
  field.className = "field";
  if (isWide) {
    field.classList.add("field-wide");
  }
  const text = document.createElement("span");
  text.className = "field-label";
  text.textContent = caption;
  field.append(text, control);
  return field;
}

function createEditorInput(type, value) {
  const input = document.createElement("input");
  input.type = type;
  input.className = "name-input";
  input.value = value;
  return input;
}

// The expanded part of a row. Saves on every keystroke without redrawing
// (that would lose the cursor); the row is redrawn when it is closed.
// nameText: the name shown in the row, updated while typing
function createTaskEditor(task, nameText, actions) {
  const editor = document.createElement("div");
  editor.className = "task-editor";
  if (actions.flash.expandedId === task.id) {
    editor.classList.add("is-entering");
  }

  const nameInput = createEditorInput("text", task.name);
  nameInput.addEventListener("input", () => {
    task.name = nameInput.value.trim() === "" ? "Sin nombre" : nameInput.value;
    nameText.textContent = task.name;
    actions.save();
  });

  const subjectInput = createEditorInput("text", task.subject);
  subjectInput.placeholder = "Opcional";
  subjectInput.addEventListener("input", () => {
    task.subject = subjectInput.value.trim();
    actions.save();
  });

  const dateInput = createEditorInput("date", task.due);
  dateInput.addEventListener("input", () => {
    task.due = dateInput.value; // "" when the date is cleared
    actions.save();
  });

  const prioritySelect = createPrioritySelect(getPriority(task));
  prioritySelect.addEventListener("change", () => {
    task.priority = prioritySelect.value;
    actions.save();
  });

  const descriptionInput = document.createElement("textarea");
  descriptionInput.className = "name-input task-description-input";
  descriptionInput.rows = 4;
  descriptionInput.placeholder = "Instrucciones, páginas, links…";
  descriptionInput.value = task.description || "";
  descriptionInput.addEventListener("input", () => {
    task.description = descriptionInput.value;
    actions.save();
  });

  const close = document.createElement("button");
  close.type = "button";
  close.className = "button-secondary";
  close.textContent = "Listo";
  close.addEventListener("click", () => {
    openTaskId = null;
    actions.render();
  });

  const footer = document.createElement("div");
  footer.className = "task-editor-footer";
  footer.appendChild(close);

  editor.append(
    createEditorField("Nombre", nameInput, true),
    createEditorField("Materia", subjectInput),
    createEditorField("Fecha de entrega", dateInput),
    createEditorField("Prioridad", prioritySelect),
    createEditorField("Descripción", descriptionInput, true),
    footer
  );
  return editor;
}

// ---------- Form to add a task ----------

function createAddForm(section, actions) {
  const form = document.createElement("form");
  form.className = "task-form";

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "name-input";
  nameInput.placeholder = "Nueva tarea";
  nameInput.setAttribute("aria-label", "Nombre de la tarea");
  nameInput.dataset.focusId = `new-task-${section.id}`; // app.js puts the cursor back here

  const subjectInput = document.createElement("input");
  subjectInput.type = "text";
  subjectInput.className = "name-input task-subject";
  subjectInput.placeholder = "Materia";
  subjectInput.setAttribute("aria-label", "Materia");
  subjectInput.value = draft.subject;

  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.className = "name-input task-date";
  dateInput.setAttribute("aria-label", "Fecha de entrega");
  dateInput.value = draft.due;

  const prioritySelect = createPrioritySelect(draft.priority);
  prioritySelect.setAttribute("aria-label", "Prioridad");

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "button-secondary";
  submit.textContent = "Agregar";

  // "submit" also runs when pressing Enter inside any of the inputs
  form.addEventListener("submit", (event) => {
    event.preventDefault(); // a form would reload the page otherwise
    const name = nameInput.value.trim();
    if (name === "") {
      nameInput.focus();
      return;
    }
    draft.subject = subjectInput.value.trim();
    draft.due = dateInput.value; // "" when no date was picked
    draft.priority = prioritySelect.value;
    section.tasks.push(makeTask(name, draft.subject, draft.due, draft.priority));
    actions.save();
    actions.render({ focusId: nameInput.dataset.focusId });
  });

  form.append(nameInput, subjectInput, dateInput, prioritySelect, submit);
  return form;
}

// ---------- The panel on the section's tab ----------

export function createTasksPanel(section, actions) {
  const panel = document.createElement("section");
  panel.className = "panel panel-section tasks-panel";

  const pending = section.tasks.filter((task) => !task.done).sort(byDueDate);
  // Newest first; done tasks are removed a week later (see dayReset.js)
  const done = section.tasks
    .filter((task) => task.done)
    .sort((a, b) => b.doneDate.localeCompare(a.doneDate));

  const head = document.createElement("div");
  head.className = "panel-head";

  const title = document.createElement("h2");
  title.className = "panel-title";
  title.textContent = "Por entregar";

  const count = document.createElement("span");
  count.className = "panel-count";
  count.textContent = String(pending.length);

  head.append(title, count);
  panel.append(head, createAddForm(section, actions));

  if (pending.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note task-empty";
    empty.textContent = "No hay tareas pendientes.";
    panel.appendChild(empty);
  } else {
    const list = document.createElement("ul");
    list.className = "rows rows-detail";
    for (const task of pending) {
      list.appendChild(createTaskRow(task, section, actions, true));
    }
    panel.appendChild(list);
  }

  if (done.length > 0) {
    const label = document.createElement("p");
    label.className = "task-group-label";
    label.textContent = "Hechas esta semana";

    const list = document.createElement("ul");
    list.className = "rows rows-detail";
    for (const task of done) {
      list.appendChild(createTaskRow(task, section, actions, true));
    }
    panel.append(label, list);
  }

  return panel;
}
