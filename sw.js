/* =========================================================
   S0uNd5 0f 7he Gr0unD — офлайн-оболочка (service worker)
   Кэшируем только файлы сайта. Поток и статус станции —
   всегда из сети, иначе слушатель получит старую тишину.
   ========================================================= */

var CACHE_NAME = "sotg-shell-v4";

var SHELL = [
  "./",
  "./index.html",
  "./assets/css/styles.css",
  "./assets/js/config.js",
  "./assets/js/main.js",
  "./assets/js/tracklist.js",
  "./assets/img/favicon.svg",
  "./assets/img/cover.png",
  "./assets/img/icon-192.png",
  "./assets/img/icon-512.png",
  "./assets/sotg.m3u",
  "./manifest.webmanifest"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(SHELL);
      })
      .then(function () {
        return self.skipWaiting();
      })
      .catch(function () {
        /* если что-то не скачалось — сайт всё равно работает из сети */
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys.map(function (key) {
            if (key !== CACHE_NAME) return caches.delete(key);
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;

  if (request.method !== "GET") return;

  var url = new URL(request.url);

  // Только свой домен: поток, статус станции и внешние ссылки — мимо кэша.
  if (url.origin !== self.location.origin) return;

  // Видео фона (9 МБ) и любые медиа не трогаем: range-запросы ломаются в кэше.
  if (/\.(mp4|webm|mp3|m3u8|ogg)$/i.test(url.pathname)) return;

  // Страницы: сначала сеть (чтобы обновления приезжали сразу), офлайн — кэш.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy);
          });
          return response;
        })
        .catch(function () {
          return caches.match(request).then(function (cached) {
            return cached || caches.match("./index.html");
          });
        })
    );
    return;
  }

  // Остальное: кэш, при промахе — сеть с сохранением.
  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) return cached;

      return fetch(request).then(function (response) {
        if (!response || response.status !== 200 || response.type === "opaque") {
          return response;
        }

        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(request, copy);
        });
        return response;
      });
    })
  );
});
