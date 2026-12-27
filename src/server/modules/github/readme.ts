import sanitizeHtml from "sanitize-html";
import { isBadge, parseReadmeWith, resolveLink, resolveRepoUrl, type ParsedReadme, type RepoRef } from "./readme-core";

export * from "./readme-core";

const sanitizeOptions = (ref: RepoRef, rawBase: string): sanitizeHtml.IOptions => ({
  allowedTags: [
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "blockquote", "pre", "code", "ul", "ol", "li", "strong", "em", "b", "i",
    "del", "a", "img", "table", "thead", "tbody", "tr", "th", "td", "details", "summary", "kbd", "sup", "sub",
  ],
  allowedAttributes: { a: ["href", "title"], img: ["src", "alt", "title", "width", "height"], th: ["align"], td: ["align"] },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href ? resolveLink(attribs.href, ref) : undefined;
      return { tagName, attribs: { ...(href ? { href } : {}), rel: "noopener noreferrer nofollow", target: "_blank" } };
    },
    img: (tagName, attribs) => {
      const src = attribs.src ? resolveRepoUrl(attribs.src, ref, rawBase) : null;
      return { tagName, attribs: { ...attribs, ...(src ? { src } : {}), loading: "lazy", referrerpolicy: "no-referrer" } };
    },
    h1: "h2",
  },
  exclusiveFilter: (frame) => frame.tag === "img" && (!frame.attribs.src || isBadge(frame.attribs.src)),
});

export function parseReadme(markdown: string, ref: RepoRef, options: { rawBase?: string } = {}): ParsedReadme {
  const rawBase = options.rawBase ?? "https://raw.githubusercontent.com";
  return parseReadmeWith(markdown, ref, (html) => sanitizeHtml(html, sanitizeOptions(ref, rawBase)), options);
}
