import type { LicenseCheck } from "@/server/db/schema";

/**
 * Licenses that permit GameDeck's intended use: redistributing (hosting) an unmodified build
 * with attribution and the license notice preserved. Anything not on this list — including
 * "no license", NOASSERTION without a recognisable license file, and non-commercial or
 * no-derivatives Creative Commons licenses — is NOT treated as permitting redistribution.
 */
const PERMITTED: Record<string, { name: string; notice: boolean; copyleft?: boolean }> = {
  MIT: { name: "MIT License", notice: true },
  "MIT-0": { name: "MIT No Attribution", notice: false },
  "Apache-2.0": { name: "Apache License 2.0", notice: true },
  "BSD-2-Clause": { name: 'BSD 2-Clause "Simplified" License', notice: true },
  "BSD-3-Clause": { name: 'BSD 3-Clause "New" or "Revised" License', notice: true },
  "0BSD": { name: "BSD Zero Clause License", notice: false },
  ISC: { name: "ISC License", notice: true },
  Zlib: { name: "zlib License", notice: true },
  Unlicense: { name: "The Unlicense", notice: false },
  "CC0-1.0": { name: "Creative Commons Zero v1.0 Universal", notice: false },
  "CC-BY-4.0": { name: "Creative Commons Attribution 4.0", notice: true },
  "CC-BY-SA-4.0": { name: "Creative Commons Attribution Share Alike 4.0", notice: true, copyleft: true },
  WTFPL: { name: "Do What The F*ck You Want To Public License", notice: false },
  "MPL-2.0": { name: "Mozilla Public License 2.0", notice: true, copyleft: true },
  "GPL-2.0": { name: "GNU General Public License v2.0", notice: true, copyleft: true },
  "GPL-3.0": { name: "GNU General Public License v3.0", notice: true, copyleft: true },
  "LGPL-2.1": { name: "GNU Lesser General Public License v2.1", notice: true, copyleft: true },
  "LGPL-3.0": { name: "GNU Lesser General Public License v3.0", notice: true, copyleft: true },
  "AGPL-3.0": { name: "GNU Affero General Public License v3.0", notice: true, copyleft: true },
  "Artistic-2.0": { name: "Artistic License 2.0", notice: true },
  "BSL-1.0": { name: "Boost Software License 1.0", notice: true },
  "EUPL-1.2": { name: "European Union Public License 1.2", notice: true, copyleft: true },
};

/**
 * Restrictions that can sit next to (or inside) an otherwise permitted license, typically for art,
 * music or sound assets. Patterns use whole words so that standard license bodies don't trip them
 * (GPL-3.0 says "noncommercially" in section 6, and BSD/MIT notices often say
 * "Copyright (c) … All rights reserved." before granting permission).
 */
const ASSET_WORDS = /\b(assets?|art(work)?|graphics?|images?|sprites?|textures?|models?|sounds?|music|audio|fonts?|levels?|maps?)\b/i;
const NOT_PERMITTED_HINTS: { test: (text: string, knownLicense: boolean) => boolean; note: string }[] = [
  {
    // "commercial or non-commercial" (e.g. the Unlicense) grants both, so those pairs are ignored.
    test: (t) =>
      /\bnon-?commercial\b|\bCC[- ]BY[- ]NC\b|creativecommons\.org\/licenses\/by-nc/i.test(
        t.replace(/\b(non-?)?commercial\s+(or|and|and\/or)\s+(non-?)?commercial\b/gi, ""),
      ),
    note: "License text restricts commercial use (NonCommercial); hosting needs explicit permission.",
  },
  {
    test: (t) => /\bno-?derivatives\b|\bno ?derivs\b|\bCC[- ]BY[- ]ND\b|creativecommons\.org\/licenses\/by-nd/i.test(t),
    note: "Part of the work is under a NoDerivatives license: an administrator must confirm it is hosted unmodified with attribution.",
  },
  {
    // Under a known license this only counts when the same paragraph is about assets
    // ("The music and artwork are © Jane Doe. All rights reserved."), not the usual copyright line.
    test: (t, known) =>
      [...t.matchAll(/all rights reserved/gi)].some((m) => {
        if (!known) return true;
        const before = t.slice(Math.max(0, m.index - 240), m.index);
        const paragraph = before.split(/\n\s*\n/).pop() ?? "";
        return ASSET_WORDS.test(paragraph);
      }),
    note: 'License text says "All rights reserved" for part of the work.',
  },
];

/** Recognise a license from its text when GitHub could not (NOASSERTION / missing). */
export function detectLicenseFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ");
  // The GNU licenses reference each other in their bodies, so go by whichever title appears first.
  const gnu = [
    { re: /GNU AFFERO GENERAL PUBLIC LICENSE/i, id: () => "AGPL-3.0" },
    { re: /GNU LESSER GENERAL PUBLIC LICENSE/i, id: (rest: string) => (/Version 3/i.test(rest.slice(0, 200)) ? "LGPL-3.0" : "LGPL-2.1") },
    { re: /GNU (LIBRARY )?GENERAL PUBLIC LICENSE/i, id: (rest: string) => (/Version 3/i.test(rest.slice(0, 200)) ? "GPL-3.0" : /Version 2/i.test(rest.slice(0, 200)) ? "GPL-2.0" : null) },
  ]
    .map((g) => ({ ...g, at: t.search(g.re) }))
    .filter((g) => g.at >= 0)
    .sort((a, b) => a.at - b.at)[0];
  if (gnu && gnu.at < 400) return gnu.id(t.slice(gnu.at));
  if (/Mozilla Public License,? Version 2\.0/i.test(t)) return "MPL-2.0";
  if (/Apache License,? Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/free and unencumbered software released into the public domain/i.test(t)) return "Unlicense";
  if (/CC0 1\.0 Universal/i.test(t)) return "CC0-1.0";
  if (/DO WHAT THE F\*?U?C?K? YOU WANT TO PUBLIC LICENSE/i.test(t)) return "WTFPL";
  if (/Boost Software License/i.test(t)) return "BSL-1.0";
  if (/Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(t)) {
    return /The above copyright notice and this permission notice shall be included/i.test(t) ? "MIT" : "MIT-0";
  }
  if (/Permission to use, copy, modify, and\/?(or)? distribute this software for any purpose with or without fee is hereby granted/i.test(t)) {
    return /THE SOFTWARE IS PROVIDED "AS IS"/i.test(t) && !/copyright notice and this permission notice appear/i.test(t) ? "0BSD" : "ISC";
  }
  if (/Redistribution and use in source and binary forms, with or without modification, are permitted/i.test(t)) {
    return /Neither the name|endorse or promote products/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  }
  if (/This software is provided ['‘’"]as-is['‘’"], without any express or implied warranty/i.test(t) && /Altered source versions must be plainly marked/i.test(t)) {
    return "Zlib";
  }
  if (/Attribution 4\.0 International/i.test(t) && !/NonCommercial|NoDerivatives/i.test(t)) {
    return /ShareAlike/i.test(t) ? "CC-BY-SA-4.0" : "CC-BY-4.0";
  }
  return null;
}

export function normalizeSpdx(spdx: string | null | undefined): string | null {
  if (!spdx) return null;
  const s = spdx.trim();
  if (!s || s === "NOASSERTION" || s === "NONE" || s === "other") return null;
  // GitHub returns e.g. "GPL-3.0" rather than "GPL-3.0-only"/"-or-later".
  return s.replace(/-(only|or-later)$/, "").replace(/\+$/, "");
}

export function licenseName(spdx: string | null): string | null {
  if (!spdx) return null;
  return PERMITTED[spdx]?.name ?? spdx;
}

export function evaluateLicense(input: { githubSpdx?: string | null; licenseText?: string | null; adminSpdx?: string | null }): LicenseCheck {
  const notes: string[] = [];
  let spdx: string | null = null;
  let source: LicenseCheck["source"] = "none";

  if (input.adminSpdx) {
    spdx = normalizeSpdx(input.adminSpdx);
    source = "admin";
    notes.push("License confirmed manually by an administrator.");
  } else {
    const fromGithub = normalizeSpdx(input.githubSpdx);
    if (fromGithub) {
      spdx = fromGithub;
      source = "github";
    } else {
      const detected = detectLicenseFromText(input.licenseText);
      if (detected) {
        spdx = detected;
        source = "file";
        notes.push(`GitHub did not identify the license; the license file matches ${detected}.`);
      } else if (input.licenseText) {
        notes.push("A license file exists but could not be identified automatically.");
      } else {
        notes.push("No license found. A public repository does not grant redistribution rights.");
      }
    }
  }

  const known = spdx ? PERMITTED[spdx] : undefined;
  const text = input.licenseText ?? "";
  const hits = text ? NOT_PERMITTED_HINTS.filter((h) => h.test(text, Boolean(known))) : [];
  for (const hint of hits) notes.push(hint.note);
  // An administrator's confirmation covers restrictions they have reviewed.
  const restricted = hits.length > 0 && source !== "admin";
  const permitsRedistribution = Boolean(known) && !restricted;

  if (spdx && !known) notes.push(`${spdx} is not on GameDeck's list of licenses that permit hosting.`);
  if (known?.copyleft) notes.push("Copyleft license: keep the license text and a link to the corresponding source.");
  if (known?.notice) notes.push("Attribution and the license notice must be preserved.");

  return {
    spdx,
    source,
    permitsRedistribution,
    requiresNotice: known?.notice ?? true,
    notes,
  };
}

export const PERMITTED_LICENSES = Object.keys(PERMITTED);
