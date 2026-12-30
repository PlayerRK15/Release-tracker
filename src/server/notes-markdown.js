import sanitizeHtml from "sanitize-html";
import { marked } from "marked";

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "p", "br", "hr",
  "ul", "ol", "li", "blockquote", "pre", "code",
  "strong", "em", "b", "i", "u", "a", "img",
  "table", "thead", "tbody", "tr", "th", "td", "colgroup", "col",
];

const SIZE_VALUE = [/^\d{1,4}(px)?$/];
const MAX_WIDTH_VALUE = [/^\d{1,4}(px|%)?$/, /^100%$/];

function escapeAttr(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function clampSize(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 16 || num > 2400) return 0;
  return num;
}

function imageHtml(alt, src, width, height) {
  const attrs = [`src="${escapeAttr(src)}"`, `alt="${escapeAttr(alt || "说明图片")}"`];
  if (width) attrs.push(`width="${width}"`);
  if (height) attrs.push(`height="${height}"`);
  return `<img ${attrs.join(" ")} />`;
}

export function expandImageSyntax(markdown) {
  let text = String(markdown || "");
  text = text.replace(/!\[([^\]\n]*?)\|(\d{1,4})\]\(([^)\s]+)\)/g, (_m, alt, width, src) =>
    imageHtml(alt, src, clampSize(width)),
  );
  text = text.replace(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\s+=(\d{1,4})x(\d{0,4})\)/g, (_m, alt, src, width, height) =>
    imageHtml(alt, src, clampSize(width), clampSize(height)),
  );
  text = text.replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)\s*\{([^}]+)\}/g, (match, alt, src, attrs) => {
    const width = clampSize((attrs.match(/(?:^|\s)width\s*=\s*["']?(\d{1,4})/i) || [])[1]);
    const height = clampSize((attrs.match(/(?:^|\s)height\s*=\s*["']?(\d{1,4})/i) || [])[1]);
    if (!width && !height) return match;
    return imageHtml(alt, src, width, height);
  });
  return text;
}

export function setImageWidth(markdown, src, width) {
  const size = clampSize(width);
  const target = String(src || "");
  if (!target) return String(markdown || "");
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let text = String(markdown || "");
  const htmlImg = new RegExp(`<img\\b([^>]*?)src=["']${escaped}["']([^>]*)\\/?>`, "i");
  if (htmlImg.test(text)) {
    return text.replace(htmlImg, (_m, before, after) => {
      const attrs = `${before} src="${target}" ${after}`
        .replace(/\swidth\s*=\s*["'][^"']*["']/i, "")
        .replace(/\sstyle\s*=\s*["'][^"']*["']/i, "")
        .replace(/\s+/g, " ")
        .trim();
      return size ? `<img ${attrs} width="${size}" />` : `<img ${attrs} />`;
    });
  }
  const mdImg = new RegExp(`!\\[([^\\]\\n]*)\\]\\(${escaped}\\)(?:\\s*\\{[^}]*\\})?`);
  if (mdImg.test(text)) {
    return text.replace(mdImg, (_m, alt) => (size ? `![${alt}](${target}){width=${size}}` : `![${alt}](${target})`));
  }
  const piped = new RegExp(`!\\[([^\\]\\n]*?)\\|\\d{1,4}\\]\\(${escaped}\\)`);
  if (piped.test(text)) {
    return text.replace(piped, (_m, alt) => (size ? `![${alt}|${size}](${target})` : `![${alt}](${target})`));
  }
  return text;
}

export function renderMarkdown(markdown) {
  const expanded = expandImageSyntax(String(markdown || "").replace(/\u0000/g, "").slice(0, 50_000));
  const html = marked.parse(expanded, { async: false, gfm: true, breaks: true });
  const clean = sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "style"],
      table: ["width", "style"],
      td: ["width", "style", "colspan", "rowspan"],
      th: ["width", "style", "colspan", "rowspan"],
      col: ["width", "style", "span"],
      colgroup: ["width", "style", "span"],
    },
    allowedStyles: {
      img: { width: SIZE_VALUE, height: SIZE_VALUE, "max-width": MAX_WIDTH_VALUE },
      table: { width: MAX_WIDTH_VALUE },
      td: { width: SIZE_VALUE },
      th: { width: SIZE_VALUE },
      col: { width: SIZE_VALUE },
    },
    allowedSchemes: ["http", "https", "data"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer", target: "_blank" }),
    },
  });
  return clean.replace(/<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, "");
}
