import { db } from "./db.js";
import { compareVersion, renderMarkdown } from "./sanitize.js";

export function parseNotes(raw) {
  try {
    const notes = JSON.parse(raw || "[]");
    return Array.isArray(notes) ? notes : [];
  } catch {
    return [];
  }
}

export function serializeNotes(notes, { render = true } = {}) {
  return (Array.isArray(notes) ? notes : []).map((group) => ({
    title: String(group?.title || "更新说明"),
    content: String(group?.content || ""),
    html: render ? renderMarkdown(group?.content || "") : undefined,
  }));
}

export function listArtifacts(releaseId) {
  return db
    .prepare(
      "SELECT id, platform, arch, label, url, size_bytes, sha256, sort FROM artifact WHERE release_id = ? ORDER BY sort ASC, id ASC",
    )
    .all(releaseId);
}

export function serializeRelease(row, { includeDraftHtml = true, includeInternal = false } = {}) {
  const notes = serializeNotes(parseNotes(row.notes), { render: includeDraftHtml });
  const payload = {
    id: row.id,
    softwareId: row.software_id,
    version: row.version,
    releasedAt: row.released_at,
    status: row.status,
    publishedAt: row.published_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    notes,
    artifacts: listArtifacts(row.id),
  };
  if (includeInternal) {
    payload.internalNotes = serializeNotes(parseNotes(row.internal_notes), { render: includeDraftHtml });
  }
  return payload;
}

export function latestPublished(softwareId) {
  const rows = db
    .prepare("SELECT * FROM release WHERE software_id = ? AND status = 'published'")
    .all(softwareId);
  rows.sort((a, b) => {
    const byVersion = compareVersion(b.version, a.version);
    if (byVersion !== 0) return byVersion;
    return String(b.published_at || "").localeCompare(String(a.published_at || ""));
  });
  return rows[0] || null;
}

export function serializeSoftware(row, { canManage = false } = {}) {
  const latest = latestPublished(row.id);
  const draftCount = canManage
    ? db.prepare("SELECT COUNT(*) AS count FROM release WHERE software_id = ? AND status = 'draft'").get(row.id).count
    : 0;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    icon: row.icon,
    summary: row.summary,
    archived: Boolean(row.archived),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    draftCount,
    latest: latest
      ? {
          id: latest.id,
          version: latest.version,
          releasedAt: latest.released_at,
          publishedAt: latest.published_at,
          artifacts: listArtifacts(latest.id),
        }
      : null,
  };
}

export function listReleases(softwareId, { canManage = false } = {}) {
  const rows = canManage
    ? db.prepare("SELECT * FROM release WHERE software_id = ?").all(softwareId)
    : db.prepare("SELECT * FROM release WHERE software_id = ? AND status = 'published'").all(softwareId);
  rows.sort((a, b) => {
    const byVersion = compareVersion(b.version, a.version);
    if (byVersion !== 0) return byVersion;
    return String(b.released_at || "").localeCompare(String(a.released_at || ""));
  });
  return rows.map((row) => serializeRelease(row, { includeInternal: canManage }));
}
