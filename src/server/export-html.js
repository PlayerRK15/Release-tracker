import fs from "node:fs";
import path from "node:path";
import { getUploadDir } from "./db.js";
import { listArtifacts, parseNotes, serializeNotes } from "./serialize.js";

const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function embedUploads(html) {
  return String(html || "").replace(/(src|href)="(\/uploads\/([^"]+))"/g, (match, attr, _url, filename) => {
    const safeName = path.basename(filename);
    const file = path.join(getUploadDir(), safeName);
    if (!fs.existsSync(file)) return match;
    const ext = path.extname(safeName).toLowerCase();
    const mime = MIME[ext];
    if (!mime) return match;
    const data = fs.readFileSync(file).toString("base64");
    return `${attr}="data:${mime};base64,${data}"`;
  });
}

function renderGroups(groups) {
  return (groups || [])
    .filter((group) => String(group.content || "").trim() || String(group.html || "").trim())
    .map(
      (group) => `<section class="group">
        <h3>${escapeHtml(group.title || "更新说明")}</h3>
        <div class="markdown">${embedUploads(group.html || "")}</div>
      </section>`,
    )
    .join("\n");
}

function renderArtifacts(artifacts) {
  if (!artifacts?.length) return "<p class=\"muted\">暂无安装包链接</p>";
  return `<ul class="artifacts">${artifacts
    .map((item) => {
      const label = escapeHtml(item.label || item.platform || "安装包");
      const meta = escapeHtml([item.platform, item.arch].filter(Boolean).join(" · "));
      return `<li><a href="${escapeHtml(item.url)}">${label}</a> <span class="muted">${meta}</span></li>`;
    })
    .join("")}</ul>`;
}

function renderRelease(software, row, { includeInternal = false } = {}) {
  const notes = serializeNotes(parseNotes(row.notes));
  const internal = includeInternal ? serializeNotes(parseNotes(row.internal_notes)) : [];
  const status = row.status === "published" ? "已发布" : "草稿";
  return `<article class="release">
    <header>
      <h2>v${escapeHtml(row.version)}</h2>
      <p class="muted">${escapeHtml(status)} · ${escapeHtml(formatDate(row.released_at))}</p>
    </header>
    ${renderGroups(notes)}
    ${
      includeInternal && internal.some((group) => String(group.content || "").trim())
        ? `<section class="internal"><h3>内部更新内容</h3>${renderGroups(internal)}</section>`
        : ""
    }
    <section class="group">
      <h3>安装包</h3>
      ${renderArtifacts(listArtifacts(row.id))}
    </section>
  </article>`;
}

export function safeFilename(value) {
  return String(value || "export")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 80) || "export";
}

export function buildReleaseHtml({ software, releases, includeInternal = false }) {
  const title = `${software.name} 版本说明`;
  const body = releases.map((row) => renderRelease(software, row, { includeInternal })).join("\n");
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; background: #f2f3f5; color: #1f2329; font: 14px/1.65 "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
    main { max-width: 880px; margin: 0 auto; padding: 32px 20px 48px; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    h2 { margin: 0; font-size: 22px; }
    h3 { margin: 16px 0 8px; font-size: 15px; }
    .muted { color: #646a73; }
    .release, .internal { background: #fff; border-radius: 12px; padding: 20px; margin-top: 16px; }
    .internal { background: #f7f8fa; }
    .markdown img { max-width: 100%; height: auto; border-radius: 8px; }
    .markdown table { border-collapse: collapse; }
    .markdown th, .markdown td { border: 1px solid rgba(8,20,56,.08); padding: 6px 8px; }
    .artifacts { padding-left: 18px; }
    a { color: #347d1a; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(software.name)}</h1>
    <p class="muted">${escapeHtml(software.summary || "版本说明导出")}</p>
    ${body}
  </main>
</body>
</html>`;
}
