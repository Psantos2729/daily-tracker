// games.js — the list of brain games. activity.game says which one an activity is.
// Adding a game = one more entry here.

import { createKimsGameRow, getKimsHistoryRecord, getKimsData, openKimsGame } from "./kimsGameView.js";
import { createStroopRow, getStroopHistoryRecord, getStroopData, openStroop } from "./stroopView.js";
import { createNbackRow, getNbackHistoryRecord, getNbackData, openNback } from "./nbackView.js";

// historyKey: its name in history[date].cognitiveGames
// getData: its saved sessions (data.cognitiveGames[...]); open: resets it to the intro.
// The key (kims, stroop, nback) is also the id of the game's tab.
const GAMES = {
  kims: {
    historyKey: "kims", name: "Kim's Game", createRow: createKimsGameRow,
    getHistoryRecord: getKimsHistoryRecord, getData: getKimsData, open: openKimsGame,
  },
  stroop: {
    historyKey: "stroop", name: "Stroop Test", createRow: createStroopRow,
    getHistoryRecord: getStroopHistoryRecord, getData: getStroopData, open: openStroop,
  },
  nback: {
    historyKey: "nback", name: "N-Back Test", createRow: createNbackRow,
    getHistoryRecord: getNbackHistoryRecord, getData: getNbackData, open: openNback,
  },
};

export function isGameActivity(activity) {
  return GAMES[activity.game] !== undefined;
}

// The row that opens the game ("Kim's Game · Nivel 2 · 90%")
export function createActivityGameRow(activity, data, openTab) {
  return GAMES[activity.game].createRow(activity, data, openTab);
}

// The games played that day, e.g. { kims: {...}, stroop: {...} } (empty if none)
export function getGamesHistoryRecord(data, date) {
  const record = {};
  for (const game of Object.values(GAMES)) {
    const result = game.getHistoryRecord(data, date);
    if (result !== null) {
      record[game.historyKey] = result;
    }
  }
  return record;
}

// How a game went on some dates, or null if it wasn't played:
// { sessions, average, best, level } (scores in %, level = the highest played)
export function getGameStats(data, game, dates) {
  const sessions = GAMES[game].getData(data).sessions.filter((session) => dates.includes(session.date));
  if (sessions.length === 0) {
    return null;
  }
  const scores = sessions.map((session) => session.score);
  return {
    sessions: sessions.length,
    average: Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length),
    best: Math.max(...scores),
    level: Math.max(...sessions.map((session) => session.level)),
  };
}

// Every game played on those dates, in the order of GAMES: [{ game, name, stats }]
export function getAllGameStats(data, dates) {
  const list = [];
  for (const [game, info] of Object.entries(GAMES)) {
    const stats = getGameStats(data, game, dates);
    if (stats !== null) {
      list.push({ game: game, name: info.name, stats: stats });
    }
  }
  return list;
}

// Opens a game on its intro screen
export function openGame(game, openTab) {
  GAMES[game].open();
  openTab(game);
}
