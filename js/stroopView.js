// stroopView.js — Stroop Test: a color name painted in another color; tap the ink, not the word

import { getTodayString } from "./storage.js";
import {
  getGameData, giveGamePoints, createGameRow, createGameHeader, createLevelLine,
  createPrimaryAction, createResultFigure,
} from "./gameShared.js";

// The five colors (words and inks)
export const STROOP_COLORS = [
  { key: "red", name: "Rojo", hex: "#f0625a" },
  { key: "green", name: "Verde", hex: "#52d273" },
  { key: "blue", name: "Azul", hex: "#5b9cf5" },
  { key: "yellow", name: "Amarillo", hex: "#ffd93d" },
  { key: "purple", name: "Púrpura", hex: "#c77dff" },
];

// More words with less time each. To go up BOTH are needed: passScore % right
// and an average answer faster than maxAverageMs. null = top level.
export const STROOP_LEVELS = [
  { level: 1, items: 10, maxSeconds: 3, passScore: 80, maxAverageMs: 1200 },
  { level: 2, items: 12, maxSeconds: 2, passScore: 85, maxAverageMs: 1000 },
  { level: 3, items: 15, maxSeconds: 1.5, passScore: 80, maxAverageMs: 850 },
  { level: 4, items: 20, maxSeconds: 1, passScore: null, maxAverageMs: null },
];

// Blank pause between two words, so the change is easy to see
const GAP_MS = 250;

// ---------- Game logic (no screen: easy to test in the console) ----------

export function getStroopData(data) {
  return getGameData(data, "stroopTest", { currentLevel: 1, maxLevelReached: 1, sessions: [] });
}

export function getLevelInfo(level) {
  return STROOP_LEVELS.find((info) => info.level === level) || STROOP_LEVELS[0];
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// count words, each painted in a color different from what it says
export function makeItems(count) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const word = pickRandom(STROOP_COLORS);
    const ink = pickRandom(STROOP_COLORS.filter((color) => color.key !== word.key));
    items.push({ word, ink });
  }
  return items;
}

// answers: [{ correct, ms }] — ms is null when the time ran out (it counts as wrong).
// The times are only of the words that were answered.
export function summarizeAnswers(answers) {
  const correct = answers.filter((answer) => answer.correct).length;
  const times = answers.filter((answer) => answer.ms !== null).map((answer) => answer.ms);
  const total = times.reduce((sum, ms) => sum + ms, 0);
  return {
    correct: correct,
    missed: answers.length - times.length,
    score: Math.round((correct / answers.length) * 100),
    averageTime: times.length > 0 ? Math.round(total / times.length) : null,
    fastest: times.length > 0 ? Math.min(...times) : null,
    slowest: times.length > 0 ? Math.max(...times) : null,
  };
}

// Up one level only when the score AND the speed reach the level's marks
export function getNextLevel(level, score, averageTime) {
  const info = getLevelInfo(level);
  const isAccurate = info.passScore !== null && score >= info.passScore;
  const isFast = averageTime !== null && averageTime < info.maxAverageMs;
  return isAccurate && isFast ? level + 1 : level;
}

// The best session of that day (highest score; if tied, the fastest), or null
export function getBestSession(stroop, date) {
  let best = null;
  for (const session of stroop.sessions) {
    if (session.date !== date) {
      continue;
    }
    const isBetter = best === null || session.score > best.score ||
      (session.score === best.score && (session.averageTime ?? Infinity) < (best.averageTime ?? Infinity));
    if (isBetter) {
      best = session;
    }
  }
  return best;
}

// ---------- The game in progress ----------
// phase: "intro" -> "playing" -> "result". Only finished games are saved.
let game = { phase: "intro" };
let timerId = null;
// The parts of the screen that change on every word (no full redraw while playing)
let screen = null; // { word, bar, progress }

export function openStroop() {
  if (game.phase === "result") {
    game = { phase: "intro" };
  }
}

function stopTimer() {
  clearTimeout(timerId);
  timerId = null;
}

// False when the user left the game screen (e.g. with the menu): that game is dropped
function isOnScreen() {
  return screen !== null && screen.word.isConnected;
}

function startGame(data, actions) {
  stopTimer();
  const info = getLevelInfo(getStroopData(data).currentLevel);
  game = { phase: "playing", level: info.level, items: makeItems(info.items), index: 0, answers: [], waiting: false };
  actions.render();
  timerId = setTimeout(() => showWord(data, actions), GAP_MS);
}

// Shows the current word and starts its clock
function showWord(data, actions) {
  if (!isOnScreen()) {
    game = { phase: "intro" };
    return;
  }
  const info = getLevelInfo(game.level);
  const item = game.items[game.index];
  screen.word.textContent = item.word.name;
  screen.word.style.color = item.ink.hex;
  screen.progress.textContent = `${game.index + 1} de ${game.items.length}`;

  // Restart the time bar: remove the animation, force the browser to notice, add it again
  screen.bar.style.animation = "none";
  void screen.bar.offsetWidth;
  screen.bar.style.animation = `stroop-time ${info.maxSeconds}s linear forwards`;

  game.shownAt = performance.now();
  game.waiting = true;
  timerId = setTimeout(() => answer(null, data, actions), info.maxSeconds * 1000);
}

// colorKey: the color tapped, or null when the time ran out
function answer(colorKey, data, actions) {
  if (!game.waiting) {
    return; // between two words: taps don't count
  }
  stopTimer();
  game.waiting = false;
  const item = game.items[game.index];
  game.answers.push({
    correct: colorKey === item.ink.key,
    ms: colorKey === null ? null : Math.round(performance.now() - game.shownAt),
  });
  game.index++;

  screen.word.textContent = "";
  screen.bar.style.animation = "none";
  if (game.index === game.items.length) {
    finishGame(data, actions);
  } else {
    timerId = setTimeout(() => showWord(data, actions), GAP_MS);
  }
}

function finishGame(data, actions) {
  const stroop = getStroopData(data);
  const summary = summarizeAnswers(game.answers);

  stroop.sessions.push({
    date: getTodayString(),
    level: game.level,
    totalItems: game.items.length,
    correctAnswers: summary.correct,
    score: summary.score,
    averageTime: summary.averageTime,
    fastest: summary.fastest,
    slowest: summary.slowest,
  });
  stroop.currentLevel = getNextLevel(game.level, summary.score, summary.averageTime);
  stroop.maxLevelReached = Math.max(stroop.maxLevelReached, stroop.currentLevel);
  giveGamePoints(data, "stroop");

  game = { phase: "result", level: game.level, total: game.items.length, summary, nextLevel: stroop.currentLevel };
  actions.save();
  actions.render();
}

// ---------- Screen ----------

export function renderStroopView(container, data, actions, openTab) {
  container.innerHTML = "";
  screen = null;

  // Leaving in the middle of a game asks first: that game is not saved
  const head = createGameHeader(container, data, "stroop", "Stroop Test", "Atención: el color, no la palabra", openTab, () => {
    if (game.phase === "playing" && !confirm("¿Salir? Esta partida no se guarda.")) {
      return false;
    }
    stopTimer();
    game = { phase: "intro" };
    return true;
  });
  container.appendChild(head);

  const panel = document.createElement("section");
  panel.className = "panel panel-section kim-panel";
  container.appendChild(panel);

  if (game.phase === "playing") {
    renderPlaying(panel, data, actions);
  } else if (game.phase === "result") {
    renderResult(panel, data, actions);
  } else {
    renderIntro(panel, data, actions);
  }
}

function renderIntro(panel, data, actions) {
  const stroop = getStroopData(data);
  const info = getLevelInfo(stroop.currentLevel);

  const rules = document.createElement("p");
  rules.className = "kim-rules";
  rules.textContent = `Vas a ver ${info.items} nombres de colores pintados de otro color. ` +
    `Toca el color de la tinta, no lo que dice la palabra. Tienes ${formatSeconds(info.maxSeconds)} por palabra.`;
  panel.append(createLevelLine(info.level, STROOP_LEVELS.length), rules);

  const best = getBestSession(stroop, getTodayString());
  if (best) {
    panel.appendChild(createNote(`Hoy: ${best.score} % en nivel ${best.level}${formatAverage(best.averageTime)}`));
  }
  if (info.passScore !== null) {
    panel.appendChild(createNote(
      `Para subir a nivel ${info.level + 1}: ${info.passScore} % o más y un promedio menor a ${info.maxAverageMs} ms.`,
    ));
  }
  panel.appendChild(createPrimaryAction("Empezar", () => startGame(data, actions)));
}

function renderPlaying(panel, data, actions) {
  const top = document.createElement("div");
  top.className = "kim-top";
  const hint = document.createElement("p");
  hint.className = "kim-rules";
  hint.textContent = "¿De qué color es la tinta?";
  const progress = document.createElement("span");
  progress.className = "kim-picked";
  progress.textContent = `${game.index + 1} de ${game.items.length}`;
  top.append(hint, progress);

  const word = document.createElement("p");
  word.className = "stroop-word";
  word.setAttribute("aria-live", "polite");

  // Thin bar that empties while the word's time runs out
  const track = document.createElement("div");
  track.className = "stroop-time";
  const bar = document.createElement("div");
  bar.className = "stroop-time-fill";
  track.appendChild(bar);

  // The answers: color names in neutral gray (a colored button would give it away)
  const buttons = document.createElement("div");
  buttons.className = "stroop-buttons";
  buttons.setAttribute("role", "group");
  buttons.setAttribute("aria-label", "Color de la tinta");
  for (const color of STROOP_COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stroop-button";
    button.textContent = color.name;
    button.addEventListener("click", () => answer(color.key, data, actions));
    buttons.appendChild(button);
  }

  panel.append(createLevelLine(game.level, STROOP_LEVELS.length), top, word, track, buttons);
  screen = { word, bar, progress };
}

function renderResult(panel, data, actions) {
  const { summary, level, nextLevel, total } = game;
  const info = getLevelInfo(level);

  const figure = createResultFigure(`${summary.score}%`, `${summary.correct} de ${total} correctas`);

  const verdict = document.createElement("p");
  verdict.className = "kim-verdict";
  if (nextLevel > level) {
    verdict.classList.add("is-up");
    verdict.textContent = `Subes a nivel ${nextLevel}`;
  } else if (info.passScore === null) {
    verdict.textContent = "Nivel máximo. Sigue así.";
  } else {
    verdict.textContent = `Repites nivel ${level} · necesitas ${info.passScore} % y menos de ${info.maxAverageMs} ms`;
  }

  panel.append(createLevelLine(level, STROOP_LEVELS.length), figure, verdict);

  if (summary.averageTime !== null) {
    panel.appendChild(createStat("Promedio", `${summary.averageTime} ms`));
    panel.appendChild(createStat("Rango", `${summary.fastest} – ${summary.slowest} ms`));
  }
  if (summary.missed > 0) {
    panel.appendChild(createStat("Sin responder", String(summary.missed)));
  }
  panel.appendChild(createPrimaryAction("Jugar de nuevo", () => startGame(data, actions)));
}

function createNote(text) {
  const note = document.createElement("p");
  note.className = "kim-note";
  note.textContent = text;
  return note;
}

// "Promedio   940 ms"
function createStat(label, value) {
  const line = document.createElement("p");
  line.className = "kim-list";
  const caption = document.createElement("span");
  caption.className = "kim-list-label";
  caption.textContent = label;
  const number = document.createElement("span");
  number.className = "stroop-stat";
  number.textContent = value;
  line.append(caption, number);
  return line;
}

// 3 -> "3 segundos", 1.5 -> "1.5 segundos", 1 -> "1 segundo"
function formatSeconds(seconds) {
  return seconds === 1 ? "1 segundo" : `${seconds} segundos`;
}

// " · 940 ms", or "" when nothing was answered
function formatAverage(averageTime) {
  return averageTime === null ? "" : ` · ${averageTime} ms`;
}

// ---------- Row on "Hoy" and in the section ----------

// "Stroop Test · Nivel 1 · 90% · 940 ms" (best of today) or "Nivel 1 · Jugar"
export function createStroopRow(activity, data, openTab) {
  const stroop = getStroopData(data);
  const best = getBestSession(stroop, data.today.date);
  const detail = best
    ? `Nivel ${best.level} · ${best.score}%${formatAverage(best.averageTime)}`
    : `Nivel ${stroop.currentLevel} · Jugar`;
  return createGameRow(activity, data.today, detail, () => {
    openStroop();
    openTab("stroop");
  });
}

// The day's record for history[date].cognitiveGames.stroop, or null if not played
export function getStroopHistoryRecord(data, date) {
  const best = getBestSession(getStroopData(data), date);
  if (best === null) {
    return null;
  }
  return {
    correct: best.correctAnswers,
    total: best.totalItems,
    score: best.score,
    avgTime: best.averageTime,
    level: best.level,
  };
}
