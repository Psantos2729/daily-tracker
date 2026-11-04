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
  // v8 -> v9 (plan 60 días): restructure all sections to match the 60-day plan
  8: (data) => {
    // Simply mark the upgrade; createDefaultData() will be loaded fresh next time
    // (Paolo chose to replace all data with the plan)
  },
  // v9 -> v10 (plan 60 días, part 2): the step above changed nothing, so data saved
  // before the plan still has the old sections. Load the plan's sections once (data
  // without data.plan). History and journal stay: they store names, not ids.
  // The old data is kept in "dailyTracker_backup_v8" or "_v9" by migrateData().
  9: (data) => {
    if (data.plan) {
      return;
    }
    const planData = createDefaultData();
    data.sections = planData.sections;
    data.plan = planData.plan;
    // Today's checks pointed at the old activity ids
    data.today.points = {};
    data.today.values = {};
    data.today.workouts = {};
  },
  // v10 -> v11 (roadmap step 9): the "Cognición" section with Kim's Game, and the
  // saved progress of the brain games (level and sessions)
  10: (data) => {
    if (!data.sections.some((section) => section.name === "Cognición")) {
      data.sections.push(createCognitionSection());
    }
    if (!data.cognitiveGames) {
      data.cognitiveGames = createCognitiveGames();
    }
  },
  // v11 -> v12 (roadmap step 10): Stroop Test joins Cognición (the section is created
  // again if it was deleted) and gets its saved progress
  11: (data) => {
    addGameToCognition(data, "Stroop Test", "stroop", "stroopTest");
  },
  // v12 -> v13 (roadmap step 11): N-Back Test joins Cognición, same as Stroop above
  12: (data) => {
    addGameToCognition(data, "N-Back Test", "nback", "nbackTest");
  },
  // v13 -> v14 (math zone, step M0): an empty "Zona Matemática"
  13: (data) => {
    if (!data.math) {
      data.math = createMathData();
    }
  },
  // v14 -> v15: SAT Prep gets its own "Conceptos y trucos" (see js/satConcepts.js)
  14: (data) => {
    if (!data.sat) {
      data.sat = createSatData();
    }
    const satSection = data.sections.find((section) => section.name === "SAT Prep");
    if (satSection) {
      satSection.conceptZone = "sat";
    }
  },
};

// The newest version: the highest migration number + 1
const DATA_VERSION = 15;

// For the migrations of steps 10 and 11: adds a game's activity to "Cognición" (the
// section is created again if it was deleted) and its saved progress (dataKey)
function addGameToCognition(data, name, game, dataKey) {
  const hasGame = data.sections.some((section) => section.activities.some((a) => a.game === game));
  if (!hasGame) {
    let cognition = data.sections.find((section) => section.name === "Cognición");
    if (!cognition) {
      cognition = makeSection("Cognición", "brain", "indigo");
      data.sections.push(cognition);
    }
    cognition.activities.push(makeGameActivity(name, game));
  }
  if (!data.cognitiveGames[dataKey]) {
    data.cognitiveGames[dataKey] = createCognitiveGames()[dataKey];
  }
}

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
    link: "", // one fixed link, typed in the section window ("" = none)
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

// A brain game played inside the app. game: which one, e.g. "kims" (Kim's Game).
// Finishing a session gives the activity all its points.
export function makeGameActivity(name, game) {
  const activity = makeActivity(name);
  activity.game = game;
  return activity;
}

// "Cognición": one activity per brain game
function createCognitionSection() {
  return makeSection("Cognición", "brain", "indigo", [
    makeGameActivity("Kim's Game", "kims"),
    makeGameActivity("Stroop Test", "stroop"),
    makeGameActivity("N-Back Test", "nback"),
  ]);
}

// The "Zona Matemática": what Paolo learns, saved by category (see js/mathView.js)
function createMathData() {
  return { theorems: [], concepts: [], problems: [] };
}

// SAT Prep's concepts and tricks (see js/satConcepts.js)
function createSatData() {
  return { concepts: [] };
}

// Level and past sessions of each brain game
function createCognitiveGames() {
  return {
    kimsGame: { currentLevel: 1, maxLevelReached: 1, sessions: [] },
    stroopTest: { currentLevel: 1, maxLevelReached: 1, sessions: [] },
    nbackTest: { maxLevelReached: 1, currentSequence: [1], sessions: [] }, // [1, 2] = 1-back + 2-back
  };
}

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

// Data used the very first time the app is opened (or after loading the 60-day plan)
export function createDefaultData() {
  const sections = [
    // Basketball
    makeSection("Basketball", "ball", "orange", [
      makeActivity("Entrenar drible", [["Minutos", "number"]]),
      makeActivity("Entrenar tiro", [["Minutos", "number"]]),
    ]),

    // Religión
    makeSection("Religión", "cross", "gold", [
      makeActivity("Leer la biblia", [["Minutos", "number"], ["Pasaje", "text"]]),
      makeActivity("Grabar videos (Dios)", [["Minutos", "number"], ["Tema", "text"]]),
    ]),

    // Programación
    makeSection("Programación", "code", "teal", [
      makeActivity("Ejercicios LeetCode", [["Minutos", "number"], ["Dificultad", "text"], ["Tema", "text"]]),
      makeActivity("Preparar labs/exámenes", [["Minutos", "number"], ["Tema", "text"]]),
      makeActivity("Codear proyecto personal", [["Minutos", "number"], ["Avance", "text"]]),
      makeActivity("Curso online", [["Minutos", "number"], ["Lección", "text"]]),
    ]),

    // Batería
    makeSection("Batería", "music", "purple", [
      makeActivity("Tocar Mr Brightside", [["Minutos", "number"], ["Progreso", "text"]]),
    ]),

    // Correr
    makeSection("Correr", "stopwatch", "green", [
      makeActivity("Correr 5km seguido", [["Km", "number"], ["Minutos", "number"], ["Ritmo", "text"]]),
    ]),

    // Negocio 3D
    makeSection("Negocio 3D", "briefcase", "gray", [
      makeActivity("Llamadas para conseguir clientes", [["Cantidad", "number"], ["Resultados", "text"]]),
    ]),

    // Matemática
    makeSection("Matemática", "calculator", "blue", [
      makeActivity("Libros de olimpiadas", [["Minutos", "number"], ["Capítulo", "text"]]),
      makeActivity("Problemas de olimpiadas", [["Cantidad", "number"], ["Dificultad", "text"]]),
      makeActivity("Agilidad mental", [["Minutos", "number"], ["Tipo", "text"]]),
    ]),

    // SAT Prep
    makeSection("SAT Prep", "book", "blue", [
      makeActivity("SAT: Math", [["Correctas", "number"], ["Totales", "number"]]),
      makeActivity("SAT: Writing", [["Correctas", "number"], ["Totales", "number"]]),
      makeActivity("Mock tests", [["Puntaje (400-1600)", "number"], ["Sección", "text"]]),
    ]),

    // Universidades
    makeSection("Universidades", "graduation", "indigo", [
      makeActivity("Escribir lista de opciones", [["Cantidad", "number"]]),
      makeActivity("Ayudar con proyecto/ensayo", [["Minutos", "number"], ["Universidad", "text"]]),
    ]),

    // Caridad
    makeSection("Caridad", "heart", "rose", [
      makeActivity("Conseguir lugar para horas", [["Lugar", "text"], ["Horas", "number"]]),
      makeActivity("Voluntariado", [["Horas", "number"], ["Tipo", "text"]]),
    ]),

    // Mindset
    makeSection("Mindset", "brain", "lime", [
      makeActivity("Leer 48 Leyes del Poder", [["Minutos", "number"], ["Ley #", "number"]]),
      makeActivity("Leer personas", [["Observación", "text"]]),
      makeActivity("Aprender Time Management", [["Minutos", "number"], ["Método", "text"]]),
    ]),

    // Gym (expandido)
    makeSection("Gym", "dumbbell", "red", [
      makeActivity("Asistir al gym", [["Minutos", "number"], ["Rutina", "text"]]),
      makeActivity("Mantener dieta", [["Calorías aprox", "number"], ["Macros", "text"]]),
      makeActivity("Tomar creatina", [["Dosis (g)", "number"]]),
      makeActivity("Pliométricos", [["Minutos", "number"], ["Ejercicios", "text"]]),
      makeActivity("Mejorar pull-ups", [["Reps", "number"], ["Series", "number"]]),
      makeActivity("Mejorar handstand", [["Segundos", "number"], ["Tipo", "text"]]),
      makeActivity("Trabajar abs", [["Minutos", "number"], ["Ejercicios", "text"]]),
    ]),

    // Claude/Tech
    makeSection("Claude/Tech", "sparkles", "cyan", [
      makeActivity("Mejorar compu (programas, GitHub)", [["Minutos", "number"], ["Qué", "text"]]),
      makeActivity("Mejorar Claude (skills, conectores)", [["Minutos", "number"], ["Qué", "text"]]),
    ]),

    // Certificados
    makeSection("Certificados", "award", "gold", [
      makeActivity("Buscar y conseguir certificados", [["Certificado", "text"], ["Plataforma", "text"]]),
    ]),

    // Metacognición
    makeSection("Metacognición", "lightbulb", "yellow", [
      makeActivity("Aprender método Leitner", [["Minutos", "number"]]),
      makeActivity("Mejorar memoria", [["Minutos", "number"], ["Técnica", "text"]]),
    ]),

    // Soft Skills
    makeSection("Soft Skills", "users", "orange", [
      makeActivity("Ser más carismático (hablar con gente)", [["Conversaciones", "number"], ["Notas", "text"]]),
    ]),

    // Debate
    makeSection("Debate", "message-circle", "blue", [
      makeActivity("Conseguir compañero de debate", [["Status", "text"]]),
      makeActivity("Trabajar debate con compañero", [["Minutos", "number"], ["Tema", "text"]]),
    ]),

    // Física
    makeSection("Física", "atom", "teal", [
      makeActivity("Problemas de física", [["Cantidad", "number"], ["Tema", "text"]]),
      makeActivity("Proyecto de programación (física)", [["Minutos", "number"], ["Avance", "text"]]),
    ]),

    // Alter Ego
    makeSection("Alter Ego", "mask", "purple", [
      makeActivity("Usar alter ego para presión", [["Minutos", "number"], ["Contexto", "text"]]),
    ]),

    // Hackathones
    makeSection("Hackathones", "code", "teal", [
      makeActivity("Buscar hackathones", [["Cantidad encontradas", "number"]]),
      makeActivity("Participar en hackathones", [["Minutos", "number"], ["Hackathon", "text"]]),
    ]),

    // Micro-Hábitos
    makeSection("Micro-Hábitos", "star", "gray", [
      makeActivity("Llamar diario", [["Persona", "text"]]),
      makeActivity("Mantener espacios ordenados", [["Minutos", "number"]]),
      makeActivity("Mejorar apariencia: rutina", [["Minutos", "number"]]),
    ]),

    // Cognición (paso 9)
    createCognitionSection(),
  ];

  // Agregar links a Programación
  const progSection = sections.find((s) => s.name === "Programación");
  if (progSection) {
    progSection.links = createCodingLinks();
  }

  // Agregar routinas a Gym
  const gymSection = sections.find((s) => s.name === "Gym");
  if (gymSection) {
    gymSection.routines = createGymRoutines();
  }

  // SAT Prep shows "Conceptos y trucos" (the flag stays if the section is renamed)
  const satSection = sections.find((s) => s.name === "SAT Prep");
  if (satSection) {
    satSection.conceptZone = "sat";
  }

  return {
    version: DATA_VERSION,
    sections: sections,
    today: {
      date: getTodayString(),
      points: {},
      values: {},
      workouts: {},
    },
    history: {},
    journal: {},
    settings: { dailyGoal: null },
    weeks: {},
    cognitiveGames: createCognitiveGames(),
    math: createMathData(),
    sat: createSatData(),
    // The 60-day plan shown on Hoy. milestones: the focus of each week (1 = first week)
    plan: {
      startDate: "2026-10-24",
      endDate: "2026-12-22",
      milestones: [
        { week: 1, focus: "Setup de app, hábitos base" },
        { week: 2, focus: "SAT diagnóstico, conseguir lugar caridad" },
        { week: 3, focus: "Enviar lista universidades, LeetCode Medio" },
      ],
    },
  };
}

// Older saved data may have no icon/color (or an old emoji icon): give each section one.
// A "tasks" section saved before step 5 may also be missing its task list.
const KNOWN_STYLES = {
  Basketball: ["ball", "orange"],
  "Religión": ["cross", "gold"],
  Programación: ["code", "teal"],
  "Batería": ["music", "purple"],
  Correr: ["stopwatch", "green"],
  "Negocio 3D": ["briefcase", "gray"],
  Matemática: ["calculator", "blue"],
  "SAT Prep": ["book", "blue"],
  Universidades: ["graduation", "indigo"],
  Caridad: ["heart", "rose"],
  Mindset: ["brain", "lime"],
  Gym: ["dumbbell", "red"],
  "Claude/Tech": ["sparkles", "cyan"],
  Certificados: ["award", "gold"],
  Metacognición: ["lightbulb", "yellow"],
  "Soft Skills": ["users", "orange"],
  Debate: ["message-circle", "blue"],
  Física: ["atom", "teal"],
  "Alter Ego": ["mask", "purple"],
  Hackathones: ["code", "teal"],
  "Micro-Hábitos": ["star", "gray"],
  "Cognición": ["brain", "indigo"],
  // Legacy (kept for backward compatibility)
  Coding: ["code", "teal"],
  Running: ["stopwatch", "green"],
  Tareas: ["checklist", "rose"],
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
