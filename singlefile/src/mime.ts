/** File types for game files, shared by the builder and by games added in the browser. */
export const MIME: Record<string, string> = {
  html: "text/html", htm: "text/html", js: "text/javascript", mjs: "text/javascript", cjs: "text/javascript", css: "text/css", json: "application/json", map: "application/json",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", ico: "image/x-icon", avif: "image/avif",
  mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", wav: "audio/wav", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", opus: "audio/ogg", weba: "audio/webm",
  mp4: "video/mp4", webm: "video/webm", ogv: "video/ogg", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", eot: "application/vnd.ms-fontobject",
  txt: "text/plain", md: "text/plain", xml: "application/xml", wasm: "application/wasm", glsl: "text/plain", frag: "text/plain", vert: "text/plain",
  fnt: "text/plain", atlas: "text/plain", tmx: "application/xml", tsx: "application/xml", csv: "text/csv", nes: "application/octet-stream", gb: "application/octet-stream", gbc: "application/octet-stream",
};

export const extOf = (p: string) => {
  const base = p.slice(p.lastIndexOf("/") + 1);
  return base.includes(".") ? base.slice(base.lastIndexOf(".") + 1).toLowerCase() : "";
};
export const mimeOf = (p: string) => MIME[extOf(p)] ?? "application/octet-stream";

/** Type of a Unity build file whose .gz/.br compression GameDeck already removed (e.g. game.wasm.br → application/wasm). */
export const unpackedMimeOf = (p: string) => (/\.(gz|br)$/i.test(p) ? mimeOf(p.replace(/\.(gz|br)$/i, "")) : mimeOf(p));
