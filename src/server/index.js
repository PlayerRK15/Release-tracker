import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import YAML from "yaml";
import { db, getUploadDir, nowIso } from "./db.js";
import {
  isPublisherUser,
  isSystemAdmin,
  publicUser,
  requireAdmin,
  requirePublisher,
  requireUser,
  seedDevPublisher,
} from "./auth.js";
import { compareVersion, isHttpUrl, sanitizeMarkdown, slugify } from "./sanitize.js";
import { decodeImageData, fetchImageBuffer, saveImageBuffer } from "./upload-image.js";
import { listReleases, serializeRelease, serializeSoftware } from "./serialize.js";
import { buildReleaseHtml, safeFilename } from "./export-html.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");
if (process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_AUTH !== "0") {
  process.env.ALLOW_DEV_AUTH = process.env.ALLOW_DEV_AUTH || "1";
}

const port = Number(process.env.PORT || 3000);
const uploadDir = getUploadDir();

seedDevPublisher();

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "8mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.mimetype);
    cb(ok ? null : new Error("仅支持 JPG / PNG / GIF / WEBP 图片"), ok);
  },
});

function sendError(res, status, message) {
  res.status(status).json({ error: message });
}

function uniqueSlug(base, excludeId = 0) {
  let slug = base;
  let i = 2;
  while (true) {
    const row = db.prepare("SELECT id FROM software WHERE slug = ?").get(slug);
    if (!row || row.id === excludeId) return slug;
    slug = `${base}-${i}`;
    i += 1;
  }
}

function normalizeNotes(input, { allowEmpty = false } = {}) {
  if (!Array.isArray(input) || input.length === 0) {
    return allowEmpty ? [] : [{ title: "更新说明", content: "" }];
  }
  return input.slice(0, 12).map((group) => ({
    title: String(group?.title || "更新说明").trim().slice(0, 40) || "更新说明",
    content: sanitizeMarkdown(group?.content || group?.html || ""),
  }));
}

function normalizeArtifacts(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 30).map((item, index) => {
    const url = String(item?.url || "").trim();
    if (!isHttpUrl(url)) {
      throw new Error("安装包链接必须是 http 或 https 地址");
    }
    const platform = String(item?.platform || "other").trim().slice(0, 20) || "other";
    const arch = String(item?.arch || "universal").trim().slice(0, 20) || "universal";
    const size = item?.sizeBytes === "" || item?.sizeBytes == null ? null : Number(item.sizeBytes);
    return {
      platform,
      arch,
      label: String(item?.label || "").trim().slice(0, 80),
      url,
      sizeBytes: Number.isFinite(size) ? size : null,
      sha256: String(item?.sha256 || "").trim().slice(0, 128),
      sort: Number.isFinite(Number(item?.sort)) ? Number(item.sort) : index,
    };
  });
}

function replaceArtifacts(releaseId, artifacts) {
  db.prepare("DELETE FROM artifact WHERE release_id = ?").run(releaseId);
  const stmt = db.prepare(
    "INSERT INTO artifact (release_id, platform, arch, label, url, size_bytes, sha256, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const item of artifacts) {
    stmt.run(releaseId, item.platform, item.arch, item.label, item.url, item.sizeBytes, item.sha256, item.sort);
  }
}

function wantsPreview(req) {
  return String(req.query?.preview || "") === "1";
}

function manageScope(req) {
  return isPublisherUser(req.user) && !wantsPreview(req);
}

function getSoftwareOr404(id, user, res, preview = false) {
  const row = db.prepare("SELECT * FROM software WHERE id = ?").get(Number(id));
  if (!row) {
    sendError(res, 404, "软件不存在");
    return null;
  }
  if (row.archived && (!isPublisherUser(user) || preview)) {
    sendError(res, 404, "软件不存在");
    return null;
  }
  return row;
}

function loadOpenApiSpec() {
  const candidates = [
    path.join(__dirname, "openapi.yaml"),
    path.resolve(__dirname, "../../1.0.0/openapi.yaml"),
  ];
  const file = candidates.find((item) => fs.existsSync(item));
  if (!file) return null;
  const raw = fs.readFileSync(file, "utf8");
  return { raw, json: YAML.parse(raw) };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get(["/openapi.yaml", "/openapi.yml"], (_req, res) => {
  const spec = loadOpenApiSpec();
  if (!spec) {
    sendError(res, 404, "OpenAPI 规范不存在");
    return;
  }
  res.type("text/yaml").send(spec.raw);
});

app.get("/openapi.json", (_req, res) => {
  const spec = loadOpenApiSpec();
  if (!spec) {
    sendError(res, 404, "OpenAPI 规范不存在");
    return;
  }
  res.json(spec.json);
});

app.use("/uploads", express.static(uploadDir, { fallthrough: false, maxAge: "7d" }));

app.get("/api/me", requireUser, (req, res) => {
  res.json(publicUser(req.user));
});

app.get("/api/software", requireUser, (req, res) => {
  const canManage = manageScope(req);
  const q = String(req.query.q || "").trim();
  let rows = canManage
    ? db.prepare("SELECT * FROM software ORDER BY archived ASC, updated_at DESC").all()
    : db.prepare("SELECT * FROM software WHERE archived = 0 ORDER BY updated_at DESC").all();
  if (q) {
    const keyword = q.toLowerCase();
    rows = rows.filter((row) => row.name.toLowerCase().includes(keyword) || row.summary.toLowerCase().includes(keyword));
  }
  res.json(rows.map((row) => serializeSoftware(row, { canManage })));
});

app.post("/api/software", requireUser, requirePublisher, (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (name.length < 1 || name.length > 80) {
    sendError(res, 400, "软件名称需为 1-80 个字符");
    return;
  }
  const now = nowIso();
  const slug = uniqueSlug(slugify(req.body?.slug || name));
  const result = db
    .prepare(
      "INSERT INTO software (name, slug, icon, summary, archived, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
    )
    .run(
      name,
      slug,
      String(req.body?.icon || "").trim().slice(0, 300),
      String(req.body?.summary || "").trim().slice(0, 300),
      req.user.userid,
      now,
      now,
    );
  const row = db.prepare("SELECT * FROM software WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json(serializeSoftware(row, { canManage: true }));
});

app.get("/api/software/:id", requireUser, (req, res) => {
  const preview = wantsPreview(req);
  const canManage = manageScope(req);
  const row = getSoftwareOr404(req.params.id, req.user, res, preview);
  if (!row) return;
  res.json({
    ...serializeSoftware(row, { canManage }),
    releases: listReleases(row.id, { canManage }),
  });
});

app.patch("/api/software/:id", requireUser, requirePublisher, (req, res) => {
  const row = getSoftwareOr404(req.params.id, req.user, res);
  if (!row) return;
  const name = req.body?.name == null ? row.name : String(req.body.name).trim();
  if (name.length < 1 || name.length > 80) {
    sendError(res, 400, "软件名称需为 1-80 个字符");
    return;
  }
  let archived = row.archived;
  if (req.body?.archived != null) {
    if (!isSystemAdmin(req.user)) {
      sendError(res, 403, "仅系统管理员可归档或恢复软件");
      return;
    }
    archived = req.body.archived ? 1 : 0;
  }
  const slug = req.body?.slug ? uniqueSlug(slugify(req.body.slug), row.id) : row.slug;
  db.prepare(
    "UPDATE software SET name = ?, slug = ?, icon = ?, summary = ?, archived = ?, updated_at = ? WHERE id = ?",
  ).run(
    name,
    slug,
    req.body?.icon == null ? row.icon : String(req.body.icon).trim().slice(0, 300),
    req.body?.summary == null ? row.summary : String(req.body.summary).trim().slice(0, 300),
    archived,
    nowIso(),
    row.id,
  );
  const next = db.prepare("SELECT * FROM software WHERE id = ?").get(row.id);
  res.json(serializeSoftware(next, { canManage: true }));
});

app.post("/api/software/:id/releases", requireUser, requirePublisher, (req, res) => {
  const software = getSoftwareOr404(req.params.id, req.user, res);
  if (!software) return;
  const version = String(req.body?.version || "").trim();
  if (!version || version.length > 40) {
    sendError(res, 400, "请填写有效版本号");
    return;
  }
  const exists = db.prepare("SELECT id FROM release WHERE software_id = ? AND version = ?").get(software.id, version);
  if (exists) {
    sendError(res, 409, "该软件已存在相同版本号");
    return;
  }
  let artifacts;
  try {
    artifacts = normalizeArtifacts(req.body?.artifacts || []);
  } catch (error) {
    sendError(res, 400, error.message);
    return;
  }
  const now = nowIso();
  const releasedAt = String(req.body?.releasedAt || now).slice(0, 32);
  const result = db
    .prepare(
      "INSERT INTO release (software_id, version, released_at, notes, internal_notes, status, published_at, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'draft', NULL, ?, ?, ?)",
    )
    .run(
      software.id,
      version,
      releasedAt,
      JSON.stringify(normalizeNotes(req.body?.notes)),
      JSON.stringify(normalizeNotes(req.body?.internalNotes, { allowEmpty: true })),
      req.user.userid,
      now,
      now,
    );
  replaceArtifacts(result.lastInsertRowid, artifacts);
  db.prepare("UPDATE software SET updated_at = ? WHERE id = ?").run(now, software.id);
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json(serializeRelease(row, { includeInternal: true }));
});

function visibleReleaseRows(softwareId, user, preview = false) {
  const canManage = isPublisherUser(user) && !preview;
  const rows = canManage
    ? db.prepare("SELECT * FROM release WHERE software_id = ?").all(softwareId)
    : db.prepare("SELECT * FROM release WHERE software_id = ? AND status = 'published'").all(softwareId);
  rows.sort((a, b) => {
    const byVersion = compareVersion(b.version, a.version);
    if (byVersion !== 0) return byVersion;
    return String(b.released_at || "").localeCompare(String(a.released_at || ""));
  });
  return { rows, canManage };
}

function sendHtmlDownload(res, filename, html) {
  const base = `${safeFilename(filename)}.html`;
  const ascii = base.replace(/[^\x20-\x7E]/g, "_") || "export.html";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(base)}`);
  res.send(html);
}

function collectExportReleases(software, user, preview, ids) {
  const { rows, canManage } = visibleReleaseRows(software.id, user, preview);
  if (!Array.isArray(ids) || ids.length === 0) return { releases: rows, canManage };
  const wanted = new Set(ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0));
  return { releases: rows.filter((row) => wanted.has(row.id)), canManage };
}

app.get("/api/releases/:id/export", requireUser, (req, res) => {
  const preview = wantsPreview(req);
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const software = getSoftwareOr404(row.software_id, req.user, res, preview);
  if (!software) return;
  if (row.status !== "published" && (!isPublisherUser(req.user) || preview)) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const includeInternal = isPublisherUser(req.user) && !preview;
  const html = buildReleaseHtml({ software, releases: [row], includeInternal });
  sendHtmlDownload(res, `${software.name}-${row.version}`, html);
});

app.post("/api/software/:id/export", requireUser, (req, res) => {
  const preview = wantsPreview(req);
  const software = getSoftwareOr404(req.params.id, req.user, res, preview);
  if (!software) return;
  const { releases, canManage } = collectExportReleases(software, req.user, preview, req.body?.ids);
  if (releases.length === 0) {
    sendError(res, 400, "没有可导出的版本");
    return;
  }
  const html = buildReleaseHtml({ software, releases, includeInternal: canManage });
  const suffix = releases.length === 1 ? releases[0].version : `${releases.length}-releases`;
  sendHtmlDownload(res, `${software.name}-${suffix}`, html);
});

app.get("/api/releases/:id", requireUser, (req, res) => {
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const software = getSoftwareOr404(row.software_id, req.user, res);
  if (!software) return;
  if (row.status !== "published" && !isPublisherUser(req.user)) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const canManage = isPublisherUser(req.user);
  res.json({
    ...serializeRelease(row, { includeInternal: canManage }),
    software: serializeSoftware(software, { canManage }),
  });
});

app.patch("/api/releases/:id", requireUser, requirePublisher, (req, res) => {
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const version = req.body?.version == null ? row.version : String(req.body.version).trim();
  if (!version || version.length > 40) {
    sendError(res, 400, "请填写有效版本号");
    return;
  }
  const clash = db
    .prepare("SELECT id FROM release WHERE software_id = ? AND version = ? AND id != ?")
    .get(row.software_id, version, row.id);
  if (clash) {
    sendError(res, 409, "该软件已存在相同版本号");
    return;
  }
  let artifacts = null;
  if (req.body?.artifacts) {
    try {
      artifacts = normalizeArtifacts(req.body.artifacts);
    } catch (error) {
      sendError(res, 400, error.message);
      return;
    }
  }
  const notes = req.body?.notes ? JSON.stringify(normalizeNotes(req.body.notes)) : row.notes;
  const internalNotes =
    req.body?.internalNotes == null
      ? row.internal_notes
      : JSON.stringify(normalizeNotes(req.body.internalNotes, { allowEmpty: true }));
  const releasedAt = req.body?.releasedAt == null ? row.released_at : String(req.body.releasedAt).slice(0, 32);
  const now = nowIso();
  db.prepare("UPDATE release SET version = ?, released_at = ?, notes = ?, internal_notes = ?, updated_at = ? WHERE id = ?").run(
    version,
    releasedAt,
    notes,
    internalNotes,
    now,
    row.id,
  );
  if (artifacts) replaceArtifacts(row.id, artifacts);
  db.prepare("UPDATE software SET updated_at = ? WHERE id = ?").run(now, row.software_id);
  res.json(serializeRelease(db.prepare("SELECT * FROM release WHERE id = ?").get(row.id), { includeInternal: true }));
});

app.post("/api/releases/:id/publish", requireUser, requirePublisher, (req, res) => {
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const now = nowIso();
  db.prepare("UPDATE release SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?").run(now, now, row.id);
  db.prepare("UPDATE software SET updated_at = ? WHERE id = ?").run(now, row.software_id);
  res.json(serializeRelease(db.prepare("SELECT * FROM release WHERE id = ?").get(row.id), { includeInternal: true }));
});

app.post("/api/releases/:id/unpublish", requireUser, requirePublisher, (req, res) => {
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "版本不存在");
    return;
  }
  const now = nowIso();
  db.prepare("UPDATE release SET status = 'draft', published_at = NULL, updated_at = ? WHERE id = ?").run(now, row.id);
  db.prepare("UPDATE software SET updated_at = ? WHERE id = ?").run(now, row.software_id);
  res.json(serializeRelease(db.prepare("SELECT * FROM release WHERE id = ?").get(row.id), { includeInternal: true }));
});

app.delete("/api/releases/:id", requireUser, requireAdmin, (req, res) => {
  const row = db.prepare("SELECT * FROM release WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "版本不存在");
    return;
  }
  db.prepare("DELETE FROM release WHERE id = ?").run(row.id);
  db.prepare("UPDATE software SET updated_at = ? WHERE id = ?").run(nowIso(), row.software_id);
  res.json({ ok: true });
});

app.get("/api/publishers", requireUser, requireAdmin, (_req, res) => {
  const rows = db.prepare("SELECT userid, added_by, added_at FROM publisher ORDER BY added_at ASC").all();
  res.json(rows);
});

app.put("/api/publishers", requireUser, requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.userids) ? req.body.userids : [];
  const unique = [...new Set(ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
  const now = nowIso();
  db.exec("DELETE FROM publisher");
  const stmt = db.prepare("INSERT INTO publisher (userid, added_by, added_at) VALUES (?, ?, ?)");
  for (const userid of unique) {
    stmt.run(userid, req.user.userid, now);
  }
  res.json(db.prepare("SELECT userid, added_by, added_at FROM publisher ORDER BY added_at ASC").all());
});

app.post("/api/uploads/image", requireUser, requirePublisher, (req, res) => {
  const finish = async () => {
    try {
      if (req.file) {
        res.status(201).json(saveImageBuffer(uploadDir, req.file.buffer, req.file.originalname));
        return;
      }
      if (req.body?.data) {
        const buffer = decodeImageData(req.body.data);
        res.status(201).json(saveImageBuffer(uploadDir, buffer, req.body.name));
        return;
      }
      if (req.body?.url) {
        const buffer = await fetchImageBuffer(req.body.url);
        res.status(201).json(saveImageBuffer(uploadDir, buffer, req.body.name || req.body.url));
        return;
      }
      sendError(res, 400, "请选择图片文件，或传入 data / url");
    } catch (error) {
      sendError(res, 400, error.message || "上传失败");
    }
  };

  if (req.is("multipart/form-data")) {
    upload.single("file")(req, res, (error) => {
      if (error) {
        sendError(res, 400, error.message || "上传失败");
        return;
      }
      finish();
    });
    return;
  }
  finish();
});

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (
      req.method === "GET" &&
      !req.path.startsWith("/api/") &&
      !req.path.startsWith("/uploads/") &&
      !req.path.startsWith("/openapi.")
    ) {
      res.sendFile(path.join(distDir, "index.html"));
      return;
    }
    next();
  });
}

app.use((error, _req, res, _next) => {
  sendError(res, 500, error?.message || "服务器错误");
});

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    console.log(`release-tracker listening on ${port}`);
  });
}

export { app };
