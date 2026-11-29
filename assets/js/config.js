/* =========================================================
   Настройки радио
   Меняйте только этот файл, если ссылки обновятся.
   ========================================================= */

window.SOTG_CONFIG = {
  // Поток от myradio24, сразу по HTTPS — прокси больше не нужен.
  streamUrl: "https://listen1.myradio24.com/winhera23",

  // Статус станции: название трека, слушатели, битрейт.
  // Отдаётся обычным JSON с разрешённым CORS, поэтому читается напрямую.
  metadataUrl: "https://myradio24.com/users/winhera23/status.json",
  metadataType: "myradio24",

  // История эфира — тот же status.json, массив songs.
  playedUrl: "https://myradio24.com/users/winhera23/status.json",

  // Запасная ссылка, если основной поток не открывается.
  fallbackPlayerUrl: "https://listen1.myradio24.com/winhera23",

  stationName: "S0uNd5 0f 7he Gr0unD",
  defaultTrack: "S0uNd5 0f 7he Gr0unD — пиратский эфир 24/7",
  defaultVolume: 0.8
};
