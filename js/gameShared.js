// gameShared.js — pieces every brain game uses (Kim's Game, Stroop Test…):
// finding its activity, giving the day's point, the row on "Hoy" and the screen header

import { getTodayString } from "./storage.js";
import { getMaxPoints, setPoints, isActivityDone, createSectionIcon } from "./components.js";
import { getSectionColor, createIcon } from "./icons.js";

// The section and activity of a game (activity.game === game, e.g. "kims"),
// or null if Paolo deleted it
export function findGameActivity(sections, game) {
  for (const section of sections) {
    const activity = section.activities.find((a) => a.game === game);
    if (activity) {
      return { section, activity };
    }
  }
  return null;
}

// data.cognitiveGames[key], created when missing (e.g. data from an old backup).
// start: what a new game starts with, e.g. { currentLevel: 1, maxLevelReached: 1, sessions: [] }
export function getGameData(data, key, start) {
  if (!data.cognitiveGames) {
    data.cognitiveGames = {};
  }
  if (!data.cognitiveGames[key]) {
    data.cognitiveGames[key] = start;
  }
  return data.cognitiveGames[key];
}

// Finishing a game counts for the day: its activity gets all its points
export function giveGamePoints(data, game) {
  const found = findGameActivity(data.sections, game);
  if (found && data.today.date === getTodayString()) {
    setPoints(found.activity, data.today, getMaxPoints(found.activity));
  }
}

// "Kim's Game · Nivel 2 · 90%": a shortcut to the game, not a checkbox.
// Playing marks it done; it can still be corrected in Hábitos.
// detail: the text after the name; onOpen: opens the game screen
export function createGameRow(activity, today, detail, onOpen) {
  const isDone = isActivityDone(activity, today);

  const row = document.createElement("li");
  row.className = "row";
  if (isDone) {
    row.classList.add("is-done");
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "check workout-row";

  // Looks like the round checkbox, but only shows the state
  const status = document.createElement("span");
  status.className = "check-input workout-status";
  if (isDone) {
    status.classList.add("is-done");
  }

  const name = document.createElement("span");
  name.className = "check-name";
  name.textContent = activity.name;

  const detailText = document.createElement("span");
  detailText.className = "workout-detail";
  detailText.textContent = detail;

  button.append(status, name, detailText);
  button.addEventListener("click", onOpen);
  row.appendChild(button);
  return row;
}

// Title of a game screen with a button back to its section.
// onBack(): returns false to stay (e.g. the user cancels leaving a game in progress)
export function createGameHeader(container, data, game, titleText, subText, openTab, onBack) {
  const found = findGameActivity(data.sections, game);
  if (found) {
    container.style.setProperty("--section", getSectionColor(found.section));
  }

  const head = document.createElement("header");
  head.className = "page-head page-head-row";

  const titleBlock = document.createElement("div");
  const title = document.createElement("h1");
  title.className = "page-title page-title-icon";
  if (found) {
    title.appendChild(createSectionIcon(found.section, 24));
  }
  title.append(titleText);
  const sub = document.createElement("p");
  sub.className = "page-sub";
  sub.textContent = subText;
  titleBlock.append(title, sub);

  const back = document.createElement("button");
  back.type = "button";
  back.className = "button-secondary kim-back";
  back.append(createIcon("left", 16), found ? found.section.name : "Hoy");
  back.addEventListener("click", () => {
    if (onBack() === false) {
      return;
    }
    openTab(found ? found.section.id : "today");
  });

  head.append(titleBlock, back);
  return head;
}

// "Nivel 2 de 4" on top of every phase of a game
export function createLevelLine(level, levelCount) {
  const line = document.createElement("p");
  line.className = "kim-level";
  line.textContent = `Nivel ${level} de ${levelCount}`;
  return line;
}

// The one main action of a game screen ("Empezar", "Verificar"…), right-aligned
export function createPrimaryAction(text, onClick) {
  const row = document.createElement("div");
  row.className = "kim-actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "save-button";
  button.textContent = text;
  button.addEventListener("click", onClick);
  row.appendChild(button);
  return row;
}

// Big result figure: "90%" with "9 de 10 recordados" beside it
export function createResultFigure(percentText, countText) {
  const figure = document.createElement("div");
  figure.className = "day-figure";
  const percent = document.createElement("span");
  percent.className = "day-percent";
  percent.textContent = percentText;
  const count = document.createElement("span");
  count.className = "day-count";
  count.textContent = countText;
  figure.append(percent, count);
  return figure;
}
