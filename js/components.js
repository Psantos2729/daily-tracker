// components.js — small UI pieces shared by several screens

import { getSectionColor, createIcon } from "./icons.js";

// How many exercises in the list are checked.
// store: anything with a "done" map — today's workout of a section
export function countDone(exercises, store) {
  return exercises.filter((exercise) => store.done[exercise.id] === true).length;
}

export function getPercent(done, total) {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

// ---------- Points (each activity scores 0..maxPoints per day) ----------

export const MAX_POINTS_LIMIT = 5;

// 1 = a plain check (yes/no), like before step 5. Old data without it counts as 1.
export function getMaxPoints(activity) {
  const max = Math.round(Number(activity.maxPoints) || 1);
  return Math.min(Math.max(max, 1), MAX_POINTS_LIMIT);
}

export function getPoints(activity, today) {
  const points = (today.points || {})[activity.id] || 0;
  return Math.min(points, getMaxPoints(activity));
}

// 0 removes the entry, so today.points only lists activities that scored
export function setPoints(activity, today, points) {
  if (!today.points) {
    today.points = {};
  }
  if (points > 0) {
    today.points[activity.id] = points;
  } else {
    delete today.points[activity.id];
  }
}

// "Hecha" means it scored at least 1 point
export function isActivityDone(activity, today) {
  return getPoints(activity, today) > 0;
}

// All its points: shown crossed out, like a checked activity
export function isActivityFull(activity, today) {
  return getPoints(activity, today) === getMaxPoints(activity);
}

export function getEarned(activities, today) {
  return activities.reduce((sum, activity) => sum + getPoints(activity, today), 0);
}

export function getPossible(activities) {
  return activities.reduce((sum, activity) => sum + getMaxPoints(activity), 0);
}

// Minimum points to "win" the day. settings.dailyGoal null = half of what is possible.
export function getDailyGoal(settings, possible) {
  const goal = settings ? settings.dailyGoal : null;
  return Number.isInteger(goal) && goal > 0 ? goal : Math.ceil(possible / 2);
}

// ---------- Workouts (routines such as Push / Pull / Legs) ----------

// A section with routines adds one more item to the day: "Entrenamiento"
export function hasWorkout(section) {
  return Array.isArray(section.routines) && section.routines.length > 0;
}

// Today's workout of a section: { routineId, done, values }. Created when missing.
export function getWorkout(today, section) {
  if (!today.workouts) {
    today.workouts = {};
  }
  if (!today.workouts[section.id]) {
    today.workouts[section.id] = { routineId: null, done: {}, values: {} };
  }
  return today.workouts[section.id];
}

// The routine chosen today, or null
export function getChosenRoutine(section, today) {
  const workout = getWorkout(today, section);
  return section.routines.find((routine) => routine.id === workout.routineId) || null;
}

// "Entrenamiento" counts as done when a routine is chosen and at least one exercise is checked
export function isWorkoutDone(section, today) {
  const routine = hasWorkout(section) ? getChosenRoutine(section, today) : null;
  return routine !== null && countDone(routine.exercises, getWorkout(today, section)) > 0;
}

// Items of a section in the day's count: its activities + "Entrenamiento"
export function countSectionItems(section) {
  return section.activities.length + (hasWorkout(section) ? 1 : 0);
}

export function countSectionDone(section, today) {
  const activitiesDone = section.activities.filter((activity) => isActivityDone(activity, today)).length;
  return activitiesDone + (isWorkoutDone(section, today) ? 1 : 0);
}

// Points of a section: its activities + "Entrenamiento" (worth 1 point)
export function getSectionEarned(section, today) {
  return getEarned(section.activities, today) + (isWorkoutDone(section, today) ? 1 : 0);
}

export function getSectionPossible(section) {
  return getPossible(section.activities) + (hasWorkout(section) ? 1 : 0);
}

// The same for the whole day (all sections)
export function countDayItems(sections) {
  return sections.reduce((sum, section) => sum + countSectionItems(section), 0);
}

export function countDayDone(sections, today) {
  return sections.reduce((sum, section) => sum + countSectionDone(section, today), 0);
}

export function getDayEarned(sections, today) {
  return sections.reduce((sum, section) => sum + getSectionEarned(section, today), 0);
}

export function getDayPossible(sections) {
  return sections.reduce((sum, section) => sum + getSectionPossible(section), 0);
}

// ---------- The lane ----------

// The progress strip ("lane"): one segment per activity, grouped by section.
// A section with routines gets one extra segment first: "Entrenamiento".
// sections: the sections to draw; each group is painted in its section's color
// flash:    { checkedId } from the last click, to animate that segment
export function createProgressStrip(sections, today, flash, label) {
  const strip = document.createElement("div");
  strip.className = "strip";
  strip.setAttribute("role", "img");
  strip.setAttribute("aria-label", label);

  let index = 0;
  for (const section of sections) {
    const activities = section.activities;
    const itemCount = countSectionItems(section);
    if (itemCount === 0) {
      continue;
    }
    const group = document.createElement("div");
    group.className = "strip-group";
    group.title = section.name;
    group.style.flexGrow = itemCount; // bigger sections get a longer group
    group.style.setProperty("--section", getSectionColor(section));

    if (hasWorkout(section)) {
      const segment = document.createElement("span");
      segment.className = "strip-segment";
      segment.style.setProperty("--i", index);
      if (isWorkoutDone(section, today)) {
        segment.classList.add("is-done");
        // Animate it when the click that just happened was on one of its exercises
        const routine = getChosenRoutine(section, today);
        if (routine.exercises.some((exercise) => exercise.id === flash.checkedId)) {
          segment.classList.add("just-filled");
        }
      }
      group.appendChild(segment);
      index++;
    }

    for (const activity of activities) {
      const segment = document.createElement("span");
      segment.className = "strip-segment";
      segment.style.setProperty("--i", index); // used for the 100% wave delay
      // Filled in proportion to the points: 2 of 3 fills 2/3 of the segment
      if (isActivityFull(activity, today)) {
        segment.classList.add("is-done");
      } else if (isActivityDone(activity, today)) {
        segment.classList.add("is-partial");
        segment.style.setProperty("--fill", getPoints(activity, today) / getMaxPoints(activity));
      }
      if (flash.checkedId === activity.id) {
        segment.classList.add("just-filled");
      }
      group.appendChild(segment);
      index++;
    }
    strip.appendChild(group);
  }
  return strip;
}

// What you tap to log an activity: the round check (1 point)
// or a row of point buttons 0 1 2 3 (maxPoints > 1). Both are one tap.
export function createActivityControl(activity, today, actions) {
  if (getMaxPoints(activity) === 1) {
    const isChecked = getPoints(activity, today) > 0;
    return createCheck(activity, isChecked, (checked) => setPoints(activity, today, checked ? 1 : 0), actions);
  }
  return createPointsControl(activity, today, actions);
}

function createPointsControl(activity, today, actions) {
  const row = document.createElement("div");
  row.className = "score";

  const name = document.createElement("span");
  name.className = "check-name";
  name.textContent = activity.name;

  const buttons = document.createElement("div");
  buttons.className = "score-buttons";
  buttons.setAttribute("role", "group");
  buttons.setAttribute("aria-label", `Puntos de ${activity.name}`);

  const current = getPoints(activity, today);
  const max = getMaxPoints(activity);
  for (let points = 0; points <= max; points++) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "score-button";
    button.textContent = String(points);
    button.setAttribute("aria-label", `${points} de ${max} puntos`);
    button.setAttribute("aria-pressed", String(points === current));
    if (points === current && points > 0 && actions.flash.checkedId === activity.id) {
      button.classList.add("just-scored");
    }
    button.addEventListener("click", () => {
      setPoints(activity, today, points);
      actions.save();
      actions.render({ checkedId: points > 0 ? activity.id : null });
    });
    buttons.appendChild(button);
  }

  row.append(name, buttons);
  return row;
}

// A round checkbox with the name. Clicking the name also toggles it.
// onToggle(checked): stores the new state (activities keep points, exercises keep checks)
export function createCheck(activity, isChecked, onToggle, actions) {
  const label = document.createElement("label");
  label.className = "check";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "check-input";
  checkbox.checked = isChecked;
  if (actions.flash.checkedId === activity.id) {
    label.classList.add("just-checked");
  }

  checkbox.addEventListener("change", () => {
    onToggle(checkbox.checked);
    actions.save();
    // Tell the next render which activity was just checked, so it can animate
    actions.render({ checkedId: checkbox.checked ? activity.id : null });
  });

  const name = document.createElement("span");
  name.className = "check-name";
  name.textContent = activity.name;

  label.append(checkbox, name);
  return label;
}

// The section's icon in its color, e.g. next to its name
export function createSectionIcon(section, size = 18) {
  const icon = createIcon(section.icon, size);
  icon.classList.add("section-icon");
  icon.style.color = getSectionColor(section);
  return icon;
}

// Checks a link typed by the user and returns a safe URL, or null if it can't be used.
// "leetcode.com" -> "https://leetcode.com". Only http and https are allowed: a link
// like "javascript:alert(1)" would run code when clicked, so it is rejected.
export function getSafeUrl(text) {
  let url = (text || "").trim();
  if (url === "") {
    return null;
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(url); // "https:", "javascript:", "data:"…
  const isWeb = /^https?:\/\//i.test(url);
  if (hasScheme && !isWeb) {
    return null;
  }
  if (!isWeb) {
    url = `https://${url}`;
  }

  // The browser's URL parser rejects addresses that aren't valid
  try {
    const parsed = new URL(url);
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.hostname === "") {
      return null;
    }
    return parsed.href;
  } catch (error) {
    return null;
  }
}

// Short text with the values typed today, e.g. "Km 4.5 · Tipo suave"
export function formatValues(activity, today) {
  const values = today.values[activity.id] || {};
  const parts = [];
  for (const field of activity.fields) {
    if (values[field.id] !== undefined) {
      parts.push(`${field.label} ${values[field.id]}`);
    }
  }
  return parts.join(" · ");
}
