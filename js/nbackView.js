// nbackView.js — N-Back Test: numbers one by one; is this one the same as the one N places back?

import { getTodayString } from "./storage.js";
import {
  getGameData, giveGamePoints, createGameRow, createGameHeader, createLevelLine,
  createPrimaryAction, createResultFigure,
} from "./gameShared.js";

// Each level chains one more block: level 2 = a 1-back block, then a 2-back block.
// To go up, EVERY block needs passScore %. pauseMs: blank pause between two numbers.
export const NBACK_LEVELS = [
  { level: 1, pauseMs: 800, passScore: 80 },
  { level: 2, pauseMs: 700, passScore: 80 },
  { level: 3, pauseMs: 600, passScore: 75 },
  { level: 4, pauseMs: 500, passScore: null },
];

export const ANSWERS_PER_BLOCK = 15; // numbers you answer in each block
const SHOW_MS = 2500;    // time to answer Sí / No
const WARMUP_MS = 1500;  // the first N numbers of a block: only remember them
const MATCH_RATE = 1 / 3; // share of numbers that ARE the same as N back

// ---------- Game logic (no screen: easy to test in the console) ----------

export function getNbackData(data) {
  return getGameData(data, "nbackTest", { maxLevelReached: 1, currentSequence: [1], sessions: [] });
}

export function getLevelInfo(level) {
  return NBACK_LEVELS.find((info) => info.level === level) || NBACK_LEVELS[0];
}

// [1] -> level 1, [1, 2, 3] -> level 3
export function getCurrentLevel(nback) {
  return nback.currentSequence.length;
}

// The blocks of a level: 3 -> [1, 2, 3]
export function getSequenceFor(level) {
  return Array.from({ length: level }, (_, i) => i + 1);
}

function randomDigit() {
  return Math.floor(Math.random() * 10);
}

// The numbers of an n-back block: n to remember, then ANSWERS_PER_BLOCK to answer.
// About a third repeat the number n places back; with plain random digits only 1 in 10
// would, and answering always "No" would score 90 %.
export function makeBlock(n) {
  const numbers = [];
  for (let i = 0; i < n + ANSWERS_PER_BLOCK; i++) {
    if (i >= n && Math.random() < MATCH_RATE) {
      numbers.push(numbers[i - n]);
    } else {
      let digit = randomDigit();
      while (i >= n && digit === numbers[i - n]) {
        digit = randomDigit(); // a "No" must really be different
      }
      numbers.push(digit);
    }
  }
  return numbers;
}

// Is numbers[index] the same as the one n places back?
export function isMatch(numbers, index, n) {
  return index >= n && numbers[index] === numbers[index - n];
}

// answers: [true | false | null] (null = the time ran out, counts as wrong)
export function scoreBlock(answers) {
  const correct = answers.filter((answer) => answer === true).length;
  return { correct, total: answers.length, score: Math.round((correct / answers.length) * 100) };
}

// Up one level (one more block next time) only if every block reached passScore.
// Below it the level stays: it never goes down.
export function getNextLevel(level, results) {
  const info = getLevelInfo(level);
  const allPassed = Object.values(results).every((block) => block.score >= info.passScore);
  return info.passScore !== null && allPassed ? level + 1 : level;
}

// The best session of that day (highest level, then highest score), or null
export function getBestSession(nback, date) {
  let best = null;
  for (const session of nback.sessions) {
    if (session.date !== date) {
      continue;
    }
    const isBetter = best === null || session.level > best.level ||
      (session.level === best.level && session.score > best.score);
    if (isBetter) {
      best = session;
    }
  }
  return best;
}

// ---------- The game in progress ----------
// phase: "intro" -> "playing" <-> "between" (before the next block) -> "result".
// Only finished games are saved.
let game = { phase: "intro" };
let timerId = null;
// The parts of the screen that change on every number (no full redraw while playing)
let screen = null; // { number, bar, progress, hint, buttons }

export function openNback() {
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
  return screen !== null && screen.number.isConnected;
}

function startGame(data, actions) {
  stopTimer();
  const level = getCurrentLevel(getNbackData(data));
  game = { phase: "between", level, sequence: getSequenceFor(level), blockIndex: 0, results: {} };
  startBlock(data, actions);
}

// Starts the block game.blockIndex (1-back, 2-back…)
function startBlock(data, actions) {
  const n = game.sequence[game.blockIndex];
  game.phase = "playing";
  game.n = n;
  game.numbers = makeBlock(n);
  game.index = 0;
  game.answers = [];
  game.waiting = false;
  actions.render();
  timerId = setTimeout(() => showNumber(data, actions), getLevelInfo(game.level).pauseMs);
}

function restartBar(ms) {
  // Remove the animation, force the browser to notice, add it again
  screen.bar.style.animation = "none";
  void screen.bar.offsetWidth;
  screen.bar.style.animation = `stroop-time ${ms}ms linear forwards`;
}

function showNumber(data, actions) {
  if (!isOnScreen()) {
    game = { phase: "intro" };
    return;
  }
  const isWarmup = game.index < game.n;
  screen.number.textContent = String(game.numbers[game.index]);
  screen.progress.textContent = `${game.index + 1} de ${game.numbers.length}`;
  screen.hint.textContent = isWarmup
    ? "Recuerda este número"
    : `¿Es igual al de hace ${game.n}?`;
  for (const button of screen.buttons) {
    button.disabled = isWarmup;
  }

  if (isWarmup) {
    restartBar(WARMUP_MS);
    timerId = setTimeout(() => nextNumber(data, actions), WARMUP_MS);
    return;
  }
  restartBar(SHOW_MS);
  game.waiting = true;
  timerId = setTimeout(() => answer(null, data, actions), SHOW_MS);
}

// saidYes: true (Sí), false (No) or null when the time ran out
function answer(saidYes, data, actions) {
  if (!game.waiting) {
    return; // between two numbers: taps don't count
  }
  stopTimer();
  game.waiting = false;
  const match = isMatch(game.numbers, game.index, game.n);
  game.answers.push(saidYes === null ? null : saidYes === match);
  nextNumber(data, actions);
}

// Blank pause, then the next number (or the end of the block)
function nextNumber(data, actions) {
  game.index++;
  screen.number.textContent = "";
  screen.bar.style.animation = "none";
  for (const button of screen.buttons) {
    button.disabled = true;
  }

  if (game.index < game.numbers.length) {
    timerId = setTimeout(() => showNumber(data, actions), getLevelInfo(game.level).pauseMs);
    return;
  }

  game.results[game.n] = scoreBlock(game.answers);
  game.blockIndex++;
  if (game.blockIndex < game.sequence.length) {
    game.phase = "between";
    actions.render();
  } else {
    finishGame(data, actions);
  }
}

function finishGame(data, actions) {
  const nback = getNbackData(data);
  const scores = Object.values(game.results).map((block) => block.score);
  const score = Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length);
  const nextLevel = getNextLevel(game.level, game.results);

  nback.currentSequence = getSequenceFor(nextLevel);
  nback.maxLevelReached = Math.max(nback.maxLevelReached, nextLevel);
  nback.sessions.push({
    date: getTodayString(),
    level: game.level,
    sequenceAttempted: game.sequence,
    results: game.results,
    score: score,
    maxLevelReached: nback.maxLevelReached,
  });
  giveGamePoints(data, "nback");

  game = { phase: "result", level: game.level, results: game.results, score, nextLevel };
  actions.save();
  actions.render();
}

// ---------- Screen ----------

export function renderNbackView(container, data, actions, openTab) {
  container.innerHTML = "";
  screen = null;

  // Leaving in the middle of a game asks first: that game is not saved
  const head = createGameHeader(container, data, "nback", "N-Back Test", "Memoria de trabajo", openTab, () => {
    const isPlaying = game.phase === "playing" || game.phase === "between";
    if (isPlaying && !confirm("¿Salir? Esta partida no se guarda.")) {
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
  } else if (game.phase === "between") {
    renderBetween(panel, data, actions);
  } else if (game.phase === "result") {
    renderResult(panel, data, actions);
  } else {
    renderIntro(panel, data, actions);
  }
}

// "1-back y 2-back"
function formatSequence(sequence) {
  const names = sequence.map((n) => `${n}-back`);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

function createNote(text) {
  const note = document.createElement("p");
  note.className = "kim-note";
  note.textContent = text;
  return note;
}

function renderIntro(panel, data, actions) {
  const nback = getNbackData(data);
  const level = getCurrentLevel(nback);
  const info = getLevelInfo(level);

  const rules = document.createElement("p");
  rules.className = "kim-rules";
  rules.textContent = `Van a salir números uno por uno. Toca "Sí" si el número es igual al que salió ` +
    `N lugares antes, y "No" si no. Tienes ${SHOW_MS / 1000} segundos por número. ` +
    `Hoy juegas: ${formatSequence(getSequenceFor(level))}, ${ANSWERS_PER_BLOCK} respuestas cada uno.`;
  panel.append(createLevelLine(level, NBACK_LEVELS.length), rules);

  const best = getBestSession(nback, getTodayString());
  if (best) {
    panel.appendChild(createNote(`Hoy: ${best.score} % en nivel ${best.level}`));
  }
  if (info.passScore !== null) {
    panel.appendChild(createNote(
      `Con ${info.passScore} % o más en cada bloque, la próxima vez sumas ${level + 1}-back.`,
    ));
  }
  panel.appendChild(createPrimaryAction("Empezar", () => startGame(data, actions)));
}

// Before the next block: what changes ("Ahora 2-back")
function renderBetween(panel, data, actions) {
  const n = game.sequence[game.blockIndex];
  const done = game.sequence[game.blockIndex - 1];
  const result = game.results[done];

  const title = document.createElement("p");
  title.className = "nback-block-title";
  title.textContent = `Ahora ${n}-back`;

  const rules = document.createElement("p");
  rules.className = "kim-rules";
  rules.textContent = `"Sí" cuando el número sea igual al de hace ${n}. ` +
    `${done}-back: ${result.correct} de ${result.total} (${result.score} %).`;

  panel.append(createLevelLine(game.level, NBACK_LEVELS.length), title, rules);
  panel.appendChild(createPrimaryAction("Seguir", () => startBlock(data, actions)));
}

function renderPlaying(panel, data, actions) {
  const top = document.createElement("div");
  top.className = "kim-top";
  const hint = document.createElement("p");
  hint.className = "kim-rules";
  hint.textContent = "Prepárate";
  const progress = document.createElement("span");
  progress.className = "kim-picked";
  progress.textContent = `${game.n}-back`;
  top.append(hint, progress);

  const number = document.createElement("p");
  number.className = "stroop-word nback-number";
  number.setAttribute("aria-live", "polite");

  // Thin bar that empties while the number's time runs out
  const track = document.createElement("div");
  track.className = "stroop-time";
  const bar = document.createElement("div");
  bar.className = "stroop-time-fill";
  track.appendChild(bar);

  const row = document.createElement("div");
  row.className = "nback-buttons";
  const buttons = [];
  for (const [label, saidYes] of [["Sí", true], ["No", false]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stroop-button";
    button.textContent = label;
    button.disabled = true;
    button.addEventListener("click", () => answer(saidYes, data, actions));
    buttons.push(button);
    row.appendChild(button);
  }

  const block = document.createElement("p");
  block.className = "kim-note";
  block.textContent = game.sequence.length > 1
    ? `Bloque ${game.blockIndex + 1} de ${game.sequence.length} · ${game.n}-back`
    : `${game.n}-back`;

  panel.append(createLevelLine(game.level, NBACK_LEVELS.length), top, number, track, row, block);
  screen = { number, bar, progress, hint, buttons };
}

function renderResult(panel, data, actions) {
  const { results, level, nextLevel, score } = game;
  const info = getLevelInfo(level);
  const blocks = Object.keys(results).map(Number);

  const figure = createResultFigure(`${score}%`, blocks.length > 1 ? "promedio de los bloques" : "correctas");

  const verdict = document.createElement("p");
  verdict.className = "kim-verdict";
  if (nextLevel > level) {
    verdict.classList.add("is-up");
    verdict.textContent = `Subes a nivel ${nextLevel}: la próxima vez sumas ${nextLevel}-back`;
  } else if (info.passScore === null) {
    verdict.textContent = "Nivel máximo. Sigue así.";
  } else {
    verdict.textContent = `Repites nivel ${level} · necesitas ${info.passScore} % en cada bloque`;
  }

  panel.append(createLevelLine(level, NBACK_LEVELS.length), figure, verdict);

  // "2-back   12 de 15 · 80%"
  for (const n of blocks) {
    const line = document.createElement("p");
    line.className = "kim-list";
    const caption = document.createElement("span");
    caption.className = "kim-list-label";
    caption.textContent = `${n}-back`;
    const value = document.createElement("span");
    value.className = "stroop-stat";
    value.textContent = `${results[n].correct} de ${results[n].total} · ${results[n].score}%`;
    line.append(caption, value);
    panel.appendChild(line);
  }
  panel.appendChild(createPrimaryAction("Jugar de nuevo", () => startGame(data, actions)));
}

// ---------- Row on "Hoy" and in the section ----------

// "N-Back Test · Nivel 2 · 85%" (best of today) or "Nivel 1 · Jugar"
export function createNbackRow(activity, data, openTab) {
  const nback = getNbackData(data);
  const best = getBestSession(nback, data.today.date);
  const detail = best ? `Nivel ${best.level} · ${best.score}%` : `Nivel ${getCurrentLevel(nback)} · Jugar`;
  return createGameRow(activity, data.today, detail, () => {
    openNback();
    openTab("nback");
  });
}

// The day's record for history[date].cognitiveGames.nback, or null if not played
export function getNbackHistoryRecord(data, date) {
  const best = getBestSession(getNbackData(data), date);
  if (best === null) {
    return null;
  }
  return { maxLevel: best.level, score: best.score };
}
