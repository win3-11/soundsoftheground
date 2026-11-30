/* =========================================================
   S0uNd5 0f 7he Gr0unD — player, metadata, UI
   ========================================================= */

(function () {
  "use strict";

  var CONFIG = window.SOTG_CONFIG || {};

  var $ = function (sel, root) {
    return (root || document).querySelector(sel);
  };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  var doc = document;
  var body = doc.body;

  /* ---------------------------------------------
     Equalizer bars
     --------------------------------------------- */

  function buildEq() {
    $$("[data-eq]").forEach(function (el) {
      if (el.children.length) return;
      var isLarge = el.getAttribute("data-eq") === "lg";
      var count = isLarge ? 42 : 14;
      var frag = doc.createDocumentFragment();

      for (var i = 0; i < count; i++) {
        var bar = doc.createElement("span");
        bar.className = "eq__bar";
        bar.style.height = (25 + Math.random() * 75).toFixed(0) + "%";
        bar.style.setProperty("--dur", (560 + Math.random() * 720).toFixed(0) + "ms");
        bar.style.setProperty("--delay", (Math.random() * 600).toFixed(0) + "ms");
        frag.appendChild(bar);
      }
      el.appendChild(frag);
    });
  }

  /* ---------------------------------------------
     Визуализатор по реальному звуку (Web Audio)
     --------------------------------------------- */

  var audioCtx = null;
  var analyser = null;
  var freqData = null;
  var eqBars = null;
  var eqFrame = null;
  var eqLive = false;

  function startVisualizer() {
    // Если поток пришлось перезапустить без CORS, Web Audio его не прочитает
    // и звук станет тихим — тогда остаёмся на CSS-анимации.
    if (eqLive || reduceMotion || corsRetried) return;

    if (!eqBars) eqBars = $$("[data-eq] .eq__bar");
    if (!eqBars.length) return;

    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;

      if (!audioCtx) {
        audioCtx = new Ctx();
        var source = audioCtx.createMediaElementSource(audio);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.8;
        freqData = new Uint8Array(analyser.frequencyBinCount);
        source.connect(analyser);
        analyser.connect(audioCtx.destination);
      }

      if (audioCtx.state === "suspended") audioCtx.resume();

      eqLive = true;
      body.classList.add("is-eq-live");
      if (!eqFrame) eqFrame = requestAnimationFrame(renderEq);
    } catch (err) {
      // Web Audio не завёлся — остаёмся на CSS-анимации, звук не страдает.
      eqLive = false;
    }
  }

  function renderEq() {
    if (!eqLive) {
      eqFrame = null;
      return;
    }

    eqFrame = requestAnimationFrame(renderEq);
    analyser.getByteFrequencyData(freqData);

    var step = freqData.length / eqBars.length;

    for (var i = 0; i < eqBars.length; i++) {
      var raw = freqData[Math.floor(i * step)] || 0;
      var scaled = Math.pow(raw / 300, 0.80) * 1.50;
      var height = Math.min(200, Math.max(1, scaled * 110));

      eqBars[i].style.height = height.toFixed(1) + "%";
    }
  }

  function stopVisualizer() {
    eqLive = false;
    body.classList.remove("is-eq-live");
    if (eqFrame) cancelAnimationFrame(eqFrame);
    eqFrame = null;
  }

  /* ---------------------------------------------
     Player
     --------------------------------------------- */

  var audio = new Audio();
  audio.preload = "none";
  audio.setAttribute("playsinline", "");
  // Нужно для визуализатора: Web Audio читает поток только с CORS.
  // Станция отдаёт Access-Control-Allow-Origin: *, поэтому это безопасно.
  audio.crossOrigin = "anonymous";

  var streamStarted = false;
  var watchdog = null;
  var muted = false;
  var volume = CONFIG.defaultVolume != null ? CONFIG.defaultVolume : 0.8;
  var lastTrack = "";
  var corsRetried = false;

  var playButtons = $$("[data-play]");
  var trackNodes = $$("[data-track]");
  var hintNode = $("[data-hint]");
  var errorNode = $("[data-error]");
  var errorTextNode = $("[data-error-text]");
  var statusNodes = $$("[data-status]");
  var volumeInput = $("[data-volume]");
  var volumeValue = $("[data-volume-value]");
  var muteButton = $("[data-mute]");
  var listenersWrap = $("[data-listeners-wrap]");
  var listenersNode = $("[data-listeners]");
  var peakNode = $("[data-peak]");
  var djWrap = $("[data-dj-wrap]");
  var djNode = $("[data-dj]");
  var coverNode = $("[data-cover]");
  var nextWrap = $("[data-next]");
  var nextNode = $("[data-next-track]");
  var shareButton = $("[data-share]");
  var shareLabel = $("[data-share-label]");

  function readStored(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function store(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (err) {
      /* приватный режим — не страшно */
    }
  }

  function setStatus(state) {
    var labels = {
      live: "В эфире",
      idle: "В эфире",
      loading: "Настройка",
      error: "Нет сигнала"
    };
    statusNodes.forEach(function (node) {
      node.setAttribute("data-status", state);
      var text = $("[data-status-text]", node);
      if (text) text.textContent = labels[state] || "В эфире";
    });
  }

  /* ---------------------------------------------
     Фоновое видео за плеером
     CSS плавно меняет прозрачность по body.is-playing,
     здесь только запускаем/останавливаем сам ролик.
     --------------------------------------------- */

  var panelVideoBox = $("[data-panel-video]");
  var panelVideo = panelVideoBox ? $("video", panelVideoBox) : null;
  var videoPauseTimer = null;
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function syncVideo(isPlaying) {
    if (!panelVideo || reduceMotion) return;
    clearTimeout(videoPauseTimer);

    if (isPlaying) {
      var p = panelVideo.play();
      if (p && typeof p.catch === "function") p.catch(function () {});
    } else {
      // Ждём, пока видео погаснет, и только потом ставим на паузу
      videoPauseTimer = setTimeout(function () {
        panelVideo.pause();
      }, 1300);
    }
  }

  function setPlaying(isPlaying) {
    body.classList.toggle("is-playing", isPlaying);
    syncVideo(isPlaying);
    playButtons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", isPlaying ? "true" : "false");
      btn.setAttribute("aria-label", isPlaying ? "Пауза" : "Слушать эфир");
    });

    $$("[data-play-label]").forEach(function (label) {
      label.textContent = isPlaying ? "Пауза" : "Слушать эфир";
    });

    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    }

    if (isPlaying) {
      startVisualizer();
    } else {
      stopVisualizer();
    }
  }

  function showError(kind) {
    clearTimeout(watchdog);
    if (!audio.paused) audio.pause();
    setPlaying(false);
    if (errorNode) errorNode.hidden = false;
    if (errorTextNode) {
      errorTextNode.textContent =
        kind === "mixed"
          ? "Браузер блокирует сигнал на HTTPS-странице. Откройте"
          : "Сигнал потерян. Попробуйте ещё раз или откройте";
    }
    setStatus("error");
  }

  function clearError() {
    if (errorNode) errorNode.hidden = true;
  }

  function isMixedContent(url) {
    return (
      window.location.protocol === "https:" && /^http:\/\//i.test(url || "")
    );
  }

  function streamSrc() {
    var url = CONFIG.streamUrl;
    if (!url) return "";
    if (isMixedContent(url)) {
      console.warn(
        "[SOTG] HTTPS-страница не может воспроизводить HTTP-поток. " +
          "Настройте HTTPS-прокси — см. README."
      );
      return "";
    }
    // Сбрасываем кэш, чтобы каждый запуск подключался к живому краю эфира.
    return url + (url.indexOf("?") === -1 ? "?_=" + Date.now() : "");
  }

  function playLive() {
    clearError();
    clearTimeout(watchdog);
    setStatus("loading");

    var src = streamSrc();
    if (!src) {
      showError(isMixedContent(CONFIG.streamUrl) ? "mixed" : "error");
      return;
    }

    audio.src = src;
    audio.load();
    streamStarted = true;

    var promise = audio.play();
    if (promise && typeof promise.catch === "function") {
      promise.catch(function () {
        // автовоспроизведение запрещено — не показываем ошибку
        if (audio.error) {
          showError();
        } else {
          setStatus("idle");
        }
      });
    }

    watchdog = setTimeout(function () {
      if (audio.paused || audio.readyState < 2) showError();
    }, 15000);
  }

  function togglePlayback() {
    if (audio.paused) {
      playLive();
    } else {
      audio.pause();
    }
  }

  playButtons.forEach(function (btn) {
    btn.addEventListener("click", togglePlayback);
  });

  audio.addEventListener("playing", function () {
    clearTimeout(watchdog);
    clearError();
    setPlaying(true);
    setStatus("live");
  });

  audio.addEventListener("waiting", function () {
    if (!audio.paused) setPlaying(true);
  });

  audio.addEventListener("pause", function () {
    setPlaying(false);
  });

  audio.addEventListener("ended", function () {
    setPlaying(false);
  });

  audio.addEventListener("error", function () {
    // CORS нужен визуализатору. Если именно он помешал загрузке —
    // один раз пробуем без него: звук важнее красивых полосок.
    if (audio.crossOrigin && !corsRetried) {
      corsRetried = true;
      audio.removeAttribute("crossorigin");
      playLive();
      return;
    }
    if (streamStarted) showError();
  });

  /* ---------------------------------------------
     Данные станции: слушатели, DJ, очередь, обложка
     --------------------------------------------- */

  function setStatValue(node, value) {
    if (node) node.textContent = String(value);
  }

  function updateCover(img) {
    if (!coverNode) return;

    var fallback = new URL("assets/img/cover.png", window.location.href).href;

    if (!img || /nocover/i.test(img)) {
      if (coverNode.src !== fallback) coverNode.src = fallback;
      return;
    }

    var url = /^https?:/i.test(img)
      ? img
      : "https://myradio24.com/" + String(img).replace(/^\/+/, "");

    if (coverNode.src !== url) coverNode.src = url;
  }

  function updateStation(data) {
    if (!data) return;

    if (typeof data.listeners === "number") {
      var listeners = data.listeners;
      // plisteners — пик прослушиваний; изредка станция отдаёт его меньше
      // текущего значения, поэтому страхуемся, чтобы не было «8 / 4».
      var peak = Math.max(
        Number(data.plisteners) || 0,
        listeners
      );

      setStatValue(listenersNode, listeners);
      setStatValue(peakNode, peak);

      // В панели myradio24 есть переключатель «скрывать слушателей».
      if (listenersWrap) {
        listenersWrap.hidden = String(data.hidelisteners) === "1";
      }
    }

    if (data.djname) {
      setStatValue(djNode, decodeEntities(data.djname));
      if (djWrap) djWrap.hidden = false;
    }

    var upcoming =
      Array.isArray(data.nextsongs) && data.nextsongs.length
        ? cleanTrackTitle(data.nextsongs[0].song)
        : "";

    if (nextWrap && nextNode) {
      if (upcoming) {
        nextNode.textContent = upcoming;
        nextWrap.hidden = false;
      } else {
        nextWrap.hidden = true;
      }
    }

    updateCover(data.img);
  }

  /* ---------------------------------------------
     Поделиться текущим треком
     --------------------------------------------- */

  function flashShare() {
    if (!shareLabel) return;
    clearTimeout(flashShare.timer);
    shareLabel.textContent = "Скопировано";
    flashShare.timer = setTimeout(function () {
      shareLabel.textContent = "Поделиться";
    }, 1800);
  }

  function shareTrack() {
    var title = lastTrack || CONFIG.defaultTrack || "S0uNd5 0f 7he Gr0unD";
    var text = "Ловлю " + title + " на пиратской волне S0uNd5 0f 7he Gr0unD";
    var url = window.location.href.split("#")[0];

    if (navigator.share) {
      navigator.share({ title: "S0uNd5 0f 7he Gr0unD", text: text, url: url })
        .catch(function () {});
      return;
    }

    var payload = text + " — " + url;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).then(flashShare, flashShare);
      return;
    }

    try {
      var area = doc.createElement("textarea");
      area.value = payload;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      doc.body.appendChild(area);
      area.select();
      doc.execCommand("copy");
      doc.body.removeChild(area);
    } catch (err) {
      /* не смогли — молча выходим */
    }
    flashShare();
  }

  // Кнопки на наушниках, экране блокировки и в системном плеере.
  function setupMediaSession() {
    if (!("mediaSession" in navigator) || !navigator.mediaSession.setActionHandler) {
      return;
    }

    var actions = {
      play: function () {
        if (audio.paused) playLive();
      },
      pause: function () {
        if (!audio.paused) audio.pause();
      },
      stop: function () {
        audio.pause();
      }
    };

    Object.keys(actions).forEach(function (name) {
      try {
        navigator.mediaSession.setActionHandler(name, actions[name]);
      } catch (err) {
        /* действие не поддерживается в этом браузере */
      }
    });
  }

  /* ---------------------------------------------
     Track title + metadata
     --------------------------------------------- */

  // myradio24 отдаёт названия с HTML-сущностями: "&amp;", "&#039;".
  // Декодируем вручную, чтобы не вставлять чужую строку как HTML.
  function decodeEntities(value) {
    if (!value || value.indexOf("&") === -1) return value;

    var named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

    return value.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, function (match, code) {
      if (code.charAt(0) === "#") {
        var num =
          code.charAt(1).toLowerCase() === "x"
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        try {
          return isFinite(num) ? String.fromCodePoint(num) : match;
        } catch (err) {
          return match;
        }
      }
      var swap = named[code.toLowerCase()];
      return swap != null ? swap : match;
    });
  }

  function cleanTrackTitle(title) {
    var clean = decodeEntities(title || "")
      .replace(/\s+/g, " ")
      .trim();
    // Shoutcast часто отдаёт "Unknown - Название", если исполнитель не указан.
    clean = clean.replace(/^unknown\s*[-–—]\s*/i, "");
    return clean;
  }

  function setTrack(title) {
    var clean = cleanTrackTitle(title);
    if (!clean || clean === lastTrack) return;
    lastTrack = clean;
    markActiveMix();

    trackNodes.forEach(function (node) {
      node.textContent = clean;
      node.setAttribute("title", clean);
    });

    // Трек видно во вкладке и в истории браузера, даже если сайт свёрнут.
    doc.title = clean + " — " + (CONFIG.stationName || "S0uNd5 0f 7he Gr0unD");

    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: clean,
          artist: CONFIG.stationName || "S0uNd5 0f 7he Gr0unD",
          album: "Пиратское габба-радио · 24/7",
          artwork: [
            {
              src:
                coverNode && coverNode.src
                  ? coverNode.src
                  : new URL("assets/img/cover.png", window.location.href).href,
              sizes: "512x512"
            }
          ]
        });
      } catch (err) {
        /* старый браузер */
      }
    }
  }

  var metadataTimer = null;
  var jsonpCounter = 0;

  function scheduleMetadata(delay) {
    clearTimeout(metadataTimer);
    metadataTimer = setTimeout(connectMetadata, delay);
  }

  // myradio24 отдаёт статус станции обычным JSON с разрешённым CORS,
  // поэтому здесь достаточно fetch — ни JSONP, ни прокси не нужны.
  function pollMyradio24() {
    if (!CONFIG.metadataUrl) return;

    var sep = CONFIG.metadataUrl.indexOf("?") === -1 ? "?" : "&";

    fetch(CONFIG.metadataUrl + sep + "_=" + Date.now(), { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("status " + response.status);
        return response.json();
      })
      .then(function (data) {
        if (data) {
          var song =
            data.song ||
            [data.artist, data.songtitle].filter(Boolean).join(" - ");
          var before = lastTrack;
          // "-" и пустые строки — заглушки, когда трек не определился.
          if (song && song !== "-") setTrack(song);
          if (lastTrack !== before) loadRecent();
          updateStation(data);
          setStatus(Number(data.online) === 1 ? "live" : "idle");
        }
        scheduleMetadata(15000);
      })
      .catch(function () {
        scheduleMetadata(30000);
      });
  }

  // Shoutcast отдаёт статистику с поддержкой JSONP: обычный fetch упрётся
  // в CORS, а <script> с callback работает с любого домена.
  function pollShoutcast() {
    if (!CONFIG.metadataUrl) return;

    var callback = "__sotgMeta" + Date.now() + "_" + ++jsonpCounter;
    var script = doc.createElement("script");
    var timeout = null;
    var finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      try {
        delete window[callback];
      } catch (err) {
        window[callback] = undefined;
      }
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    window[callback] = function (data) {
      finish();
      if (data && data.songtitle) {
        var before = lastTrack;
        setTrack(data.songtitle);
        if (lastTrack !== before) loadRecent();
        if (Number(data.streamstatus) === 1) setStatus("live");
      }
      scheduleMetadata(15000);
    };

    script.onerror = function () {
      finish();
      scheduleMetadata(30000);
    };

    script.async = true;
    script.src =
      CONFIG.metadataUrl +
      (CONFIG.metadataUrl.indexOf("?") === -1 ? "?" : "&") +
      "callback=" +
      encodeURIComponent(callback) +
      "&_=" +
      Date.now();

    timeout = setTimeout(function () {
      finish();
      scheduleMetadata(30000);
    }, 12000);

    (doc.head || doc.documentElement).appendChild(script);
  }

  function connectMetadata() {
    if (!CONFIG.metadataUrl) return;
    if (isMixedContent(CONFIG.metadataUrl)) return;

    if (CONFIG.metadataType === "myradio24") {
      pollMyradio24();
      return;
    }

    if (CONFIG.metadataType === "shoutcast") {
      pollShoutcast();
      return;
    }

    if (!("EventSource" in window)) return;

    var source;
    try {
      source = new EventSource(CONFIG.metadataUrl);
    } catch (err) {
      return;
    }

    source.addEventListener("message", function (event) {
      try {
        var data = JSON.parse(event.data);
        if (data && data.streamTitle) {
          setTrack(data.streamTitle);
          setStatus("live");
        }
      } catch (err) {
        /* игнорируем битый пакет */
      }
    });

    source.addEventListener("error", function () {
      if (source.readyState !== 2) return; // браузер переподключится сам
      setTimeout(function () {
        if (source.readyState === 2) connectMetadata();
      }, 20000);
    });
  }

  /* ---------------------------------------------
     Recent tracks (/played) + mix tracklists
     --------------------------------------------- */

  var recentWrap = $("[data-recent-wrap]");
  var recentList = $("[data-recent]");
  var RECENT_LIMIT = 5; // сколько предыдущих треков показывать
  var mixesRoot = $("[data-mixes]");
  var mixNodes = [];

  function formatTime(value) {
    // myradio24 отдаёт время строкой "21:57:57", Shoutcast — unix-таймштампом.
    if (typeof value === "string") return value.slice(0, 5);
    try {
      return new Date(value * 1000).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (err) {
      return "";
    }
  }

  function loadRecent() {
    if (!CONFIG.playedUrl || !recentList || !window.fetch) return;
    if (isMixedContent(CONFIG.playedUrl)) return;

    var url =
      CONFIG.playedUrl +
      (CONFIG.playedUrl.indexOf("?") === -1 ? "?" : "&") +
      "_=" +
      Date.now();

    window
      .fetch(url, { cache: "no-store" })
      .then(function (res) {
        return res.ok ? res.json() : [];
      })
      .then(function (raw) {
        // Shoutcast отдаёт готовый массив, myradio24 — весь status.json,
        // где история лежит в songs (старые сначала, последний — текущий).
        var items = Array.isArray(raw)
          ? raw
          : raw && Array.isArray(raw.songs)
          ? raw.songs
              .slice()
              .reverse()
              .map(function (item) {
                return { title: item.song, playedat: item.time };
              })
          : [];

        if (!items.length) return;
        recentList.textContent = "";

        // items[0] — трек, который играет сейчас, он уже показан в плеере,
        // поэтому в истории берём только предыдущие.
        items.slice(1, 1 + RECENT_LIMIT).forEach(function (item) {
          var title = cleanTrackTitle(item && item.title);
          if (!title) return;

          var li = doc.createElement("li");
          li.className = "recent__item";

          var time = doc.createElement("span");
          time.className = "recent__time";
          time.textContent = formatTime(item.playedat);

          var name = doc.createElement("span");
          name.className = "recent__name";
          name.textContent = title;

          li.appendChild(time);
          li.appendChild(name);
          recentList.appendChild(li);
        });

        if (recentWrap) recentWrap.hidden = !recentList.children.length;
      })
      .catch(function () {
        /* история — приятный бонус, ошибки не показываем */
      });
  }

  function buildMixes() {
    var mixes = window.SOTG_MIXES;
    if (!mixesRoot || !Array.isArray(mixes)) return;

    mixes.forEach(function (mix) {
      if (!mix || !mix.tracks || !mix.tracks.length) return;

      var details = doc.createElement("details");
      details.className = "mix";

      var summary = doc.createElement("summary");
      summary.className = "mix__summary";

      var label = doc.createElement("span");
      label.className = "mix__label";
      label.textContent = "Внутри микса · " + mix.title;

      var badge = doc.createElement("span");
      badge.className = "mix__badge";
      badge.textContent = "в эфире сейчас";

      var count = doc.createElement("span");
      count.className = "mix__count";
      count.textContent = mix.tracks.length + " треков";

      summary.appendChild(label);
      summary.appendChild(badge);
      summary.appendChild(count);
      details.appendChild(summary);

      var ol = doc.createElement("ol");
      ol.className = "tracks mix__tracks";
      mix.tracks.forEach(function (name) {
        var li = doc.createElement("li");
        li.className = "track";
        var span = doc.createElement("span");
        span.className = "track__name";
        span.textContent = name;
        li.appendChild(span);
        ol.appendChild(li);
      });
      details.appendChild(ol);

      mixesRoot.appendChild(details);
      mixNodes.push({ mix: mix, node: details });
    });
  }

  function markActiveMix() {
    var current = (lastTrack || "").toLowerCase();
    mixNodes.forEach(function (entry) {
      var active =
        !!entry.mix.match && current.indexOf(entry.mix.match.toLowerCase()) !== -1;
      entry.node.classList.toggle("is-live", active);
      if (active && !entry.node.hasAttribute("data-touched")) {
        entry.node.open = true;
      }
    });
  }

  buildMixes();
  mixNodes.forEach(function (entry) {
    entry.node.addEventListener("toggle", function () {
      entry.node.setAttribute("data-touched", "1");
    });
  });

  /* ---------------------------------------------
     Volume
     --------------------------------------------- */

  function paintVolume() {
    var percent = Math.round((muted ? 0 : volume) * 100);
    if (volumeValue) volumeValue.textContent = percent + "%";
    if (volumeInput) {
      volumeInput.value = String(muted ? 0 : volume);
      volumeInput.setAttribute("aria-valuetext", percent + "%");
    }
    if (muteButton) {
      muteButton.setAttribute("aria-pressed", muted ? "true" : "false");
      muteButton.setAttribute(
        "aria-label",
        muted ? "Включить звук" : "Выключить звук"
      );
    }
    body.classList.toggle("is-muted", muted);
    audio.muted = muted;
    audio.volume = volume;
    store("sotg-muted", muted ? "1" : "0");
    store("sotg-volume", String(volume));
  }

  var storedVolume = parseFloat(readStored("sotg-volume"));
  if (!isNaN(storedVolume)) {
    volume = Math.min(1, Math.max(0, storedVolume));
  }
  muted = readStored("sotg-muted") === "1";

  audio.volume = volume;
  audio.muted = muted;

  if (volumeInput) {
    volumeInput.addEventListener("input", function () {
      volume = Math.min(1, Math.max(0, parseFloat(volumeInput.value) || 0));
      muted = volume === 0;
      paintVolume();
    });
  }

  if (muteButton) {
    muteButton.addEventListener("click", function () {
      if (muted && volume === 0) volume = 0.8;
      muted = !muted;
      if (!muted && audio.muted) audio.muted = false;
      paintVolume();
    });
  }

  paintVolume();

  /* ---------------------------------------------
     Media Session controls
     --------------------------------------------- */

  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", playLive);
      navigator.mediaSession.setActionHandler("pause", function () {
        audio.pause();
      });
      navigator.mediaSession.setActionHandler("stop", function () {
        audio.pause();
      });
    } catch (err) {
      /* не поддерживается */
    }
  }

  setTrack(CONFIG.defaultTrack || "S0uNd5 0f 7he Gr0unD — эфир 24/7");

  /* ---------------------------------------------
     Header + mini player
     --------------------------------------------- */

  var header = $("#site-header");
  var mini = $("#mini");
  var panel = $("[data-player]");

  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  }

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  if (mini && panel) {
    var updateMini = function () {
      var rect = panel.getBoundingClientRect();
      mini.classList.toggle("is-visible", rect.bottom < 0);
    };

    updateMini();
    window.addEventListener("scroll", updateMini, { passive: true });
    window.addEventListener("resize", updateMini);
  } else if (mini) {
    mini.classList.add("is-visible");
  }

  /* ---------------------------------------------
     Mobile navigation
     --------------------------------------------- */

  var nav = $("#nav");
  var navToggle = $("#nav-toggle");

  function closeNav() {
    if (!nav || !navToggle) return;
    nav.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
    var text = $(".sr-only", navToggle);
    if (text) text.textContent = "Открыть меню";
  }

  if (navToggle && nav) {
    navToggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
      var text = $(".sr-only", navToggle);
      if (text) text.textContent = open ? "Закрыть меню" : "Открыть меню";
    });

    $$("a", nav).forEach(function (link) {
      link.addEventListener("click", closeNav);
    });

    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeNav();
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 980) closeNav();
    });
  }

  /* ---------------------------------------------
     Playlist filter
     --------------------------------------------- */

  var filterInput = $("[data-filter]");
  var tracks = $$("[data-tracks] .track");
  var countNode = $("[data-count]");
  var emptyNode = $("[data-empty]");
  var totalNode = $("[data-total]");
  if (totalNode) totalNode.textContent = String(tracks.length);

  function filterTracks() {
    if (!filterInput) return;
    var query = filterInput.value.trim().toLowerCase();
    var visible = 0;

    tracks.forEach(function (row) {
      var match = !query || row.textContent.toLowerCase().indexOf(query) !== -1;
      row.hidden = !match;
      if (match) visible++;
    });

    if (countNode) countNode.textContent = String(visible);
    if (emptyNode) emptyNode.hidden = visible !== 0;
  }

  if (filterInput) {
    filterInput.addEventListener("input", filterTracks);
    filterInput.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        filterInput.value = "";
        filterTracks();
      }
    });
    filterTracks();
  }

  /* ---------------------------------------------
     Reveal on scroll + year
     --------------------------------------------- */

  var reveals = $$(".reveal");
  var reducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reveals.length && "IntersectionObserver" in window && !reducedMotion) {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.16, rootMargin: "0px 0px -40px 0px" }
    );

    reveals.forEach(function (el) {
      // уже видимые блоки не прячем, чтобы не было мигания
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
        el.classList.add("is-in");
        return;
      }
      el.classList.add("is-armed");
      revealObserver.observe(el);
    });
  } else {
    reveals.forEach(function (el) {
      el.classList.add("is-in");
    });
  }

  var yearNode = $("[data-year]");
  if (yearNode) yearNode.textContent = String(new Date().getFullYear());

  /* ---------------------------------------------
     Init
     --------------------------------------------- */

  buildEq();
  setStatus("idle");

  $$("[data-stream-link]").forEach(function (link) {
    var href = CONFIG.fallbackPlayerUrl || CONFIG.streamUrl;
    if (href) link.href = href;
  });

  if (shareButton) shareButton.addEventListener("click", shareTrack);
  setupMediaSession();

  // PWA: офлайн-оболочка и запуск с домашнего экрана.
  // На file:// и в старых браузерах service worker просто не регистрируется.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* регистрация не критична для работы плеера */
      });
    });
  }

  connectMetadata();
  loadRecent();
})();
