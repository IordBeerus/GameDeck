/* GameDeck NES front-end for JSNES (Apache-2.0). */
(function () {
  var body = document.body;
  var startBtn = document.getElementById("start");
  var screen = document.getElementById("screen");
  var errorEl = document.getElementById("error");
  var touch = document.getElementById("touch");
  var browser = null, romData = null, wanted = false;

  function fail(msg) { errorEl.textContent = msg; errorEl.hidden = false; startBtn.hidden = true; }
  if (!window.jsnes) return fail("The NES emulator failed to load.");

  jsnes.Browser.loadROMFromURL(body.dataset.rom, function (err, data) {
    if (err) return fail("Could not load the ROM: " + (err.message || err));
    romData = data;
    startBtn.classList.add("ready");
    if (wanted) start();
  });

  function start() {
    wanted = true;
    if (browser || !romData) return;
    startBtn.hidden = true;
    try {
      browser = new jsnes.Browser({ container: screen, romData: romData, onError: function (e) { fail("Emulation error: " + (e && e.message || e)); } });
      setTimeout(function () { browser.fitInParent && browser.fitInParent(); }, 0);
    } catch (e) { fail("Could not start the emulator: " + e.message); }
  }
  startBtn.addEventListener("click", start);
  window.addEventListener("keydown", function (e) { if (!browser) { e.preventDefault(); start(); } }, true);
  window.addEventListener("resize", function () { browser && browser.fitInParent && browser.fitInParent(); });
  window.addEventListener("gamedeck:visibility", function (e) {
    if (!browser) return;
    if (e.detail.hidden) browser.stop(); else browser.start();
  });

  var BTN = { UP: "BUTTON_UP", DOWN: "BUTTON_DOWN", LEFT: "BUTTON_LEFT", RIGHT: "BUTTON_RIGHT", A: "BUTTON_A", B: "BUTTON_B", START: "BUTTON_START", SELECT: "BUTTON_SELECT" };
  function showTouch(show) { touch.hidden = !show; }
  showTouch(matchMedia("(pointer: coarse)").matches || /[?&]touch=1/.test(location.search));
  window.addEventListener("gamedeck:touch", function (e) { showTouch(e.detail.show); });
  Array.prototype.forEach.call(touch.querySelectorAll("button"), function (b) {
    var key = BTN[b.dataset.btn];
    function down(ev) { ev.preventDefault(); start(); b.classList.add("on"); if (browser) browser.nes.buttonDown(1, jsnes.Controller[key]); }
    function up(ev) { ev.preventDefault(); b.classList.remove("on"); if (browser) browser.nes.buttonUp(1, jsnes.Controller[key]); }
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("pointerleave", up);
  });
})();
