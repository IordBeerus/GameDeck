/**
 * ROM checks shared by the server (installs) and the offline edition (games added from files).
 * No Node APIs: works on any Uint8Array, including Node Buffers.
 */
export const MAX_ROM_BYTES = 8 * 1024 * 1024;

/** Mappers implemented by the bundled JSNES version. */
export const JSNES_MAPPERS = new Set([0, 1, 2, 3, 4, 5, 7, 9, 11, 34, 38, 66, 71, 79, 94, 118, 119, 140, 180, 240, 241]);

/** Mapper number and TV system from an iNES / NES 2.0 header. */
export function nesHeaderInfo(bytes: Uint8Array) {
  const nes2 = (bytes[7] & 0x0c) === 0x08;
  let mapper = (bytes[6] >> 4) | (bytes[7] & 0xf0);
  if (nes2) mapper |= (bytes[8] & 0x0f) << 8;
  // NES 2.0 byte 12: 0 NTSC, 1 PAL, 2 multi-region, 3 Dendy. iNES 1.0 has only an unreliable PAL bit, which is ignored.
  const timing = nes2 ? (["ntsc", "pal", "multi", "dendy"] as const)[bytes[12] & 0x03] : "unknown";
  return { mapper, nes2, timing };
}

export function validateRom(system: "nes" | "gb" | "gbc", bytes: Uint8Array): { ok: boolean; reason?: string; cgbOnly?: boolean } {
  if (bytes.length < 16 || bytes.length > MAX_ROM_BYTES) return { ok: false, reason: "ROM size is out of range" };
  if (system === "nes") {
    if (!(bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a)) return { ok: false, reason: "Missing iNES header" };
    const info = nesHeaderInfo(bytes);
    if (!JSNES_MAPPERS.has(info.mapper)) return { ok: false, reason: `Uses mapper ${info.mapper}, which the built-in NES emulator (JSNES) doesn't support` };
    if (info.timing === "pal" || info.timing === "dendy") return { ok: false, reason: `Made for ${info.timing === "pal" ? "PAL" : "Dendy"} consoles only; the built-in NES emulator (JSNES) emulates NTSC consoles` };
    return { ok: true };
  }
  if (bytes.length < 0x150) return { ok: false, reason: "Game Boy ROM is too small" };
  // Header checksum (0x14D) over 0x134–0x14C, as verified by the Game Boy boot ROM.
  let x = 0;
  for (let i = 0x134; i <= 0x14c; i++) x = (x - bytes[i] - 1) & 0xff;
  if (x !== bytes[0x14d]) return { ok: false, reason: "Game Boy header checksum mismatch" };
  return { ok: true, cgbOnly: bytes[0x143] === 0xc0 };
}


/** The title stored in a Game Boy ROM header (0x134–0x143), if it is readable text. */
export function gbHeaderTitle(bytes: Uint8Array) {
  let t = "";
  for (let i = 0x134; i < 0x144 && i < bytes.length; i++) {
    const c = bytes[i];
    if (c === 0) break;
    if (c < 0x20 || c > 0x7e) return null;
    t += String.fromCharCode(c);
  }
  return t.trim() || null;
}

/** Which system a ROM is for, from its header. */
export function detectRomSystem(bytes: Uint8Array): "nes" | "gb" | "gbc" | null {
  if (bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) return "nes";
  if (bytes.length >= 0x150) {
    // Nintendo logo at 0x104 starts with CE ED 66 66
    if (bytes[0x104] === 0xce && bytes[0x105] === 0xed && bytes[0x106] === 0x66 && bytes[0x107] === 0x66) return bytes[0x143] === 0x80 || bytes[0x143] === 0xc0 ? "gbc" : "gb";
  }
  return null;
}
