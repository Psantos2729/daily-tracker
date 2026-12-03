// sw.js — service worker: keeps a copy of every app file so the app opens without internet.
//
// Strategy "network first": with internet, files come from the server (so changes show up
// right away) and the saved copy is refreshed; without internet, the saved copy is used.
//
// When you ADD, RENAME or DELETE a file of the app, update FILES and raise CACHE_VERSION.

const CACHE_VERSION = 10;
const CACHE_NAME = `daily-tracker-v${CACHE_VERSION}`;

const FILES = [
  "./",
  "index.html",
  "manifest.json",
  "css/styles.css",
  "fonts/archivo.woff2",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "js/app.js",
  "js/components.js",
  "js/dayReset.js",
  "js/dayScore.js",
  "js/editView.js",
  "js/formulas.js",
  "js/gameShared.js",
  "js/games.js",
  "js/habitsView.js",
  "js/historyView.js",
  "js/icons.js",
  "js/itemList.js",
  "js/journalView.js",
  "js/kimsGameView.js",
  "js/mathView.js",
  "js/nbackView.js",
  "js/overviewView.js",
  "js/pomodoroTimer.js",
  "js/satConcepts.js",
  "js/sectionView.js",
  "js/stroopView.js",
  "js/storage.js",
  "js/tasksView.js",
  "js/todayView.js",
  // MathLive (formulas): every file, or cache.addAll fails
  "js/vendor/mathlive/LICENSE.txt",
  "js/vendor/mathlive/mathlive.min.mjs",
  "js/vendor/mathlive/fonts/KaTeX_AMS-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Caligraphic-Bold.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Caligraphic-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Fraktur-Bold.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Fraktur-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Main-Bold.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Main-BoldItalic.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Main-Italic.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Main-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Math-BoldItalic.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Math-Italic.woff2",
  "js/vendor/mathlive/fonts/KaTeX_SansSerif-Bold.woff2",
  "js/vendor/mathlive/fonts/KaTeX_SansSerif-Italic.woff2",
  "js/vendor/mathlive/fonts/KaTeX_SansSerif-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Script-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Size1-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Size2-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Size3-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Size4-Regular.woff2",
  "js/vendor/mathlive/fonts/KaTeX_Typewriter-Regular.woff2",
];

// Installing: save every file
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(FILES)));
  self.skipWaiting(); // use this new version without waiting for every tab to close
});

// Activating: delete the copies of older versions
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)))
    )
  );
  self.clients.claim(); // take control of the open tabs now
});

// Every request of the app goes through here
self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Only our own files (GET, same site). Anything else goes to the internet as usual.
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) {
    return;
  }

  // One saved copy per file: "styles.css?t=123" is kept as "styles.css". Otherwise an old
  // copy saved with a "?…" could be the one used without internet.
  const url = new URL(request.url);
  url.search = "";
  const key = url.href;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone(); // a response can only be read once
          caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
        }
        return response;
      })
      .catch(() =>
        // No internet: answer with the saved copy.
        // No saved copy either: a clean network error (respondWith can't take undefined).
        caches.match(key).then((saved) => saved || Response.error())
      )
  );
});
