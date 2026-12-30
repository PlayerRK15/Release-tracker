import { expandImageSyntax, renderMarkdown, setImageWidth } from "../../server/notes-markdown.js";

export { expandImageSyntax, renderMarkdown, setImageWidth };

export function previewHtml(markdown, rewriteUrl) {
  const html = renderMarkdown(markdown);
  if (!rewriteUrl) return html;
  return html.replace(/(src|href)="(\/uploads\/[^"]+)"/g, (_m, attr, url) => `${attr}="${rewriteUrl(url)}"`);
}
