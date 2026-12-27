import { describe, expect, it } from "vitest";
import { reviewSummary, formatPlaytime } from "@/lib/format";
import { cleanDescription, deriveTags, guessGenres, pickTitle, slugify } from "@/server/modules/metadata/build";
import { validateRom, emulatorPage } from "@/server/modules/launch/install";

describe("metadata building", () => {
  it("picks sensible titles", () => {
    expect(pickTitle("croom-nes", "Concentration Room", "Concentration Room, a card matching game for NES")).toBe("Concentration Room");
    expect(pickTitle("javascript-racer", null, null)).toBe("JavaScript Racer");
    expect(pickTitle("HexGL", "HexGL", null)).toBe("HexGL");
    expect(pickTitle("roborun-nes", "RoboRun-NES", null)).toBe("RoboRun");
    expect(pickTitle("tower_game", "Demo", null)).toBe("Tower Game");
    expect(pickTitle("rfk-nes", "robotfindskitten for NES", "NES port of robotfindskitten for 2 players")).toBe("robotfindskitten");
  });

  it("cleans descriptions of emoji shortcodes and source-code phrasing", () => {
    expect(cleanDescription(":bird: :video_game: A MelonJS port")).toBe("A MelonJS port");
    expect(cleanDescription("Source code of HexGL, a futuristic HTML5 racing game")).toBe("HexGL, a futuristic HTML5 racing game");
  });

  it("derives tags and genres from topics and text", () => {
    expect(deriveTags(["html5-game", "pixel-art", "unknown-topic"])).toEqual(["HTML5", "Pixel Graphics"]);
    expect(guessGenres(["puzzle-game"], "a 2048 clone")).toContain("Puzzle");
    expect(guessGenres([], "an outrun-style racer")).toContain("Racing");
  });

  it("slugifies titles", () => {
    expect(slugify("8-Bit Table Tennis!")).toBe("8-bit-table-tennis");
    expect(slugify("Ünïcødé Game")).toBe("unicode-game");
  });
});

describe("ROM validation", () => {
  it("accepts iNES headers only", () => {
    const rom = Buffer.alloc(40976);
    Buffer.from([0x4e, 0x45, 0x53, 0x1a]).copy(rom);
    expect(validateRom("nes", rom).ok).toBe(true);
    expect(validateRom("nes", Buffer.alloc(40976)).ok).toBe(false);
  });

  it("rejects NES mappers and TV systems the built-in emulator can't run", () => {
    const rom = (b6: number, b7: number, b12 = 0) => {
      const r = Buffer.alloc(40976);
      Buffer.from([0x4e, 0x45, 0x53, 0x1a]).copy(r);
      r[6] = b6;
      r[7] = b7;
      r[12] = b12;
      return r;
    };
    expect(validateRom("nes", rom(0x10, 0x00)).ok).toBe(true); // mapper 1 (MMC1)
    expect(validateRom("nes", rom(0xc0, 0x10)).reason).toMatch(/mapper 28/); // Action 53
    expect(validateRom("nes", rom(0x00, 0x08, 1)).reason).toMatch(/PAL/); // NES 2.0, PAL only
    expect(validateRom("nes", rom(0x00, 0x08, 3)).reason).toMatch(/Dendy/);
    expect(validateRom("nes", rom(0x00, 0x08, 2)).ok).toBe(true); // multi-region
  });

  it("verifies the Game Boy header checksum and detects GBC-only ROMs", () => {
    const rom = Buffer.alloc(32768);
    rom[0x143] = 0xc0;
    let x = 0;
    for (let i = 0x134; i <= 0x14c; i++) x = (x - rom[i] - 1) & 0xff;
    rom[0x14d] = x;
    expect(validateRom("gb", rom)).toEqual({ ok: true, cgbOnly: true });
    rom[0x14d] = (x + 1) & 0xff;
    expect(validateRom("gb", rom).ok).toBe(false);
  });

  it("generates an emulator page that escapes titles", () => {
    const html = emulatorPage({ title: `<script>"x"</script>`, system: "nes", romFile: "game.nes" });
    expect(html).not.toContain("<script>\"x\"");
    expect(html).toContain("/__gamedeck/emulators/jsnes.min.js");
  });
});

describe("review summaries", () => {
  it("never invents ratings", () => {
    expect(reviewSummary(0, 0)).toMatchObject({ label: "No user reviews", pct: null });
  });
  it("follows Steam-style thresholds", () => {
    expect(reviewSummary(9, 10).label).toBe("Positive");
    expect(reviewSummary(45, 50).label).toBe("Very Positive");
    expect(reviewSummary(5, 10).label).toBe("Mixed");
    expect(reviewSummary(1, 10).label).toBe("Negative");
  });
  it("formats playtime", () => {
    expect(formatPlaytime(0)).toBe("0 min");
    expect(formatPlaytime(5400)).toBe("1.5 hrs");
  });
});
