import { describe, expect, it } from "vitest";
import { isBadge, parseReadme, resolveRepoUrl } from "@/server/modules/github/readme";

const ref = { owner: "alice", repo: "space-game", branch: "main", readmePath: "README.md" };

describe("README parsing", () => {
  const md = `# Space Game [![build](https://github.com/alice/space-game/actions/workflows/ci.yml/badge.svg)](https://x)

A fast-paced arcade shooter built with HTML5 canvas and lots of lasers.

![Gameplay](docs/screenshot.png)
![npm](https://img.shields.io/npm/v/space-game.svg)
<img src="./assets/title.gif" alt="Title screen">
![Logo](https://github.com/alice/space-game/blob/main/logo.png)

## Controls

- Arrow keys: move the ship
- Space: fire
- P = pause

Play it here: https://alice.github.io/space-game/ and watch https://www.youtube.com/watch?v=dQw4w9WgXcQ
`;
  const parsed = parseReadme(md, ref);

  it("extracts the title without badges", () => {
    expect(parsed.title).toBe("Space Game");
  });

  it("uses the first real paragraph as the summary", () => {
    expect(parsed.summary).toMatch(/^A fast-paced arcade shooter/);
  });

  it("resolves relative and blob image URLs to raw files and drops badges", () => {
    const urls = parsed.images.map((i) => i.url);
    expect(urls).toContain("https://raw.githubusercontent.com/alice/space-game/main/docs/screenshot.png");
    expect(urls).toContain("https://raw.githubusercontent.com/alice/space-game/main/assets/title.gif");
    expect(urls).toContain("https://raw.githubusercontent.com/alice/space-game/main/logo.png");
    expect(urls.some((u) => u.includes("shields.io"))).toBe(false);
  });

  it("extracts documented controls", () => {
    expect(parsed.controls).toEqual(
      expect.arrayContaining([
        { keys: "Arrow keys", action: "move the ship" },
        { keys: "Space", action: "fire" },
        { keys: "P", action: "pause" },
      ]),
    );
  });

  it("finds browser demo and video links", () => {
    expect(parsed.demoLinks).toContain("https://alice.github.io/space-game/");
    expect(parsed.videoUrls[0]).toMatch(/youtube\.com/);
  });

  it("sanitizes HTML output", () => {
    const evil = parseReadme(`Hello <script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))`, ref);
    expect(evil.html).not.toMatch(/<script|onerror|javascript:/i);
  });

  it("recognizes badges", () => {
    expect(isBadge("https://img.shields.io/badge/a-b-c")).toBe(true);
    expect(isBadge("https://raw.githubusercontent.com/a/b/main/shot.png")).toBe(false);
  });

  it("resolves parent-relative paths from nested READMEs", () => {
    expect(resolveRepoUrl("../img/a.png", { ...ref, readmePath: "docs/README.md" })).toBe("https://raw.githubusercontent.com/alice/space-game/main/img/a.png");
  });
});
