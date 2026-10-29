// sw.js — service worker: keeps a copy of every app file so the app opens without internet.
//
// Strategy "network first": with internet, files come from the server (so changes show up
// right away) and the saved copy is refreshed; without internet, the saved copy is used.
//
// When you ADD, RENAME or DELETE a file of the app, update FILES and raise CACHE_VERSION.

const CACHE_VERSION = 5;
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
  "js/editView.js",
  "js/gameShared.js",
  "js/games.js",
  "js/habitsView.js",
  "js/historyView.js",
  "js/icons.js",
  "js/journalView.js",
  "js/kimsGameView.js",
  "js/nbackView.js",
  "js/overviewView.js",
  "js/pomodoroTimer.js",
  "js/sectionView.js",
  "js/stroopView.js",
  "js/storage.js",
  "js/tasksView.js",
  "js/todayView.js",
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

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone(); // a response can only be read once
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        // No internet: answer with the saved copy (ignoring "?…" in the address)
        caches.match(request, { ignoreSearch: true })
      )
  );
});
