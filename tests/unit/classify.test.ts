import { describe, expect, it } from "vitest";
import { classifyRepository, findStaticBuild, type ClassifyInput } from "@/server/modules/github/classify";

const base: ClassifyInput = { name: "game", description: "A browser game", topics: [], language: "JavaScript", homepage: null, hasPages: false, defaultBranch: "main", trees: {}, releases: [], readme: null };
const files = (...paths: string[]) => paths.map((path) => ({ path, size: 1000 }));

describe("game classification", () => {
  it("detects a static HTML5 game at the repository root", () => {
    const c = classifyRepository({ ...base, topics: ["html5-game"], trees: { main: files("index.html", "js/game.js", "css/app.css") } });
    expect(c.kind).toBe("html5");
    expect(c.adapter).toBe("html5-static");
    expect(c.build).toEqual({ type: "html5", ref: "main", path: "", entry: "index.html" });
  });

  it("prefers the gh-pages branch", () => {
    const c = classifyRepository({ ...base, trees: { main: files("src/main.ts", "package.json"), "gh-pages": files("index.html", "bundle.js") } });
    expect(c.build).toMatchObject({ type: "html5", ref: "gh-pages" });
  });

  it("finds prebuilt dist/ or docs/ folders", () => {
    expect(findStaticBuild(["package.json", "src/index.html", "dist/index.html", "dist/app.js"])?.path).toBe("dist");
  });

  it("refuses projects that need a build step", () => {
    const c = classifyRepository({ ...base, trees: { main: files("index.html", "package.json", "src/main.ts") } });
    expect(c.adapter).toBe("none");
    expect(c.unsupportedReason).toMatch(/does not compile/);
  });

  it("detects NES homebrew from a release asset", () => {
    const c = classifyRepository({
      ...base,
      language: "Assembly",
      description: "Homebrew puzzle game for NES",
      releases: [{ tag: "v1.0", name: "v1", publishedAt: "2020-01-01T00:00:00Z", body: "", url: null, assets: [{ name: "puzzle.nes", size: 40976, url: "https://example/puzzle.nes" }] }],
    });
    expect(c.kind).toBe("retro");
    expect(c.platform).toBe("nes");
    expect(c.adapter).toBe("nes-jsnes");
    expect(c.build).toMatchObject({ type: "rom", source: "release", asset: "puzzle.nes" });
  });

  it("detects a committed Game Boy ROM and ignores test ROMs", () => {
    const c = classifyRepository({ ...base, language: "C", trees: { main: files("tests/cpu.gb", "rom/flooder.gb", "src/main.c") } });
    expect(c.build).toMatchObject({ type: "rom", system: "gb", source: "repo", path: "rom/flooder.gb" });
    expect(c.adapter).toBe("gb-wasmboy");
  });

  it("marks retro repositories without ROMs as unplayable", () => {
    const c = classifyRepository({ ...base, language: "C", topics: ["gameboy", "homebrew"], trees: { main: files("main.c", "Makefile") } });
    expect(c.adapter).toBe("none");
    expect(c.platform).toBe("gb");
  });

  it("rejects Unity and Godot exports (GameDeck only hosts HTML5 and retro games)", () => {
    expect(classifyRepository({ ...base, trees: { main: files("index.html", "Build/game.loader.js", "Build/game.data.unityweb") } }).unsupportedReason).toMatch(/Unity/);
    expect(classifyRepository({ ...base, trees: { main: files("project.godot", "index.html") } }).unsupportedReason).toMatch(/Godot/);
  });

  it("does not treat emulators as games", () => {
    const c = classifyRepository({ ...base, name: "fastnes", description: "A NES emulator in JavaScript", trees: { main: files("roms/test.nes", "index.html") } });
    expect(c.adapter).toBe("none");
  });
});
