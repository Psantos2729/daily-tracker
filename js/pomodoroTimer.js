// pomodoroTimer.js — Pomodoro timer in the top bar (30 min work + 10 min break)
//
// The timer keeps the moment it ends (endsAt), not a counter that goes down by 1:
// browsers slow down or pause setInterval when the tab is hidden or the phone is
// locked, so a counter would fall behind. Comparing with the clock never does.
// It is saved in localStorage (its own key, not part of the app's data), so a
// reload or closing the app does not lose the session.

const WORK_SECONDS = 30 * 60;
const BREAK_SECONDS = 10 * 60;
const STORAGE_KEY = "dailyTracker_pomodoro";

// isWorkPhase: true = work, false = break
// endsAt: when the phase ends (ms, like Date.now()) while running; null while paused
// secondsLeft: what is left while paused
let timer = loadTimer();
let tickInterval = null;
let audioContext = null; // created on the first click (browsers only allow sound after one)
const pageTitle = document.title;

// Parts of the UI that change every second
let ui = null;

// The button icons live here (not in icons.js): if the browser kept an old copy
// of icons.js, createIcon would draw its fallback star instead.
const TIMER_ICONS = {
  play: '<path d="M8 5.5l10 6.5-10 6.5z" fill="currentColor"/>',
  pause: '<rect x="7" y="5.5" width="3.5" height="13" rx="1" fill="currentColor"/>' +
    '<rect x="13.5" y="5.5" width="3.5" height="13" rx="1" fill="currentColor"/>',
  reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>',
};

function createTimerIcon(key) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon", "pomodoro-icon");
  svg.innerHTML = TIMER_ICONS[key]; // our own constant strings
  return svg;
}

function phaseLength(isWorkPhase) {
  return isWorkPhase ? WORK_SECONDS : BREAK_SECONDS;
}

function loadTimer() {
  const fresh = { isWorkPhase: true, endsAt: null, secondsLeft: WORK_SECONDS };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved.isWorkPhase === "boolean") {
      return { ...fresh, ...saved };
    }
  } catch (error) {
    // Broken or blocked storage: start fresh
  }
  return fresh;
}

function saveTimer() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
  } catch (error) {
    // Not saving only means a reload resets the timer
  }
}

function isRunning() {
  return timer.endsAt !== null;
}

function getSecondsLeft() {
  if (!isRunning()) return timer.secondsLeft;
  return Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
}

// Format seconds as "MM:SS"
function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// ---------- Sound ----------

function prepareSound() {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === "suspended") audioContext.resume();
  } catch (error) {
    audioContext = null; // no Web Audio: the timer works silently
  }
}

// Three short beeps (higher for "back to work")
function playEndSound(isWorkNext) {
  if (!audioContext) return;
  const frequency = isWorkNext ? 880 : 660;
  const start = audioContext.currentTime;
  for (let i = 0; i < 3; i++) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    const at = start + i * 0.3;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    oscillator.start(at);
    oscillator.stop(at + 0.2);
  }
}

// ---------- Timer actions ----------

function startTimer() {
  if (isRunning()) return;
  prepareSound();
  timer.endsAt = Date.now() + timer.secondsLeft * 1000;
  saveTimer();
  startTicking();
}

function pauseTimer() {
  if (!isRunning()) return;
  timer.secondsLeft = getSecondsLeft();
  timer.endsAt = null;
  saveTimer();
  stopTicking();
}

// Back to the start of a work phase
function resetTimer() {
  timer = { isWorkPhase: true, endsAt: null, secondsLeft: WORK_SECONDS };
  saveTimer();
  stopTicking();
}

// The phase ended: switch to the other one and wait for "Iniciar"
function finishPhase(withSound) {
  timer.isWorkPhase = !timer.isWorkPhase;
  timer.endsAt = null;
  timer.secondsLeft = phaseLength(timer.isWorkPhase);
  saveTimer();
  stopTicking();
  if (withSound) playEndSound(timer.isWorkPhase);
}

function startTicking() {
  stopTicking();
  tickInterval = setInterval(tick, 1000);
}

function stopTicking() {
  clearInterval(tickInterval);
  tickInterval = null;
}

function tick() {
  if (isRunning() && getSecondsLeft() === 0) {
    finishPhase(true);
  }
  updateTimerUI();
}

// ---------- UI ----------

function createButton(iconKey, label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button pomodoro-button";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.append(createTimerIcon(iconKey));
  button.addEventListener("click", () => {
    onClick();
    updateTimerUI();
  });
  return button;
}

// Draws the timer inside container (once, when the app starts)
export function mountTimer(container) {
  const box = document.createElement("div");
  box.className = "pomodoro";

  const text = document.createElement("div");
  text.className = "pomodoro-text";

  const label = document.createElement("span");
  label.className = "pomodoro-label";

  const time = document.createElement("span");
  time.className = "pomodoro-time";
  time.setAttribute("role", "timer");

  text.append(label, time);

  const toggle = createButton("play", "Iniciar", () => (isRunning() ? pauseTimer() : startTimer()));
  const reset = createButton("reset", "Reiniciar", resetTimer);

  // Thin bar under the timer that fills up as the phase goes by
  const progress = document.createElement("div");
  progress.className = "pomodoro-progress";
  const fill = document.createElement("div");
  fill.className = "pomodoro-progress-fill";
  progress.append(fill);

  box.append(text, toggle, reset, progress);
  container.append(box);
  ui = { box, label, time, toggle, fill };

  // A phase that ended while the app was closed: move on silently
  if (isRunning() && getSecondsLeft() === 0) finishPhase(false);
  if (isRunning()) startTicking();

  // Coming back to a hidden tab or a locked phone: catch up right away
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });

  updateTimerUI();
}

function updateTimerUI() {
  if (!ui) return;
  const secondsLeft = getSecondsLeft();
  const running = isRunning();
  const phaseName = timer.isWorkPhase ? "Trabajo" : "Descanso";

  ui.box.classList.toggle("is-break", !timer.isWorkPhase);
  ui.box.classList.toggle("is-running", running);
  ui.label.textContent = phaseName;
  ui.time.textContent = formatTime(secondsLeft);

  const toggleLabel = running ? "Pausar" : "Iniciar";
  if (ui.toggle.getAttribute("aria-label") !== toggleLabel) {
    ui.toggle.setAttribute("aria-label", toggleLabel);
    ui.toggle.title = toggleLabel;
    ui.toggle.replaceChildren(createTimerIcon(running ? "pause" : "play"));
  }

  const total = phaseLength(timer.isWorkPhase);
  ui.fill.style.transform = `scaleX(${(total - secondsLeft) / total})`;

  // The browser tab shows the time while it runs
  document.title = running ? `${formatTime(secondsLeft)} · ${phaseName}` : pageTitle;
}
