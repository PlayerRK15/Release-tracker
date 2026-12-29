import sanitizeHtml from "sanitize-html";
import { marked } from "marked";

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "p", "br", "hr",
  "ul", "ol", "li", "blockquote", "pre", "code",
  "strong", "em", "b", "i", "u", "a", "img",
  "table", "thead", "tbody", "tr", "th", "td",
];

export function sanitizeMarkdown(input) {
  return String(input || "").replace(/\u0000/g, "").slice(0, 50_000);
}

export function renderMarkdown(markdown) {
  const html = marked.parse(sanitizeMarkdown(markdown), { async: false, gfm: true, breaks: true });
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title"],
    },
    allowedSchemes: ["http", "https", "data"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer", target: "_blank" }),
    },
  });
}

export function isHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function slugify(name) {
  const base = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base || `software-${Date.now()}`;
}

export function compareVersion(a, b) {
  const parse = (value) =>
    String(value || "")
      .replace(/^v/i, "")
      .split(/[.+_-]/)
      .map((part) => {
        const num = Number(part);
        return Number.isFinite(num) && String(num) === part ? num : part;
      });
  const left = parse(a);
  const right = parse(b);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const lv = left[i] ?? 0;
    const rv = right[i] ?? 0;
    if (lv === rv) continue;
    if (typeof lv === "number" && typeof rv === "number") return lv - rv;
    return String(lv).localeCompare(String(rv), "en", { numeric: true });
  }
  return 0;
}
