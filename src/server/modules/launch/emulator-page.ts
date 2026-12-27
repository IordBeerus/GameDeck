/** The HTML page that runs a ROM in the bundled emulators. Shared by the game host and the offline edition. */
export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function emulatorPage(opts: { title: string; system: "nes" | "gb" | "gbc"; romFile: string }) {
  const isNes = opts.system === "nes";
  const vendor = isNes ? "/__gamedeck/emulators/jsnes.min.js" : "/__gamedeck/emulators/wasmboy.wasm.iife.js";
  const glue = isNes ? "/__gamedeck/emulator-nes.js" : "/__gamedeck/emulator-gb.js";
  const t = escapeHtml(opts.title);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${t}</title>
<link rel="stylesheet" href="/__gamedeck/emulator.css">
</head>
<body data-system="${opts.system}" data-rom="${escapeHtml(opts.romFile)}" data-title="${t}">
<main id="stage" aria-label="${t} emulator screen"><div id="screen"></div><canvas id="gb-canvas" width="160" height="144" ${isNes ? "hidden" : ""}></canvas></main>
<button id="start" class="start" type="button"><span class="start-title">${t}</span><span class="start-cta">Click or press any key to start</span></button>
<p id="error" class="error" role="alert" hidden></p>
<div id="touch" class="touch" hidden aria-hidden="true">
  <div class="dpad"><button data-btn="UP">▲</button><button data-btn="LEFT">◀</button><button data-btn="RIGHT">▶</button><button data-btn="DOWN">▼</button></div>
  <div class="meta"><button data-btn="SELECT">SELECT</button><button data-btn="START">START</button></div>
  <div class="ab"><button data-btn="B">B</button><button data-btn="A">A</button></div>
</div>
<script src="${vendor}"></script>
<script src="${glue}"></script>
</body>
</html>
`;
}

