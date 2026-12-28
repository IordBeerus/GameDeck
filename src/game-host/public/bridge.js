/*
 * GameDeck bridge — injected by the game host at the top of every game document.
 * Runs on the game's own origin and talks to the GameDeck player only via postMessage
 * to the configured app origin. It provides:
 *   - loading progress (resources loaded vs. the installed build manifest)
 *   - a master volume / mute for Web Audio and <audio>/<video>
 *   - pause/mute when the player is hidden
 *   - screenshots of the main canvas (for community screenshot sharing)
 *   - error reporting for graceful failure handling
 */
(function () {
  "use strict";
  if (window.__gamedeckBridge) return;
  var script = document.currentScript;
  var APP_ORIGIN = (script && script.getAttribute("data-app-origin")) || "*";
  // Capture the parent window now: some games assign a global `parent` (window.parent is replaceable).
  var PARENT = window.parent;
  var inFrame = PARENT && PARENT !== window;
  var state = { volume: 1, muted: false, hiddenMute: false, loadedBytes: 0, loadedCount: 0, totalBytes: 0, done: false };
  window.__gamedeckBridge = state;

  function post(msg) {
    if (!inFrame) return;
    try {
      msg.source = "gamedeck-game";
      PARENT.postMessage(msg, APP_ORIGIN);
    } catch (e) {}
  }

  /* ── master volume for Web Audio ─────────────────────── */
  var gains = typeof WeakMap !== "undefined" ? new WeakMap() : null;
  var contexts = [];
  var Base = window.BaseAudioContext || window.AudioContext || window.webkitAudioContext;
  function effectiveVolume() {
    return state.muted || state.hiddenMute ? 0 : state.volume;
  }
  if (Base && gains) {
    var desc = Object.getOwnPropertyDescriptor(Base.prototype, "destination");
    if (desc && desc.get) {
      var realGet = desc.get;
      Object.defineProperty(Base.prototype, "destination", {
        configurable: true,
        enumerable: true,
        get: function () {
          var real = realGet.call(this);
          if (typeof OfflineAudioContext !== "undefined" && this instanceof OfflineAudioContext) return real;
          var g = gains.get(this);
          if (!g) {
            try {
              g = this.createGain();
              g.gain.value = effectiveVolume();
              g.connect(real);
              // keep commonly-read AudioDestinationNode props working
              try {
                Object.defineProperty(g, "maxChannelCount", { get: function () { return real.maxChannelCount; } });
              } catch (e) {}
              gains.set(this, g);
              contexts.push(this);
            } catch (e) {
              return real;
            }
          }
          return g;
        },
      });
    }
  }

  function applyVolume() {
    var v = effectiveVolume();
    for (var i = 0; i < contexts.length; i++) {
      var g = gains.get(contexts[i]);
      if (g) {
        try {
          g.gain.setTargetAtTime(v, contexts[i].currentTime, 0.02);
        } catch (e) {
          g.gain.value = v;
        }
      }
    }
    var media = document.querySelectorAll("audio,video");
    for (var j = 0; j < media.length; j++) {
      try {
        media[j].volume = Math.max(0, Math.min(1, (media[j].__gdBase || 1) * v));
      } catch (e) {}
    }
  }
  if (window.HTMLMediaElement) {
    var play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      try {
        this.volume = effectiveVolume();
      } catch (e) {}
      return play.apply(this, arguments);
    };
  }

  /* ── loading progress ─────────────────────────────── */
  fetch(script ? new URL("manifest.json", script.src).href : "/__gamedeck/manifest.json", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (m) {
      if (m) {
        state.totalBytes = m.totalBytes || 0;
        post({ type: "gamedeck:manifest", totalBytes: state.totalBytes, files: m.files.length, version: m.version });
      }
    })
    .catch(function () {});

  if (window.PerformanceObserver) {
    try {
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          state.loadedCount++;
          state.loadedBytes += e.encodedBodySize || e.transferSize || 0;
        });
        if (!state.done) post({ type: "gamedeck:progress", loadedBytes: state.loadedBytes, loadedCount: state.loadedCount, totalBytes: state.totalBytes });
      }).observe({ type: "resource", buffered: true });
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", function () {
    post({ type: "gamedeck:ready" });
  });
  window.addEventListener("load", function () {
    state.done = true;
    post({ type: "gamedeck:loaded", loadedBytes: state.loadedBytes, loadedCount: state.loadedCount });
  });

  /* ── errors ─────────────────────────────── */
  var errors = 0;
  window.addEventListener("error", function (e) {
    if (errors++ > 20) return;
    var target = e.target;
    if (target && target !== window && (target.src || target.href)) {
      post({ type: "gamedeck:error", kind: "resource", message: "Failed to load " + (target.src || target.href) });
    } else {
      post({ type: "gamedeck:error", kind: "script", message: String(e.message || "Script error") });
    }
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    if (errors++ > 20) return;
    post({ type: "gamedeck:error", kind: "promise", message: String((e.reason && e.reason.message) || e.reason || "Unhandled rejection") });
  });
  document.addEventListener("securitypolicyviolation", function (e) {
    if (errors++ > 20) return;
    post({ type: "gamedeck:error", kind: "csp", message: "Blocked by game host policy: " + e.blockedURI });
  });

  /* ── screenshots ─────────────────────────────── */
  function capture() {
    var canvases = Array.prototype.slice.call(document.querySelectorAll("canvas"));
    canvases.sort(function (a, b) { return b.width * b.height - a.width * a.height; });
    for (var i = 0; i < canvases.length; i++) {
      var c = canvases[i];
      if (c.width < 64 || c.height < 64) continue;
      try {
        var out = document.createElement("canvas");
        var scale = Math.min(1, 1600 / c.width);
        // pixel-art upscaling for tiny emulator canvases
        if (c.width < 400) scale = Math.floor(960 / c.width);
        out.width = Math.round(c.width * scale);
        out.height = Math.round(c.height * scale);
        var ctx = out.getContext("2d");
        ctx.imageSmoothingEnabled = c.width >= 400;
        ctx.drawImage(c, 0, 0, out.width, out.height);
        var data = out.toDataURL("image/png");
        if (data.length > 2000) return { dataUrl: data, width: out.width, height: out.height };
      } catch (e) {}
    }
    return null;
  }

  /* ── messages from the player ─────────────────────────────── */
  window.addEventListener("message", function (e) {
    if (APP_ORIGIN !== "*" && e.origin !== APP_ORIGIN) return;
    var d = e.data || {};
    if (d.source !== "gamedeck-player") return;
    switch (d.type) {
      case "set-volume":
        state.volume = Math.max(0, Math.min(1, Number(d.volume)));
        state.muted = !!d.muted;
        applyVolume();
        break;
      case "visibility":
        state.hiddenMute = !!d.hidden && !!d.muteInBackground;
        applyVolume();
        window.dispatchEvent(new CustomEvent("gamedeck:visibility", { detail: { hidden: !!d.hidden } }));
        break;
      case "capture":
        var shot = capture();
        post({ type: "gamedeck:capture", requestId: d.requestId, ok: !!shot, dataUrl: shot && shot.dataUrl, width: shot && shot.width, height: shot && shot.height });
        break;
      case "status":
        // Handshake for players that attached their listener late.
        if (document.readyState === "complete") post({ type: "gamedeck:loaded", loadedBytes: state.loadedBytes, loadedCount: state.loadedCount });
        else post({ type: "gamedeck:ready" });
        break;
      case "focus":
        try { window.focus(); } catch (err) {}
        break;
      case "touch":
        window.dispatchEvent(new CustomEvent("gamedeck:touch", { detail: { show: !!d.show } }));
        break;
    }
  });

  document.addEventListener("pointerdown", function () {
    for (var i = 0; i < contexts.length; i++) {
      if (contexts[i].state === "suspended") {
        try { contexts[i].resume(); } catch (e) {}
      }
    }
  }, true);
})();
