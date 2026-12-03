// dayReset.js — starts a new day: saves the old day in history and clears the checks

import { getTodayString, toDateString } from "./storage.js";
import { getGamesHistoryRecord } from "./games.js";
import {
  getPercent, getPoints, getMaxPoints, getDailyGoal,
  hasWorkout, getWorkout, getChosenRoutine,
} from "./components.js";
import { findBasics, getItemRole, getDayEarned, getDayPossible } from "./dayScore.js";

// Field values by label, e.g. { "Km": 4.5, "Tipo": "suave" }
// savedValues: { fieldId: value } as stored for one activity or exercise
export function getValuesByLabel(fields, savedValues = {}) {
  const values = {};
  for (const field of fields) {
    if (savedValues[field.id] !== undefined) {
      values[field.label] = savedValues[field.id];
    }
  }
  return values;
}

// Builds the record of one day, with names (not only ids) so it stays
// readable even if a section or activity is deleted later.
function createDayRecord(data) {
  const items = [];
  for (const section of data.sections) {
    for (const activity of section.activities) {
      const points = getPoints(activity, data.today);
      items.push({
        activityId: activity.id,
        name: activity.name,
        section: section.name,
        done: points > 0,
        points: points,
        maxPoints: getMaxPoints(activity),
        values: getValuesByLabel(activity.fields, data.today.values[activity.id]),
        ...getItemRole(data.sections, section, activity), // basic or extra
      });
    }
  }

  // The routine trained that day, e.g. { section: "Gym", routine: "Push", exercises: [...] }.
  // A section with routines but none chosen is saved too (routine: null), so the
  // summary knows its "Entrenamiento" point was possible but not earned.
  const workouts = [];
  for (const section of data.sections) {
    if (!hasWorkout(section)) {
      continue;
    }
    const routine = getChosenRoutine(section, data.today);
    if (routine === null) {
      workouts.push({ section: section.name, routine: null, exercises: [], ...getItemRole(data.sections, section) });
      continue;
    }
    const workout = getWorkout(data.today, section);
    workouts.push({
      section: section.name,
      routine: routine.name,
      exercises: routine.exercises.map((exercise) => ({
        name: exercise.name,
        done: workout.done[exercise.id] === true,
        values: getValuesByLabel(exercise.fields, workout.values[exercise.id]),
      })),
      ...getItemRole(data.sections, section),
    });
  }

  // Homework finished that day, e.g. { name: "Ensayo", subject: "Lenguaje", priority: "high", section: "Tareas" }
  const tasks = [];
  for (const section of data.sections) {
    if (section.type !== "tasks") {
      continue;
    }
    for (const task of section.tasks) {
      if (task.done && task.doneDate === data.today.date) {
        tasks.push({
          name: task.name,
          subject: task.subject,
          priority: task.priority || "medium",
          section: section.name,
        });
      }
    }
  }

  // Brain games played that day: the best session of each, e.g. { kims: { score: 90, … }, stroop: {…} }
  const cognitiveGames = getGamesHistoryRecord(data, data.today.date);

  // Same numbers as the "Hoy" panel showed: activities + "Entrenamiento", in points
  const earned = getDayEarned(data.sections, data.today);
  const possible = getDayPossible(data.sections);
  return {
    basics: findBasics(data.sections) !== null, // scored with basics + extras (dayScore.js)
    percent: getPercent(earned, possible),
    earned: earned,
    possible: possible,
    goal: getDailyGoal(data.settings, possible),
    items: items,
    workouts: workouts,
    tasks: tasks,
    cognitiveGames: cognitiveGames,
  };
}

// Done tasks stay in "Hechas esta semana" for this many days, then they are removed.
// They are already saved in the history of the day they were finished.
const KEEP_DONE_TASKS_DAYS = 7;

function removeOldDoneTasks(data) {
  const limit = new Date();
  limit.setDate(limit.getDate() - KEEP_DONE_TASKS_DAYS);
  const limitString = toDateString(limit);

  for (const section of data.sections) {
    if (section.type === "tasks") {
      // "YYYY-MM-DD" strings sort like dates, so >= compares them correctly
      section.tasks = section.tasks.filter((task) => !task.done || task.doneDate >= limitString);
    }
  }
}

// If the saved day is not today, archive it and start a clean day.
// Returns true when a new day was started (so the caller saves and redraws).
export function startNewDayIfNeeded(data) {
  const todayString = getTodayString();
  if (data.today.date === todayString) {
    return false;
  }

  if (!data.history) {
    data.history = {};
  }
  data.history[data.today.date] = createDayRecord(data);

  data.today = {
    date: todayString,
    points: {},
    values: {},
    workouts: {}, // no routine chosen yet
  };
  removeOldDoneTasks(data);
  return true;
}
