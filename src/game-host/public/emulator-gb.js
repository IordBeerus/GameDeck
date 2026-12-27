/* GameDeck Game Boy / Game Boy Color front-end for WasmBoy (GPL-3.0-or-later, served unmodified). */
(function () {
  var body = document.body;
  var startBtn = document.getElementById("start");
  var canvas = document.getElementById("gb-canvas");
  var errorEl = document.getElementById("error");
  var touch = document.getElementById("touch");
  var rom = null, started = false, wanted = false;

  function fail(msg) { errorEl.textContent = msg; errorEl.hidden = false; startBtn.hidden = true; }
  // The IIFE build exposes the module namespace; the emulator API lives on .WasmBoy.
  var WasmBoy = window.WasmBoy && (window.WasmBoy.WasmBoy || window.WasmBoy);
  if (!WasmBoy || typeof WasmBoy.config !== "function") return fail("The Game Boy emulator failed to load.");

  fetch(body.dataset.rom).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.arrayBuffer();
  }).then(function (buf) {
    rom = new Uint8Array(buf);
    startBtn.classList.add("ready");
    if (wanted) start();
  }).catch(function (e) { fail("Could not load the ROM: " + e.message); });

  async function start() {
    wanted = true;
    if (started || !rom) return;
    started = true;
    startBtn.hidden = true;
    try {
      await WasmBoy.config({
        headless: false,
        isGbcEnabled: true,
        isGbcColorizationEnabled: true,
        isAudioEnabled: true,
        gameboyFrameRate: 60,
        frameSkip: 0,
        tileRendering: true,
        tileCaching: true,
        audioBatchProcessing: false,
        graphicsBatchProcessing: false,
        timersBatchProcessing: false,
        graphicsDisableScanlineRendering: false,
        audioAccumulateSamples: false,
        updateGraphicsCallback: false,
        updateAudioCallback: false,
        saveStateCallback: false
      }, canvas);
      await WasmBoy.loadROM(rom);
      await WasmBoy.play();
      if (WasmBoy.resumeAudioContext) WasmBoy.resumeAudioContext();
    } catch (e) { fail("Could not start the emulator: " + (e && e.message || e)); }
  }
  startBtn.addEventListener("click", start);
  window.addEventListener("keydown", function (e) { if (!started) { e.preventDefault(); start(); } }, true);
  window.addEventListener("gamedeck:visibility", function (e) {
    if (!started) return;
    if (e.detail.hidden) WasmBoy.pause(); else WasmBoy.play();
  });

  var CODES = { UP: "ArrowUp", DOWN: "ArrowDown", LEFT: "ArrowLeft", RIGHT: "ArrowRight", A: "KeyX", B: "KeyZ", START: "Enter", SELECT: "ShiftRight" };
  function showTouch(show) { touch.hidden = !show; }
  showTouch(matchMedia("(pointer: coarse)").matches || /[?&]touch=1/.test(location.search));
  window.addEventListener("gamedeck:touch", function (e) { showTouch(e.detail.show); });
  Array.prototype.forEach.call(touch.querySelectorAll("button"), function (b) {
    var code = CODES[b.dataset.btn];
    function fire(type) { window.dispatchEvent(new KeyboardEvent(type, { code: code, key: code, bubbles: true })); document.dispatchEvent(new KeyboardEvent(type, { code: code, key: code, bubbles: true })); }
    function down(ev) { ev.preventDefault(); start(); b.classList.add("on"); fire("keydown"); }
    function up(ev) { ev.preventDefault(); b.classList.remove("on"); fire("keyup"); }
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("pointerleave", up);
  });
})();
