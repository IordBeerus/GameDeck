/** README parsing without an HTML sanitizer, so it runs in Node and in browsers (the offline edition). */
import { marked, type Token, type Tokens } from "marked";

export type RepoRef = { owner: string; repo: string; branch: string; readmePath?: string | null };
export type ReadmeImage = { url: string; alt: string; sourceUrl: string };
export type ReadmeControl = { action: string; keys: string };
export type ParsedReadme = {
  title: string | null;
  summary: string | null;
  html: string;
  images: ReadmeImage[];
  demoLinks: string[];
  controls: ReadmeControl[];
  videoUrls: string[];
};

const BADGE_PATTERNS = [
  /shields\.io/i,
  /badgen\.net/i,
  /badge\.fury\.io/i,
  /travis-ci\.(org|com)/i,
  /circleci\.com/i,
  /codecov\.io/i,
  /coveralls\.io/i,
  /david-dm\.org/i,
  /gitter\.im/i,
  /ko-fi\.com/i,
  /buymeacoffee\.com/i,
  /paypal(objects)?\.com/i,
  /patreon\.com/i,
  /liberapay\.com/i,
  /opencollective\.com/i,
  /snyk\.io/i,
  /sonarcloud\.io/i,
  /herokucdn\.com/i,
  /deploy-button/i,
  /\/badge(s)?[/.?]/i,
  /badge\.svg/i,
  /\/workflows\/.+\/badge/i,
  /api\.netlify\.com/i,
  /forthebadge\.com/i,
  /img\.youtube\.com/i,
  /hits\.seeyoufarm\.com/i,
  /visitor-badge/i,
  /komarev\.com/i,
  /star-history\.com/i,
  /contrib\.rocks/i,
];

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i;

export function isBadge(url: string) {
  return BADGE_PATTERNS.some((re) => re.test(url));
}

/** Resolve a (possibly relative) README link to an absolute URL that serves the raw file. */
export function resolveRepoUrl(raw: string, ref: RepoRef, rawBase = "https://raw.githubusercontent.com"): string | null {
  let url = raw.trim().replace(/^<|>$/g, "");
  if (!url || url.startsWith("#") || url.startsWith("data:") || url.startsWith("mailto:")) return null;
  if (url.startsWith("//")) url = `https:${url}`;
  const blob = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/]+)\/(.+)$/i);
  if (blob) return `${rawBase}/${blob[1]}/${blob[2]}/${blob[3]}/${blob[4].split("#")[0]}`;
  if (/^https?:\/\//i.test(url)) return url;
  // relative to README location
  const readmeDir = (ref.readmePath ?? "README.md").split("/").slice(0, -1).join("/");
  const clean = url.split("#")[0].replace(/^\.\//, "");
  const joined = clean.startsWith("/") ? clean.slice(1) : [readmeDir, clean].filter(Boolean).join("/");
  const normalized: string[] = [];
  for (const part of joined.split("/")) {
    if (part === "..") normalized.pop();
    else if (part !== ".") normalized.push(part);
  }
  return `${rawBase}/${ref.owner}/${ref.repo}/${ref.branch}/${normalized.map(encodeURIComponent).join("/")}`;
}

function plain(markdownInline: string): string {
  return markdownInline
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[\s*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`~]/g, "")
    .replace(/:[a-z0-9_+-]+:/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function collectImages(markdown: string): { url: string; alt: string }[] {
  const out: { url: string; alt: string }[] = [];
  const md = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = md.exec(markdown))) out.push({ alt: m[1], url: m[2] });
  const refs = new Map<string, string>();
  const refDef = /^\s*\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'][^"']*["'])?\s*$/gm;
  while ((m = refDef.exec(markdown))) refs.set(m[1].toLowerCase(), m[2]);
  const refUse = /!\[([^\]]*)\]\[([^\]]*)\]/g;
  while ((m = refUse.exec(markdown))) {
    const key = (m[2] || m[1]).toLowerCase();
    const url = refs.get(key);
    if (url) out.push({ alt: m[1], url });
  }
  const html = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  while ((m = html.exec(markdown))) {
    const alt = m[0].match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] ?? "";
    out.push({ alt, url: m[1] });
  }
  return out;
}

const CONTROL_HEADING = /\b(controls?|how to play|keys|keyboard|instructions|gameplay|playing)\b/i;
const KEY_WORDS = /\b(arrow|wasd|space|spacebar|enter|return|shift|ctrl|control|alt|esc|escape|mouse|click|tap|swipe|touch|key|keys|[a-z]\s*\/\s*[a-z]|button|joystick|gamepad|pause|p\b)/i;

function extractControls(tokens: Token[]): ReadmeControl[] {
  const controls: ReadmeControl[] = [];
  let inSection = false;
  let sectionDepth = 0;
  for (const tok of tokens) {
    if (tok.type === "heading") {
      const h = tok as Tokens.Heading;
      if (CONTROL_HEADING.test(h.text)) {
        inSection = true;
        sectionDepth = h.depth;
        continue;
      }
      if (inSection && h.depth <= sectionDepth) inSection = false;
    }
    if (!inSection) continue;
    if (tok.type === "list") {
      for (const item of (tok as Tokens.List).items) {
        const text = plain(item.text);
        const pair = text.match(/^(.{1,60}?)\s*(?:[:=–—-]|\bto\b)\s+(.{2,120})$/);
        if (pair && KEY_WORDS.test(text)) {
          const [left, right] = [pair[1].trim(), pair[2].trim()];
          const leftIsKey = KEY_WORDS.test(left);
          controls.push(leftIsKey ? { keys: left, action: right } : { keys: right, action: left });
        }
      }
    }
    if (tok.type === "table") {
      const t = tok as Tokens.Table;
      for (const row of t.rows) {
        if (row.length < 2) continue;
        const a = plain(row[0].text);
        const b = plain(row[1].text);
        if (!a || !b) continue;
        controls.push(KEY_WORDS.test(a) ? { keys: a, action: b } : { keys: b, action: a });
      }
    }
    if (tok.type === "paragraph") {
      for (const line of (tok as Tokens.Paragraph).text.split(/\n/)) {
        const text = plain(line);
        const pair = text.match(/^(.{1,40}?)\s*[:=–—-]\s+(.{2,100})$/);
        if (pair && KEY_WORDS.test(pair[1])) controls.push({ keys: pair[1].trim(), action: pair[2].trim() });
      }
    }
    if (controls.length >= 16) break;
  }
  const seen = new Set<string>();
  return controls.filter((c) => {
    const key = `${c.keys}|${c.action}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function resolveLink(href: string, ref: RepoRef) {
  if (/^(https?:|mailto:)/i.test(href)) return href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href.trim())) return undefined; // javascript:, data:, vbscript: … are dropped
  if (href.startsWith("#")) return `https://github.com/${ref.owner}/${ref.repo}#readme`;
  const readmeDir = (ref.readmePath ?? "README.md").split("/").slice(0, -1).join("/");
  const path = [readmeDir, href.replace(/^\.\//, "")].filter(Boolean).join("/");
  return `https://github.com/${ref.owner}/${ref.repo}/blob/${ref.branch}/${path}`;
}

/** Parses a README; `sanitize` receives the rendered HTML and must return safe HTML. */
export function parseReadmeWith(markdown: string, ref: RepoRef, sanitize: (html: string) => string, options: { rawBase?: string } = {}): ParsedReadme {
  const rawBase = options.rawBase ?? "https://raw.githubusercontent.com";
  const md = markdown.replace(/\r\n/g, "\n").slice(0, 200_000);
  const tokens = marked.lexer(md);

  let title: string | null = null;
  let summary: string | null = null;
  for (const tok of tokens) {
    if (!title && tok.type === "heading" && (tok as Tokens.Heading).depth <= 2) {
      const t = plain((tok as Tokens.Heading).text);
      if (t && t.length <= 80) title = t;
    }
    if (!summary && tok.type === "paragraph") {
      const t = plain((tok as Tokens.Paragraph).text);
      if (t.length >= 25 && !/^(build|install|npm|yarn|license|copyright)/i.test(t)) summary = t;
    }
    if (title && summary) break;
  }

  const seen = new Set<string>();
  const images: ReadmeImage[] = [];
  for (const img of collectImages(md)) {
    const resolved = resolveRepoUrl(img.url, ref, rawBase);
    if (!resolved || isBadge(resolved) || seen.has(resolved)) continue;
    const isGithubAttachment = /github\.com\/user-attachments\/assets\//i.test(resolved) || /user-images\.githubusercontent\.com/i.test(resolved);
    if (!IMAGE_EXT.test(resolved) && !isGithubAttachment) continue;
    if (/\.svg(\?|$)/i.test(resolved)) continue;
    seen.add(resolved);
    images.push({ url: resolved, alt: plain(img.alt).slice(0, 140), sourceUrl: img.url });
  }

  const links = [...md.matchAll(/\bhttps?:\/\/[^\s)"'<>\]]+/g)].map((m) => m[0].replace(/[.,;]+$/, ""));
  const demoLinks = [...new Set(links.filter((l) => /\.github\.io\b|itch\.io|netlify\.app|vercel\.app|pages\.dev|\/play\b|\/demo\b/i.test(l) && !isBadge(l)))].slice(0, 8);
  const videoUrls = [...new Set(links.filter((l) => /(youtube\.com\/watch\?v=|youtu\.be\/|vimeo\.com\/\d+)/i.test(l)))].slice(0, 3);

  const html = sanitize(marked.parse(md, { async: false, gfm: true }) as string);

  return { title, summary, html, images: images.slice(0, 12), demoLinks, controls: extractControls(tokens), videoUrls };
}
