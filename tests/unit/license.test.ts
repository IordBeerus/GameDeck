import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectLicenseFromText, evaluateLicense, normalizeSpdx } from "@/server/modules/github/license";

const MIT = `MIT License\n\nCopyright (c) 2018 Someone\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction... The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.`;
const GPL3 = `GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n... 13. Use with the GNU Affero General Public License. Notwithstanding any other provision...`;
const AGPL = `GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007`;

describe("license detection", () => {
  it("identifies common license texts", () => {
    expect(detectLicenseFromText(MIT)).toBe("MIT");
    expect(detectLicenseFromText(AGPL)).toBe("AGPL-3.0");
    expect(detectLicenseFromText("This is free and unencumbered software released into the public domain.")).toBe("Unlicense");
    expect(detectLicenseFromText("Mozilla Public License Version 2.0\n=====")).toBe("MPL-2.0");
    expect(detectLicenseFromText("This software is provided 'as-is', without any express or implied warranty. ... 2. Altered source versions must be plainly marked as such")).toBe("Zlib");
  });

  it("does not mistake GPL-3.0 (which mentions the Affero license in its body) for AGPL", () => {
    expect(detectLicenseFromText(GPL3)).toBe("GPL-3.0");
  });

  it("normalizes GitHub SPDX identifiers", () => {
    expect(normalizeSpdx("NOASSERTION")).toBeNull();
    expect(normalizeSpdx("GPL-3.0-or-later")).toBe("GPL-3.0");
    expect(normalizeSpdx("MIT")).toBe("MIT");
  });
});

describe("license evaluation", () => {
  it("permits hosting for permissive and copyleft licenses with notes", () => {
    const r = evaluateLicense({ githubSpdx: "GPL-3.0", licenseText: GPL3 });
    expect(r.permitsRedistribution).toBe(true);
    expect(r.requiresNotice).toBe(true);
    expect(r.notes.join(" ")).toMatch(/Copyleft/);
  });

  it("falls back to the license file when GitHub reports NOASSERTION", () => {
    const r = evaluateLicense({ githubSpdx: "NOASSERTION", licenseText: MIT });
    expect(r.spdx).toBe("MIT");
    expect(r.source).toBe("file");
    expect(r.permitsRedistribution).toBe(true);
  });

  it("refuses repositories without a license", () => {
    const r = evaluateLicense({ githubSpdx: null, licenseText: null });
    expect(r.permitsRedistribution).toBe(false);
    expect(r.notes.join(" ")).toMatch(/does not grant redistribution rights/);
  });

  it("refuses non-commercial terms even under a known identifier", () => {
    const r = evaluateLicense({ githubSpdx: "CC-BY-4.0", licenseText: "Attribution-NonCommercial 4.0 International" });
    expect(r.permitsRedistribution).toBe(false);
  });

  it("respects an administrator override", () => {
    const r = evaluateLicense({ githubSpdx: null, licenseText: "custom", adminSpdx: "MIT" });
    expect(r.source).toBe("admin");
    expect(r.permitsRedistribution).toBe(true);
  });
});

describe("license evaluation against real license files", () => {
  // License texts recorded from the seed repositories (seed/catalog-snapshot.json).
  const snapshot = JSON.parse(readFileSync(path.join(process.cwd(), "seed/catalog-snapshot.json"), "utf8")) as {
    repos: { fullName: string; licenseSpdx: string | null; licenseText: string | null }[];
  };

  it("permits every seed license except the one with NoDerivatives sound effects", () => {
    const results = Object.fromEntries(
      snapshot.repos.map((r) => [r.fullName, evaluateLicense({ githubSpdx: r.licenseSpdx, licenseText: r.licenseText }).permitsRedistribution]),
    );
    const refused = Object.entries(results).filter(([, ok]) => !ok).map(([name]) => name);
    expect(refused).toEqual(["jakesgordon/javascript-breakout"]);
  });

  it("does not treat the GPL's own wording as a NonCommercial restriction", () => {
    const thwaite = snapshot.repos.find((r) => r.fullName === "pinobatch/thwaite-nes")!;
    expect(thwaite.licenseText).toMatch(/noncommercially/);
    const r = evaluateLicense({ githubSpdx: thwaite.licenseSpdx, licenseText: thwaite.licenseText });
    expect(r.permitsRedistribution).toBe(true);
    expect(r.notes.join(" ")).not.toMatch(/NonCommercial/);
  });

  it("flags NoDerivatives assets for review, and an administrator can confirm them", () => {
    const breakout = snapshot.repos.find((r) => r.fullName === "jakesgordon/javascript-breakout")!;
    const auto = evaluateLicense({ githubSpdx: breakout.licenseSpdx, licenseText: breakout.licenseText });
    expect(auto.spdx).toBe("MIT");
    expect(auto.notes.join(" ")).toMatch(/NoDerivatives/);
    expect(evaluateLicense({ adminSpdx: "MIT", licenseText: breakout.licenseText }).permitsRedistribution).toBe(true);
  });

  it("accepts the standard 'All rights reserved' copyright line in BSD licenses but not on assets", () => {
    const bsd = `Copyright (c) 2015, Jane Doe\nAll rights reserved.\n\nRedistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: ... Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products ...`;
    expect(evaluateLicense({ githubSpdx: "BSD-3-Clause", licenseText: bsd }).permitsRedistribution).toBe(true);
    const withArt = `${MIT}\n\nThe music and artwork are © 2015 Jane Doe. All rights reserved.`;
    expect(evaluateLicense({ githubSpdx: "MIT", licenseText: withArt }).permitsRedistribution).toBe(false);
  });

  it("catches Creative Commons NonCommercial links", () => {
    const t = `${MIT}\n\nSprites: https://creativecommons.org/licenses/by-nc-sa/4.0/`;
    expect(evaluateLicense({ githubSpdx: "MIT", licenseText: t }).permitsRedistribution).toBe(false);
  });
});
