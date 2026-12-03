// dayScore.js — how a day is scored.
//
// Without a "Básicos" section: every activity counts (the original rule).
// With one (section.isBasics): the day works like Paolo's spreadsheet.
//   - "Possible" is only what the basics are worth (30 points).
//   - The other sections are extras. Each one counts as ONE thing, however many activities it has:
//       linked to a basic (basicId): doing any of them fills that basic
//       not linked:                  doing any of them gives 1 extra point (a bonus)

import {
  getPoints, setPoints, getMaxPoints, hasWorkout, isWorkoutDone,
  countSectionItems, countSectionDone, getSectionEarned, getSectionPossible,
} from "./components.js";

// The "Básicos" section, or null
export function findBasics(sections) {
  return sections.find((section) => section.isBasics === true) || null;
}

// The basic an extra fills, or null when it gives the bonus point.
// An activity can have its own basic (Creatina inside Gym); if not, it uses its section's.
// activity: null for the section itself and its "Entrenamiento"
export function getLinkedBasic(sections, section, activity = null) {
  const basics = findBasics(sections);
  if (basics === null || section === basics) {
    return null;
  }
  const find = (id) => basics.activities.find((basic) => basic.id === id) || null;
  return (activity && find(activity.basicId)) || find(section.basicId);
}

// What history needs to know to score a saved activity later:
// { isBasic: true }, { basicId } or {} when there is no "Básicos" section
export function getItemRole(sections, section, activity = null) {
  if (findBasics(sections) === null) {
    return {};
  }
  if (section.isBasics) {
    return { isBasic: true };
  }
  const basic = getLinkedBasic(sections, section, activity);
  return { basicId: basic ? basic.id : "" };
}

// ---------- Scoring a list of items (the same for today and for saved days) ----------

// Today's items in the shape they have in history: { activityId, section, points, maxPoints, + role }
function getTodayItems(sections, today) {
  const items = [];
  for (const section of sections) {
    for (const activity of section.activities) {
      items.push({
        activityId: activity.id, section: section.name,
        points: getPoints(activity, today), maxPoints: getMaxPoints(activity),
        ...getItemRole(sections, section, activity),
      });
    }
    if (hasWorkout(section)) {
      items.push({
        section: section.name, points: isWorkoutDone(section, today) ? 1 : 0, maxPoints: 1,
        ...getItemRole(sections, section),
      });
    }
  }
  return items;
}

// A saved day's items, with its "Entrenamiento" as one more item
export function getRecordItems(record) {
  const workouts = (record.workouts || []).map((workout) => ({
    section: workout.section,
    points: workout.exercises.some((exercise) => exercise.done) ? 1 : 0,
    maxPoints: 1,
    basicId: workout.basicId || "",
  }));
  return [...record.items, ...workouts];
}

// { earned, possible, bonus }: the basics' points + 1 per extra section with something done
export function scoreItems(items) {
  const basics = items.filter((item) => item.isBasic);
  const bonusSections = new Set(
    items.filter((item) => !item.isBasic && !item.basicId && item.points > 0).map((item) => item.section)
  );
  return {
    earned: basics.reduce((sum, item) => sum + item.points, 0) + bonusSections.size,
    possible: basics.reduce((sum, item) => sum + item.maxPoints, 0),
    bonus: bonusSections.size,
  };
}

// Is any extra linked to this basic done?
export function isBasicFilled(items, basicId) {
  return items.some((item) => item.basicId === basicId && item.points > 0);
}

// ---------- Filling the basics of today ----------

// Runs before every save. When the first linked extra is done, its basic gets all its points;
// when the last one is undone, the basic goes back to 0. In between nothing is touched,
// so the basic can still be corrected by hand (for example, 1 of 2).
export function fillLinkedBasics(data) {
  const basics = findBasics(data.sections);
  if (basics === null) {
    return;
  }
  const today = data.today;
  const items = getTodayItems(data.sections, today);
  const filled = today.filledBasics || {}; // { basicId: true }: how it was on the last save
  for (const basic of basics.activities) {
    const isFilled = isBasicFilled(items, basic.id);
    if (isFilled !== (filled[basic.id] === true)) {
      setPoints(basic, today, isFilled ? getMaxPoints(basic) : 0);
      filled[basic.id] = isFilled;
    }
  }
  today.filledBasics = filled;
}

// ---------- The whole day ----------

// The sections that make up "X de Y": only the basics when they exist
export function getScoredSections(sections) {
  const basics = findBasics(sections);
  return basics ? [basics] : sections;
}

export function countDayItems(sections) {
  return getScoredSections(sections).reduce((sum, section) => sum + countSectionItems(section), 0);
}

export function countDayDone(sections, today) {
  return getScoredSections(sections).reduce((sum, section) => sum + countSectionDone(section, today), 0);
}

export function getDayEarned(sections, today) {
  if (findBasics(sections)) {
    return scoreItems(getTodayItems(sections, today)).earned;
  }
  return sections.reduce((sum, section) => sum + getSectionEarned(section, today), 0);
}

export function getDayPossible(sections) {
  return getScoredSections(sections).reduce((sum, section) => sum + getSectionPossible(section), 0);
}

// Bonus points of today (0 without basics)
export function getDayBonus(sections, today) {
  return findBasics(sections) ? scoreItems(getTodayItems(sections, today)).bonus : 0;
}
