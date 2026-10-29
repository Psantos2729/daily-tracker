// kimsGameView.js — Kim's Game: memorize some symbols, then tap the ones you remember

import { getTodayString } from "./storage.js";
import {
  getGameData, giveGamePoints, createGameRow, createGameHeader, createLevelLine,
  createPrimaryAction, createResultFigure,
} from "./gameShared.js";

// The 24 symbols of the answer grid. Each game shows some of them (10 to 16).
// Pairs like ★ ☆ make it harder: you have to remember the exact one.
export const KIMS_SYMBOLS = [
  "★", "☆", "◆", "◇", "♥", "♡", "♣", "♧", "♠", "♤", "▲", "△",
  "▼", "▽", "●", "○", "■", "□", "✓", "✕", "✚", "◐", "◉", "◈",
];

// Each level shows more symbols for less time. passScore: % needed to go up (null = top level).
// showSeconds was 5/4/3/2 in the spec; Paolo asked for more time to memorize (2026-10-28).
export const KIMS_LEVELS = [
  { level: 1, items: 10, showSeconds: 8, answerSeconds: 60, passScore: 85 },
  { level: 2, items: 12, showSeconds: 7, answerSeconds: 50, passScore: 80 },
  { level: 3, items: 14, showSeconds: 6, answerSeconds: 40, passScore: 75 },
  { level: 4, items: 16, showSeconds: 5, answerSeconds: 30, passScore: null },
];

// ---------- Game logic (no screen: easy to test in the console) ----------

// data.cognitiveGames.kimsGame, created when missing (e.g. data from an old backup)
export function getKimsData(data) {
  return getGameData(data, "kimsGame", { currentLevel: 1, maxLevelReached: 1, sessions: [] });
}

export function getLevelInfo(level) {
  return KIMS_LEVELS.find((info) => info.level === level) || KIMS_LEVELS[0];
}

// count different symbols in random order.
// Fisher–Yates shuffle: swap each place with a random earlier one, so every order is equally likely.
export function pickSymbols(count) {
  const symbols = [...KIMS_SYMBOLS];
  for (let i = symbols.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [symbols[i], symbols[j]] = [symbols[j], symbols[i]];
  }
  return symbols.slice(0, count);
}

// shown: the symbols of the game; picked: the ones tapped.
// Each wrong tap cancels a right one, otherwise tapping all 24 would score 100 %.
export function scoreAnswer(shown, picked) {
  const correct = picked.filter((symbol) => shown.includes(symbol));
  const wrong = picked.filter((symbol) => !shown.includes(symbol));
  const missed = shown.filter((symbol) => !picked.includes(symbol));
  const points = Math.max(correct.length - wrong.length, 0);
  return {
    correct: correct.length,
    wrong: wrong,
    missed: missed,
    score: Math.round((points / shown.length) * 100),
  };
}

// Reaching the level's passScore goes up one level; otherwise the level repeats
export function getNextLevel(level, score) {
  const info = getLevelInfo(level);
  if (info.passScore !== null && score >= info.passScore) {
    return level + 1;
  }
  return level;
}

// The best session of that day, or null if there was none
export function getBestSession(kims, date) {
  let best = null;
  for (const session of kims.sessions) {
    if (session.date === date && (best === null || session.score > best.score)) {
      best = session;
    }
  }
  return best;
}

// ---------- The game in progress ----------
// It lives here, not in data: only finished sessions are saved.
// phase: "intro" -> "memorize" -> "answer" -> "result"
let game = { phase: "intro" };
let timerId = null;
let countdownElement = null; // the number that counts down on the screen

// Opening the game from a row always starts on the intro, unless a game is running
export function openKimsGame() {
  if (game.phase === "result") {
    game = { phase: "intro" };
  }
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

// Counts down to game.endsAt and calls onEnd at zero.
// Uses the clock (not the number of ticks), so 2 seconds are really 2 seconds.
function startTimer(seconds, onEnd) {
  stopTimer();
  game.endsAt = Date.now() + seconds * 1000;
  timerId = setInterval(() => {
    // Left the game screen (e.g. with the menu): drop this game, it is not saved
    if (!countdownElement || !countdownElement.isConnected) {
      stopTimer();
      game = { phase: "intro" };
      return;
    }
    const left = getSecondsLeft();
    countdownElement.textContent = formatCountdown(left);
    if (left === 0) {
      stopTimer();
      onEnd();
    }
  }, 200);
}

function getSecondsLeft() {
  return Math.max(Math.ceil((game.endsAt - Date.now()) / 1000), 0);
}

function formatCountdown(seconds) {
  return game.phase === "answer" ? `${seconds} s` : String(seconds);
}

function startGame(data, actions) {
  const info = getLevelInfo(getKimsData(data).currentLevel);
  game = { phase: "memorize", level: info.level, shown: pickSymbols(info.items), picked: [] };
  startTimer(info.showSeconds, () => {
    game.phase = "answer";
    startTimer(info.answerSeconds, () => finishGame(data, actions));
    actions.render();
  });
  actions.render();
}

// Scores the answer, saves the session and moves the level
function finishGame(data, actions) {
  stopTimer();
  const kims = getKimsData(data);
  const result = scoreAnswer(game.shown, game.picked);
  const today = getTodayString();

  kims.sessions.push({
    date: today,
    level: game.level,
    totalItems: game.shown.length,
    correctItems: result.correct,
    score: result.score,
    items: game.shown,
    userAnswered: game.picked,
    missed: result.missed,
  });
  kims.currentLevel = getNextLevel(game.level, result.score);
  kims.maxLevelReached = Math.max(kims.maxLevelReached, kims.currentLevel);

  giveGamePoints(data, "kims");

  game = { phase: "result", level: game.level, shown: game.shown, result: result, nextLevel: kims.currentLevel };
  actions.save();
  actions.render();
}

// ---------- Screen ----------

// openTab: opens a tab by id (to go back to the section)
export function renderKimsGameView(container, data, actions, openTab) {
  container.innerHTML = "";
  countdownElement = null;

  // Leaving in the middle of a game asks first: that game is not saved
  const head = createGameHeader(container, data, "kims", "Kim's Game", "Memoria visual de símbolos", openTab, () => {
    if (game.phase !== "intro" && game.phase !== "result" && !confirm("¿Salir? Esta partida no se guarda.")) {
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

  if (game.phase === "memorize") {
    renderMemorize(panel);
  } else if (game.phase === "answer") {
    renderAnswer(panel, data, actions);
  } else if (game.phase === "result") {
    renderResult(panel, data, actions);
  } else {
    renderIntro(panel, data, actions);
  }
}

function renderIntro(panel, data, actions) {
  const kims = getKimsData(data);
  const info = getLevelInfo(kims.currentLevel);

  const rules = document.createElement("p");
  rules.className = "kim-rules";
  rules.textContent = `Vas a ver ${info.items} símbolos durante ${info.showSeconds} segundos. ` +
    `Después tienes ${info.answerSeconds} segundos para tocar los que recuerdes. ` +
    "Cada símbolo que toques de más resta uno bueno.";

  panel.append(createLevelLine(info.level, KIMS_LEVELS.length), rules);

  const best = getBestSession(kims, getTodayString());
  if (best) {
    const today = document.createElement("p");
    today.className = "kim-note";
    today.textContent = `Hoy: ${best.score} % en nivel ${best.level}`;
    panel.appendChild(today);
  }
  if (info.passScore !== null) {
    const goal = document.createElement("p");
    goal.className = "kim-note";
    goal.textContent = `Con ${info.passScore} % o más subes a nivel ${info.level + 1}.`;
    panel.appendChild(goal);
  }

  panel.appendChild(createPrimaryAction("Empezar", () => startGame(data, actions)));
}

function renderMemorize(panel) {
  const top = document.createElement("div");
  top.className = "kim-top";

  const hint = document.createElement("p");
  hint.className = "kim-rules";
  hint.textContent = "Memoriza los símbolos";

  countdownElement = document.createElement("span");
  countdownElement.className = "kim-countdown";
  countdownElement.setAttribute("aria-live", "off");
  countdownElement.textContent = formatCountdown(getSecondsLeft());

  top.append(hint, countdownElement);

  const grid = document.createElement("div");
  grid.className = "kim-grid";
  for (const symbol of game.shown) {
    const cell = document.createElement("span");
    cell.className = "kim-cell is-shown";
    cell.textContent = showSymbol(symbol);
    grid.appendChild(cell);
  }

  panel.append(createLevelLine(game.level, KIMS_LEVELS.length), top, grid);
}

function renderAnswer(panel, data, actions) {
  const top = document.createElement("div");
  top.className = "kim-top";

  const hint = document.createElement("p");
  hint.className = "kim-rules";
  const count = document.createElement("span");
  count.className = "kim-picked";
  const updateCount = () => {
    count.textContent = `${game.picked.length} de ${game.shown.length}`;
  };
  updateCount();
  hint.append("Toca los que viste · ", count);

  countdownElement = document.createElement("span");
  countdownElement.className = "kim-countdown is-small";
  countdownElement.textContent = formatCountdown(getSecondsLeft());

  top.append(hint, countdownElement);

  // All 24 symbols in a fixed order. Tapping toggles; it only changes this button,
  // so the screen is not redrawn while the clock runs.
  const grid = document.createElement("div");
  grid.className = "kim-grid kim-grid-answer";
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Símbolos que recuerdas");
  for (const symbol of KIMS_SYMBOLS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "kim-cell";
    button.textContent = showSymbol(symbol);
    button.setAttribute("aria-pressed", String(game.picked.includes(symbol)));
    button.addEventListener("click", () => {
      if (game.picked.includes(symbol)) {
        game.picked = game.picked.filter((s) => s !== symbol);
      } else {
        game.picked.push(symbol);
      }
      button.setAttribute("aria-pressed", String(game.picked.includes(symbol)));
      updateCount();
    });
    grid.appendChild(button);
  }

  const verify = createPrimaryAction("Verificar", () => finishGame(data, actions));
  panel.append(createLevelLine(game.level, KIMS_LEVELS.length), top, grid, verify);
}

function renderResult(panel, data, actions) {
  const { result, level, nextLevel, shown } = game;

  const figure = createResultFigure(`${result.score}%`, `${result.correct} de ${shown.length} recordados`);

  const verdict = document.createElement("p");
  verdict.className = "kim-verdict";
  const info = getLevelInfo(level);
  if (nextLevel > level) {
    verdict.classList.add("is-up");
    verdict.textContent = `Subes a nivel ${nextLevel}`;
  } else if (info.passScore === null) {
    verdict.textContent = "Nivel máximo. Sigue así.";
  } else {
    verdict.textContent = `Repites nivel ${level} · necesitas ${info.passScore} %`;
  }

  panel.append(createLevelLine(level, KIMS_LEVELS.length), figure, verdict);

  if (result.missed.length > 0) {
    panel.appendChild(createSymbolList("Olvidaste", result.missed));
  }
  if (result.wrong.length > 0) {
    panel.appendChild(createSymbolList("Marcaste de más", result.wrong));
  }

  panel.appendChild(createPrimaryAction("Jugar de nuevo", () => startGame(data, actions)));
}

// "Olvidaste  ☆ ◇"
function createSymbolList(label, symbols) {
  const line = document.createElement("p");
  line.className = "kim-list";
  const caption = document.createElement("span");
  caption.className = "kim-list-label";
  caption.textContent = label;
  const list = document.createElement("span");
  list.className = "kim-list-symbols";
  list.textContent = symbols.map(showSymbol).join(" ");
  line.append(caption, list);
  return line;
}

// "︎" asks for the plain text symbol: without it some phones draw ♥ or ♠ as a color emoji
function showSymbol(symbol) {
  return `${symbol}︎`;
}

// ---------- Row on "Hoy" and in the section ----------

// "Kim's Game · Nivel 2 · 90%" (best of today) or "Nivel 1 · Jugar"
export function createKimsGameRow(activity, data, openTab) {
  const kims = getKimsData(data);
  const best = getBestSession(kims, data.today.date);
  const detail = best ? `Nivel ${best.level} · ${best.score}%` : `Nivel ${kims.currentLevel} · Jugar`;
  return createGameRow(activity, data.today, detail, () => {
    openKimsGame();
    openTab("kims");
  });
}

// The day's record for history[date].cognitiveGames.kims, or null if not played
export function getKimsHistoryRecord(data, date) {
  const best = getBestSession(getKimsData(data), date);
  if (best === null) {
    return null;
  }
  return { totalItems: best.totalItems, correct: best.correctItems, score: best.score, level: best.level };
}
