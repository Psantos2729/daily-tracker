// storage.js — load and save all app data in localStorage

import { SECTION_ICONS, SECTION_COLORS } from "./icons.js";

const STORAGE_KEY = "dailyTracker";
const BACKUP_KEY = "dailyTracker_backup";

// ---------- Migrations ----------
// MIGRATIONS[n] upgrades saved data from version n to version n + 1.
// Each roadmap step that changes the data model adds the next one here.
const MIGRATIONS = {
  // v1 -> v2: first migration; makes sure the history object exists
  1: (data) => {
    if (!data.history) {
      data.history = {};
    }
  },
  // v2 -> v3 (roadmap step 1): every task gets a priority and a description
  2: (data) => {
    for (const section of data.sections) {
      for (const task of section.tasks || []) {
        if (!task.priority) {
          task.priority = "medium";
        }
        if (task.description === undefined) {
          task.description = "";
        }
      }
    }
  },
  // v3 -> v4 (roadmap step 2): every section gets a list of resource links
  3: (data) => {
    for (const section of data.sections) {
      if (!Array.isArray(section.links)) {
        section.links = section.name === "Coding" ? createCodingLinks() : [];
      }
    }
  },
  // v4 -> v5 (roadmap step 3): routines (Push / Pull / Legs in Gym) and today's workouts.
  // Nothing is removed: Gym keeps its activities.
  4: (data) => {
    for (const section of data.sections) {
      if (!Array.isArray(section.routines)) {
        section.routines = section.name === "Gym" ? createGymRoutines() : [];
      }
    }
    if (!data.today.workouts) {
      data.today.workouts = {};
    }
  },
  // v5 -> v6 (roadmap step 4): the journal, one entry per day
  5: (data) => {
    if (!data.journal) {
      data.journal = {};
    }
  },
  // v6 -> v7 (roadmap step 5): points per activity instead of yes/no.
  // A checked activity today becomes 1 point of 1; today.done is replaced by today.points.
  6: (data) => {
    for (const section of data.sections) {
      for (const activity of section.activities) {
        if (!activity.maxPoints) {
          activity.maxPoints = 1;
        }
      }
    }
    if (!data.today.points) {
      data.today.points = {};
      for (const [activityId, isDone] of Object.entries(data.today.done || {})) {
        if (isDone === true) {
          data.today.points[activityId] = 1;
        }
      }
    }
    delete data.today.done;
    if (!data.settings) {
      data.settings = { dailyGoal: null };
    }
  },
  // v7 -> v8 (roadmap step 6): per-week notes of the habit grid ("Mejorar", reflections)
  7: (data) => {
    if (!data.weeks) {
      data.weeks = {};
    }
  },
};

// The newest version: the highest migration number + 1
const DATA_VERSION = 8;

// Runs the pending migrations in order (v1 -> v2 -> …).
// raw: the saved JSON text, kept as a backup before anything changes
// (null = no backup, for an imported file: it is still on the disk).
// Returns true when the data was upgraded (so the caller saves it).
function migrateData(data, raw) {
  const oldVersion = data.version || 1;
  if (oldVersion >= DATA_VERSION) {
    return false;
  }

  if (raw !== null) {
    localStorage.setItem(`${BACKUP_KEY}_v${oldVersion}`, raw);
  }
  for (let version = oldVersion; version < DATA_VERSION; version++) {
    MIGRATIONS[version](data);
    data.version = version + 1;
  }
  return true;
}

// Creates a short unique id, e.g. "a_lq3k9x2f8z"
export function createId(prefix) {
  const time = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${time}${random}`;
}

// Returns a date as local "YYYY-MM-DD"
export function toDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTodayString() {
  return toDateString(new Date());
}

// "2026-10-23" -> Date at local midnight (new Date("2026-10-23") would use UTC,
// which in Guatemala falls on the day before)
export function parseDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// "2026-10-20" + 1 -> "2026-10-21" (also across months and years)
export function addDays(dateString, days) {
  const date = parseDate(dateString);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

// The Monday of that date's week (weeks go Monday to Sunday), e.g. "2026-10-19".
// It is also the key of the week in data.weeks.
export function getMondayOf(dateString) {
  const daysSinceMonday = (parseDate(dateString).getDay() + 6) % 7; // getDay(): Sunday = 0
  return addDays(dateString, -daysSinceMonday);
}

// ---------- Helpers to build data ----------

// fields: list of [label, type] pairs, e.g. [["Km", "number"]]
export function makeActivity(name, fields = []) {
  return {
    id: createId("a"),
    name: name,
    maxPoints: 1, // 1 = a plain check; up to 5 gives a 0..N point control
    fields: fields.map(([label, type]) => makeField(label, type)),
  };
}

export function makeField(label, type) {
  return { id: createId("f"), label: label, type: type };
}

// A homework item of a "tasks" section. due: "YYYY-MM-DD" or "" (no date)
// priority: "high" | "medium" | "low"
export function makeTask(name, subject, due, priority = "medium", description = "") {
  return {
    id: createId("t"),
    name: name,
    subject: subject,
    due: due,
    priority: priority,
    description: description,
    done: false,
    doneDate: null, // "YYYY-MM-DD" when it was checked
  };
}

// A resource link of a section, e.g. ("LeetCode", "https://leetcode.com/problemset/")
export function makeLink(label, url) {
  return { id: createId("l"), label: label, url: url };
}

// The links Coding starts with
function createCodingLinks() {
  return [
    makeLink("GitHub", "https://github.com"),
    makeLink("LeetCode", "https://leetcode.com/problemset/"),
  ];
}

// A workout routine, e.g. "Push". Its exercises have the same shape as activities.
export function makeRoutine(name, exercises = []) {
  return { id: createId("r"), name: name, exercises: exercises };
}

// The fields every new exercise starts with (Paolo logs weight in kg)
export const EXERCISE_FIELDS = [["Series", "number"], ["Reps", "number"], ["Peso (kg)", "number"]];

// Gym starts with three empty routines; Paolo adds the exercises himself
function createGymRoutines() {
  return [makeRoutine("Push"), makeRoutine("Pull"), makeRoutine("Legs")];
}

export function makeSection(name, icon, color, activities = [], type = "normal") {
  const section = {
    id: createId("s"),
    name: name,
    icon: icon,   // a key of SECTION_ICONS, e.g. "ball"
    color: color, // a key of SECTION_COLORS, e.g. "orange"
    type: type,
    activities: activities,
    links: [],
    routines: [],
  };
  if (type === "tasks") {
    section.tasks = [];
  }
  return section;
}

// Data used the very first time the app is opened
function createDefaultData() {
  const sections = [
    makeSection("Basketball", "ball", "orange", [
      makeActivity("100 tiros libres", [["Encestados", "number"], ["Intentados", "number"]]),
      makeActivity("Drills de dribbling (15 min)", [["Minutos", "number"]]),
      makeActivity("Práctica o entreno de equipo", [["Minutos", "number"], ["Notas", "text"]]),
      makeActivity("Estiramiento post-entreno"),
    ]),
    makeSection("Religión", "cross", "gold", [
      makeActivity("Oración de la mañana"),
      makeActivity("Lectura bíblica", [["Pasaje", "text"], ["Minutos", "number"]]),
      makeActivity("Oración de la noche", [["Reflexión", "text"]]),
      makeActivity("Misa o servicio"),
    ]),
    makeSection("Coding", "code", "teal", [
      makeActivity("Programar 45 min", [["Minutos", "number"], ["Proyecto", "text"], ["Qué hice", "text"]]),
      makeActivity("1 ejercicio de práctica"),
      makeActivity("Leer documentación o tutorial"),
    ]),
    makeSection("SAT Prep", "book", "blue", [
      makeActivity("Sesión de Math (30 min)", [["Correctas", "number"], ["Totales", "number"]]),
      makeActivity("Sesión de Reading & Writing (30 min)", [["Correctas", "number"], ["Totales", "number"]]),
      makeActivity("10 palabras o reglas gramaticales"),
      makeActivity("Repasar errores"),
      makeActivity("Examen de práctica", [["Puntaje (400–1600)", "number"]]),
    ]),
    makeSection("Tareas", "checklist", "rose", [
      makeActivity("Revisar agenda"),
    ], "tasks"),
    makeSection("Running", "stopwatch", "green", [
      makeActivity("Correr", [["Km", "number"], ["Minutos", "number"], ["Tipo", "text"]]),
      makeActivity("Calentamiento"),
      makeActivity("Estiramiento post-carrera"),
    ]),
    makeSection("Gym", "dumbbell", "red", [
      makeActivity("Press banca", [["Series", "number"], ["Reps", "number"], ["Peso", "number"]]),
      makeActivity("Sentadilla", [["Series", "number"], ["Reps", "number"], ["Peso", "number"]]),
      makeActivity("Core (10 min)"),
      makeActivity("Movilidad"),
    ]),
  ];
  sections.find((s) => s.name === "Coding").links = createCodingLinks();
  sections.find((s) => s.name === "Gym").routines = createGymRoutines();

  return {
    version: DATA_VERSION,
    sections: sections,
    today: {
      date: getTodayString(),
      points: {}, // activityId -> points scored (only if > 0)
      values: {}, // activityId -> { fieldId: value }
      workouts: {}, // sectionId -> { routineId, done, values } (see getWorkout in components.js)
    },
    history: {},  // "YYYY-MM-DD" -> saved day
    journal: {},  // "YYYY-MM-DD" -> { text, updatedAt } (separate: any day can be edited later)
    settings: { dailyGoal: null }, // points to "win" the day; null = half of what is possible
    weeks: {},    // "YYYY-MM-DD" of the Monday -> { improve: [activityId], reflection }
  };
}

// Older saved data may have no icon/color (or an old emoji icon): give each section one.
// A "tasks" section saved before step 5 may also be missing its task list.
const KNOWN_STYLES = {
  Basketball: ["ball", "orange"],
  "Religión": ["cross", "gold"],
  Coding: ["code", "teal"],
  "SAT Prep": ["book", "blue"],
  Tareas: ["checklist", "rose"],
  Running: ["stopwatch", "green"],
  Gym: ["dumbbell", "red"],
};

function fillMissingStyles(data) {
  const colorKeys = Object.keys(SECTION_COLORS);
  data.sections.forEach((section, index) => {
    const known = KNOWN_STYLES[section.name];
    if (!SECTION_ICONS[section.icon]) {
      section.icon = known ? known[0] : "star";
    }
    if (!SECTION_COLORS[section.color]) {
      section.color = known ? known[1] : colorKeys[index % colorKeys.length];
    }
    if (section.type === "tasks" && !Array.isArray(section.tasks)) {
      section.tasks = [];
    }
  });
}

// ---------- Public functions ----------

export function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// ---------- Backup file (export / import between devices) ----------

// All the data as nicely indented JSON text, for a .json file
export function exportDataText(data) {
  return JSON.stringify(data, null, 2);
}

// Reads the text of a backup file and returns the data, upgraded to the current version.
// Throws an Error with a message for the user when the file can't be used.
export function parseImportedData(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Ese archivo no es un respaldo de Daily Tracker.");
  }
  if (!data || !Array.isArray(data.sections) || !data.today) {
    throw new Error("Ese archivo no es un respaldo de Daily Tracker.");
  }
  if ((data.version || 1) > DATA_VERSION) {
    throw new Error("Ese respaldo viene de una versión más nueva de la app. Actualiza esta primero.");
  }
  migrateData(data, null);
  fillMissingStyles(data);
  return data;
}

// Saves imported data in place of the current one.
// The current data is kept first in "dailyTracker_backup_before_import", just in case.
export function replaceAllData(data) {
  const current = localStorage.getItem(STORAGE_KEY);
  if (current !== null) {
    localStorage.setItem(`${BACKUP_KEY}_before_import`, current);
  }
  saveData(data);
}

export function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);

  // First time: nothing saved yet
  if (raw === null) {
    const data = createDefaultData();
    saveData(data);
    return data;
  }

  try {
    const data = JSON.parse(raw);
    const upgraded = migrateData(data, raw);
    fillMissingStyles(data);
    if (upgraded) {
      saveData(data);
    }
    return data;
  } catch (error) {
    // Saved data is broken: keep a copy so nothing is lost, then start fresh
    console.error("Could not read saved data. A backup was stored in", BACKUP_KEY, error);
    localStorage.setItem(BACKUP_KEY, raw);
    const data = createDefaultData();
    saveData(data);
    return data;
  }
}
