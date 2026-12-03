// editView.js — create, rename, reorder and delete sections, activities and fields

import {
  makeSection, makeActivity, makeField, makeLink, makeRoutine, EXERCISE_FIELDS,
  exportDataText, parseImportedData, getTodayString,
} from "./storage.js";
import { findBasics } from "./dayScore.js";
import { SECTION_ICONS, SECTION_COLORS, getSectionColor, createIcon } from "./icons.js";
import {
  createSectionIcon, getSafeUrl, getWorkout,
  MAX_POINTS_LIMIT, getMaxPoints, getPoints, setPoints,
} from "./components.js";

// Which section is expanded in the editor (only one at a time)
let openSectionId = null;

// Lets other screens open the editor directly on one section
export function setOpenSection(sectionId) {
  openSectionId = sectionId;
}

// ---------- Small helpers ----------

// Swaps an item with its neighbour. delta: -1 = up, +1 = down
function moveItem(list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) {
    return;
  }
  const item = list[index];
  list[index] = list[target];
  list[target] = item;
}

// A small square button with an icon (up, down, trash, …)
function createIconButton(iconKey, label, onClick, disabled = false) {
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

// A text button with a "+" icon
function createAddButton(text, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "add-button";
  button.append(createIcon("plus", 16), text);
  button.addEventListener("click", onClick);
  return button;
}

// A text input that saves while you type (without redrawing, to keep the cursor)
function createNameInput(value, placeholder, focusId, onType) {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "name-input";
  input.value = value;
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  input.dataset.focusId = focusId; // lets app.js focus a just-created item
  input.addEventListener("input", () => onType(input.value));
  return input;
}

// Removes today's points/checks and values of activities that no longer exist.
// store: data.today for activities (points), today's workout for exercises (done)
function forgetActivity(store, activityId) {
  if (store.points) {
    delete store.points[activityId];
  }
  if (store.done) {
    delete store.done[activityId];
  }
  delete store.values[activityId];
}

// ---------- The screen ----------

export function renderEditView(container, data, actions) {
  container.innerHTML = "";

  const head = document.createElement("header");
  head.className = "page-head";

  const title = document.createElement("h1");
  title.className = "page-title";
  title.textContent = "Editar secciones";

  const sub = document.createElement("p");
  sub.className = "page-sub";
  sub.textContent = "Abre una sección para cambiar su nombre, ícono, color, recursos, rutinas o actividades.";

  head.append(title, sub);
  container.appendChild(head);

  const list = document.createElement("div");
  list.className = "editor-list";

  data.sections.forEach((section, index) => {
    list.appendChild(createSectionEditor(section, index, data, actions));
  });
  container.appendChild(list);

  container.appendChild(
    createAddButton("Nueva sección", () => {
      const usedColors = data.sections.map((s) => s.color);
      const freeColor = Object.keys(SECTION_COLORS).find((key) => !usedColors.includes(key)) || "blue";
      const section = makeSection("Nueva sección", "star", freeColor);
      data.sections.push(section);
      openSectionId = section.id;
      actions.save();
      actions.render({ focusId: section.id, expandedId: section.id });
    })
  );

  container.appendChild(createBackupPanel(data, actions));
  container.appendChild(createSaveBar(actions));
}

// ---------- Backup: export / import a .json file ----------

// Each device (laptop, phone) keeps its own data. This panel moves it between them.
function createBackupPanel(data, actions) {
  const panel = document.createElement("section");
  panel.className = "panel backup-panel";

  const title = document.createElement("h2");
  title.className = "panel-title";
  title.textContent = "Copia de seguridad";

  const note = document.createElement("p");
  note.className = "backup-note";
  note.textContent =
    "Cada dispositivo guarda sus propios datos. Para pasarlos al otro, exporta un archivo aquí e impórtalo allá.";

  const exportButton = document.createElement("button");
  exportButton.type = "button";
  exportButton.className = "button-secondary backup-button";
  exportButton.append(createIcon("download", 16), "Exportar datos");
  exportButton.addEventListener("click", () => downloadBackup(data));

  // The file picker stays hidden; the "Importar" button opens it
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.hidden = true;
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = ""; // so choosing the same file again still works
    if (!file) {
      return;
    }
    let imported;
    try {
      imported = parseImportedData(await file.text());
    } catch (error) {
      alert(error.message);
      return;
    }
    const ok = confirm(
      `¿Reemplazar todos los datos de este dispositivo con "${file.name}"? Lo que hay ahora aquí se perderá.`
    );
    if (ok) {
      actions.importData(imported);
    }
  });

  const importButton = document.createElement("button");
  importButton.type = "button";
  importButton.className = "button-secondary backup-button";
  importButton.append(createIcon("upload", 16), "Importar datos");
  importButton.addEventListener("click", () => fileInput.click());

  const buttons = document.createElement("div");
  buttons.className = "backup-buttons";
  buttons.append(exportButton, importButton, fileInput);

  panel.append(title, note, buttons);
  return panel;
}

// Downloads all the data as "daily-tracker-2026-10-21.json".
// A Blob is a file made in memory; the temporary link lets the browser save it.
function downloadBackup(data) {
  const blob = new Blob([exportDataText(data)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `daily-tracker-${getTodayString()}.json`;
  link.click();
  // Free the memory a moment later (right away can cancel the download in some browsers)
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// A bar fixed at the bottom of the editor with "Guardar cambios".
// Every change is already saved while typing; the button confirms it
// and closes the open section.
function createSaveBar(actions) {
  const bar = document.createElement("div");
  bar.className = "save-bar";

  const status = document.createElement("p");
  status.className = "save-status";
  status.setAttribute("aria-live", "polite"); // screen readers announce "Cambios guardados"
  if (actions.flash.savedAt) {
    status.textContent = `Cambios guardados · ${actions.flash.savedAt}`;
    status.classList.add("is-saved");
  } else {
    status.textContent = "Todo se guarda mientras escribes.";
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "save-button";
  button.textContent = "Guardar cambios";
  button.addEventListener("click", () => {
    actions.save();
    openSectionId = null;
    const time = new Date().toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit", hour12: false });
    actions.render({ savedAt: time });
  });

  bar.append(status, button);
  return bar;
}

// ---------- One section ----------

function createSectionEditor(section, index, data, actions) {
  const isOpen = section.id === openSectionId;

  const panel = document.createElement("section");
  panel.className = "panel panel-section editor-section";
  panel.style.setProperty("--section", getSectionColor(section));

  // Header row: icon + name + count, then move buttons. Click to open/close.
  const header = document.createElement("div");
  header.className = "editor-header";

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "editor-toggle";
  toggle.setAttribute("aria-expanded", String(isOpen));

  const chevron = createIcon("chevron", 16);
  chevron.classList.add("editor-chevron");

  const name = document.createElement("span");
  name.className = "editor-name";
  name.textContent = section.name;

  const count = document.createElement("span");
  count.className = "editor-count";
  const activityCount = section.activities.length;
  count.textContent = activityCount === 1 ? "1 actividad" : `${activityCount} actividades`;

  toggle.append(chevron, createSectionIcon(section), name, count);
  toggle.addEventListener("click", () => {
    openSectionId = isOpen ? null : section.id;
    actions.render({ expandedId: openSectionId });
  });

  const sections = data.sections;
  header.append(
    toggle,
    createIconButton("up", "Subir sección", () => {
      moveItem(sections, index, -1);
      actions.save();
      actions.render();
    }, index === 0),
    createIconButton("down", "Bajar sección", () => {
      moveItem(sections, index, 1);
      actions.save();
      actions.render();
    }, index === sections.length - 1)
  );
  panel.appendChild(header);

  if (!isOpen) {
    return panel;
  }

  // ----- Expanded body -----
  const body = document.createElement("div");
  body.className = "editor-body";
  if (actions.flash.expandedId === section.id) {
    body.classList.add("is-entering");
  }

  // Name
  body.appendChild(createLabel("Nombre"));
  const nameInput = createNameInput(section.name, "Nombre de la sección", section.id, (value) => {
    section.name = value.trim() === "" ? "Sin nombre" : value;
    name.textContent = section.name;
    actions.save();
    actions.refreshNav(); // the sidebar shows the new name right away
  });
  nameInput.classList.add("name-input-large");
  body.appendChild(nameInput);

  // Icon picker
  body.appendChild(createLabel("Ícono"));
  const icons = document.createElement("div");
  icons.className = "picker";
  for (const [key, icon] of Object.entries(SECTION_ICONS)) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "picker-option";
    option.setAttribute("aria-label", icon.label);
    option.setAttribute("aria-pressed", String(section.icon === key));
    option.title = icon.label;
    option.appendChild(createIcon(key, 20));
    option.addEventListener("click", () => {
      section.icon = key;
      actions.save();
      actions.render();
    });
    icons.appendChild(option);
  }
  body.appendChild(icons);

  // Color picker
  body.appendChild(createLabel("Color"));
  const colors = document.createElement("div");
  colors.className = "picker";
  for (const [key, color] of Object.entries(SECTION_COLORS)) {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = "swatch";
    swatch.style.setProperty("--swatch", color.hex);
    swatch.setAttribute("aria-label", color.label);
    swatch.setAttribute("aria-pressed", String(section.color === key));
    swatch.title = color.label;
    swatch.addEventListener("click", () => {
      section.color = key;
      actions.save();
      actions.render();
    });
    colors.appendChild(swatch);
  }
  body.appendChild(colors);

  // What this section counts for (only for extras, when there is a "Básicos" section)
  const basics = section.isBasics ? null : findBasics(sections);
  if (basics) {
    body.appendChild(createLabel("Cuenta como"));
    body.appendChild(createBasicPicker(section, basics, "Al hacer una", "1 punto extra", actions));
  }

  // Resource links (GitHub, LeetCode…)
  if (!Array.isArray(section.links)) {
    section.links = [];
  }
  body.appendChild(createLabel("Recursos"));
  const linkList = document.createElement("ul");
  linkList.className = "editor-links";
  section.links.forEach((link, linkIndex) => {
    linkList.appendChild(createLinkEditor(link, linkIndex, section, actions));
  });
  body.appendChild(linkList);

  body.appendChild(
    createAddButton("Recurso", () => {
      const link = makeLink("", "");
      section.links.push(link);
      actions.save();
      actions.render({ focusId: link.id });
    })
  );

  // Routines (Push / Pull / Legs…), each with its own exercises
  if (!Array.isArray(section.routines)) {
    section.routines = [];
  }
  body.appendChild(createLabel("Rutinas"));
  const routineList = document.createElement("ul");
  routineList.className = "editor-activities";
  section.routines.forEach((routine, routineIndex) => {
    routineList.appendChild(createRoutineEditor(routine, routineIndex, section, data, actions));
  });
  body.appendChild(routineList);

  body.appendChild(
    createAddButton("Rutina", () => {
      const routine = makeRoutine("Nueva rutina");
      section.routines.push(routine);
      actions.save();
      actions.render({ focusId: routine.id });
    })
  );

  // Activities
  body.appendChild(createLabel("Actividades"));
  const activityList = document.createElement("ul");
  activityList.className = "editor-activities";
  section.activities.forEach((activity, activityIndex) => {
    activityList.appendChild(
      createActivityEditor(activity, activityIndex, section.activities, data.today, actions, "actividad", basics)
    );
  });
  body.appendChild(activityList);

  body.appendChild(
    createAddButton("Agregar actividad", () => {
      const activity = makeActivity("Nueva actividad");
      section.activities.push(activity);
      actions.save();
      actions.render({ focusId: activity.id });
    })
  );

  // Delete section
  const danger = document.createElement("div");
  danger.className = "editor-danger";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "danger-button";
  remove.append(createIcon("trash", 16), "Borrar sección");
  remove.addEventListener("click", () => {
    let message = `¿Borrar "${section.name}" y sus ${section.activities.length} actividades?`;
    if (section.type === "tasks") {
      message += " También se borran sus tareas.";
    }
    if (section.routines && section.routines.length > 0) {
      message += ` También se borran sus ${section.routines.length} rutinas.`;
    }
    message += " El historial de días pasados no se pierde.";
    if (!confirm(message)) {
      return;
    }
    for (const activity of section.activities) {
      forgetActivity(data.today, activity.id);
    }
    if (data.today.workouts) {
      delete data.today.workouts[section.id];
    }
    data.sections.splice(index, 1);
    openSectionId = null;
    actions.save();
    actions.render();
  });
  danger.appendChild(remove);
  body.appendChild(danger);

  panel.appendChild(body);
  return panel;
}

function createLabel(text) {
  const label = document.createElement("p");
  label.className = "editor-label";
  label.textContent = text;
  return label;
}

// ---------- One resource link ----------

function createLinkEditor(link, index, section, actions) {
  const row = document.createElement("li");
  row.className = "editor-link";

  const labelInput = createNameInput(link.label, "Nombre (ej. LeetCode)", link.id, (value) => {
    link.label = value.trim();
    actions.save();
  });

  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.className = "name-input editor-link-url";
  urlInput.value = link.url;
  urlInput.placeholder = "https://…";
  urlInput.setAttribute("aria-label", "Dirección del link");

  // A link that can't be used is not shown in the section and its input turns red
  const markIfInvalid = () => {
    const isInvalid = urlInput.value.trim() !== "" && getSafeUrl(urlInput.value) === null;
    urlInput.classList.toggle("is-invalid", isInvalid);
  };
  markIfInvalid();

  urlInput.addEventListener("input", () => {
    link.url = urlInput.value.trim();
    markIfInvalid();
    actions.save();
  });

  const remove = createIconButton("trash", "Borrar recurso", () => {
    const name = link.label || link.url || "este recurso";
    if (!confirm(`¿Borrar "${name}"?`)) {
      return;
    }
    section.links.splice(index, 1);
    actions.save();
    actions.render();
  });

  row.append(labelInput, urlInput, remove);
  return row;
}

// ---------- One routine ----------

function createRoutineEditor(routine, index, section, data, actions) {
  const item = document.createElement("li");
  item.className = "editor-activity editor-routine";

  const row = document.createElement("div");
  row.className = "editor-row";

  const nameInput = createNameInput(routine.name, "Nombre de la rutina", routine.id, (value) => {
    routine.name = value.trim() === "" ? "Sin nombre" : value;
    actions.save();
  });
  nameInput.classList.add("editor-routine-name");

  const routines = section.routines;
  row.append(
    nameInput,
    createIconButton("up", "Subir rutina", () => {
      moveItem(routines, index, -1);
      actions.save();
      actions.render();
    }, index === 0),
    createIconButton("down", "Bajar rutina", () => {
      moveItem(routines, index, 1);
      actions.save();
      actions.render();
    }, index === routines.length - 1),
    createIconButton("trash", "Borrar rutina", () => {
      const count = routine.exercises.length;
      if (!confirm(`¿Borrar la rutina "${routine.name}" y sus ${count} ejercicios? El historial no se pierde.`)) {
        return;
      }
      // If it was today's routine, today goes back to "no routine chosen"
      const workout = getWorkout(data.today, section);
      if (workout.routineId === routine.id) {
        workout.routineId = null;
        workout.done = {};
        workout.values = {};
      }
      routines.splice(index, 1);
      actions.save();
      actions.render();
    })
  );
  item.appendChild(row);

  // Its exercises: same editor as activities, saved in today's workout
  const exerciseList = document.createElement("ul");
  exerciseList.className = "editor-activities editor-exercises";
  routine.exercises.forEach((exercise, exerciseIndex) => {
    exerciseList.appendChild(
      createActivityEditor(exercise, exerciseIndex, routine.exercises, getWorkout(data.today, section), actions, "ejercicio")
    );
  });
  item.appendChild(exerciseList);

  item.appendChild(
    createAddButton("Ejercicio", () => {
      // Every new exercise starts with Series, Reps and Peso (kg)
      const exercise = makeActivity("Nuevo ejercicio", EXERCISE_FIELDS);
      routine.exercises.push(exercise);
      actions.save();
      actions.render({ focusId: exercise.id });
    })
  );
  return item;
}

// ---------- One activity (or exercise of a routine) ----------

// list:  the array it belongs to (section.activities or routine.exercises)
// store: where today's checks/values live (data.today, or today's workout for exercises)
// noun:  "actividad" or "ejercicio", for the button labels and messages
// basics: the "Básicos" section when this activity is an extra, or null
function createActivityEditor(activity, index, list, store, actions, noun = "actividad", basics = null) {
  const item = document.createElement("li");
  item.className = "editor-activity";

  const row = document.createElement("div");
  row.className = "editor-row";

  const article = noun === "actividad" ? "la" : "el";
  const placeholder = noun === "actividad" ? "Nombre de la actividad" : "Nombre del ejercicio";
  const nameInput = createNameInput(activity.name, placeholder, activity.id, (value) => {
    activity.name = value.trim() === "" ? "Sin nombre" : value;
    actions.save();
  });

  row.append(
    nameInput,
    createIconButton("up", `Subir ${noun}`, () => {
      moveItem(list, index, -1);
      actions.save();
      actions.render();
    }, index === 0),
    createIconButton("down", `Bajar ${noun}`, () => {
      moveItem(list, index, 1);
      actions.save();
      actions.render();
    }, index === list.length - 1),
    createIconButton("trash", `Borrar ${noun}`, () => {
      if (!confirm(`¿Borrar ${article} ${noun} "${activity.name}"?`)) {
        return;
      }
      forgetActivity(store, activity.id);
      list.splice(index, 1);
      actions.save();
      actions.render();
    })
  );
  item.appendChild(row);

  // Fields of this activity (km, reps, notes…)
  const fieldList = document.createElement("div");
  fieldList.className = "editor-fields";
  if (noun === "actividad") {
    fieldList.appendChild(createMaxPointsEditor(activity, store, actions));
  }
  if (basics) {
    fieldList.appendChild(createBasicPicker(activity, basics, "Cuenta como", "Igual que su sección", actions));
  }
  activity.fields.forEach((field, fieldIndex) => {
    fieldList.appendChild(createFieldEditor(field, fieldIndex, activity, store, actions));
  });

  fieldList.appendChild(
    createAddButton("Campo", () => {
      const field = makeField("Nuevo campo", "number");
      activity.fields.push(field);
      actions.save();
      actions.render({ focusId: field.id });
    })
  );
  item.appendChild(fieldList);

  return item;
}

// Which basic an extra fills. target: a section or an activity (its basicId, "" = none)
function createBasicPicker(target, basics, captionText, emptyText, actions) {
  const row = document.createElement("label");
  row.className = "editor-field editor-points";

  const caption = document.createElement("span");
  caption.className = "editor-points-label";
  caption.textContent = captionText;

  const select = document.createElement("select");
  select.className = "type-select";
  for (const [id, text] of [["", emptyText], ...basics.activities.map((basic) => [basic.id, `Completa: ${basic.name}`])]) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = text;
    option.selected = id === (target.basicId || "");
    select.appendChild(option);
  }
  select.addEventListener("change", () => {
    target.basicId = select.value;
    actions.save();
  });

  row.append(caption, select);
  return row;
}

// "Puntos máximos": 1 = a plain check, 2–5 = point buttons 0..N on "Hoy"
function createMaxPointsEditor(activity, today, actions) {
  const row = document.createElement("label");
  row.className = "editor-field editor-points";

  const caption = document.createElement("span");
  caption.className = "editor-points-label";
  caption.textContent = "Puntos máximos";

  const select = document.createElement("select");
  select.className = "type-select";
  for (let points = 1; points <= MAX_POINTS_LIMIT; points++) {
    const option = document.createElement("option");
    option.value = String(points);
    option.textContent = points === 1 ? "1 (sí / no)" : `0 a ${points}`;
    option.selected = points === getMaxPoints(activity);
    select.appendChild(option);
  }
  select.addEventListener("change", () => {
    const max = Number(select.value);
    activity.maxPoints = max;
    // Points given today can't be more than the new maximum
    if (getPoints(activity, today) > max) {
      setPoints(activity, today, max);
    }
    actions.save();
  });

  row.append(caption, select);
  return row;
}

// ---------- One field ----------

// store: where today's values live (data.today, or today's workout for exercises)
function createFieldEditor(field, index, activity, store, actions) {
  const row = document.createElement("div");
  row.className = "editor-field";

  const labelInput = createNameInput(field.label, "Nombre del campo", field.id, (value) => {
    field.label = value.trim() === "" ? "Campo" : value;
    actions.save();
  });
  labelInput.classList.add("name-input-small");

  const typeSelect = document.createElement("select");
  typeSelect.className = "type-select";
  typeSelect.setAttribute("aria-label", "Tipo de campo");
  for (const [value, text] of [["number", "Número"], ["text", "Texto"]]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    option.selected = field.type === value;
    typeSelect.appendChild(option);
  }
  typeSelect.addEventListener("change", () => {
    field.type = typeSelect.value;
    // A value typed today may not fit the new type: clear it
    if (store.values[activity.id]) {
      delete store.values[activity.id][field.id];
    }
    actions.save();
  });

  const remove = createIconButton("trash", "Borrar campo", () => {
    if (!confirm(`¿Borrar el campo "${field.label}"?`)) {
      return;
    }
    if (store.values[activity.id]) {
      delete store.values[activity.id][field.id];
    }
    activity.fields.splice(index, 1);
    actions.save();
    actions.render();
  });

  row.append(labelInput, typeSelect, remove);
  return row;
}
