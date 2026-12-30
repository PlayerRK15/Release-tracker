import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "release-tracker-"));
process.env.DATA_DIR = dataDir;
process.env.ALLOW_DEV_AUTH = "1";
process.env.NODE_ENV = "test";
process.env.PORT = "0";

const { app } = await import("../index.js");
const { closeDb } = await import("../db.js");

let server;
let base;

function headers(role) {
  return {
    Authorization: `Bearer dev:${role}`,
    "Content-Type": "application/json",
  };
}

async function request(role, pathname, options = {}) {
  const res = await fetch(`${base}${pathname}`, {
    ...options,
    headers: { ...headers(role), ...(options.headers || {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test("token header can authenticate when bearer app token is invalid", async () => {
  const res = await fetch(`${base}/api/me`, {
    headers: {
      Authorization: "Bearer dta_invalid_app_token",
      Token: "dev:admin",
    },
  });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.userid, 1);
  assert.equal(data.isAdmin, true);
});

test("viewer cannot create software", async () => {
  const { res } = await request("viewer", "/api/software", {
    method: "POST",
    body: { name: "Secret App" },
  });
  assert.equal(res.status, 403);
});

test("publisher can create software and draft, viewer cannot see draft", async () => {
  const created = await request("publisher", "/api/software", {
    method: "POST",
    body: { name: "Demo App", summary: "内部工具" },
  });
  assert.equal(created.res.status, 201);
  const softwareId = created.data.id;

  const draft = await request("publisher", `/api/software/${softwareId}/releases`, {
    method: "POST",
    body: {
      version: "1.0.0",
      notes: [{ title: "新功能", content: "支持图片\n\n![x](/uploads/demo.png)" }],
      artifacts: [{ platform: "windows", arch: "x64", url: "https://example.com/demo.exe", label: "Windows 安装包" }],
    },
  });
  assert.equal(draft.res.status, 201);
  assert.equal(draft.data.status, "draft");

  const viewerDetail = await request("viewer", `/api/software/${softwareId}`);
  assert.equal(viewerDetail.res.status, 200);
  assert.equal(viewerDetail.data.releases.length, 0);

  const previewDetail = await request("publisher", `/api/software/${softwareId}?preview=1`);
  assert.equal(previewDetail.res.status, 200);
  assert.equal(previewDetail.data.releases.length, 0);
  assert.equal(previewDetail.data.draftCount, 0);

  const viewerDraft = await request("viewer", `/api/releases/${draft.data.id}`);
  assert.equal(viewerDraft.res.status, 404);

  const published = await request("publisher", `/api/releases/${draft.data.id}/publish`, { method: "POST" });
  assert.equal(published.res.status, 200);
  assert.equal(published.data.status, "published");

  const viewerAfter = await request("viewer", `/api/software/${softwareId}`);
  assert.equal(viewerAfter.data.releases.length, 1);
  assert.equal(viewerAfter.data.latest.version, "1.0.0");
  assert.equal(viewerAfter.data.releases[0].artifacts[0].url, "https://example.com/demo.exe");
});

test("internal notes are visible to publishers and hidden from viewers", async () => {
  const created = await request("admin", "/api/software", {
    method: "POST",
    body: { name: "Internal Notes App" },
  });
  const draft = await request("admin", `/api/software/${created.data.id}/releases`, {
    method: "POST",
    body: {
      version: "2.0.0",
      notes: [{ title: "新功能", content: "公开说明" }],
      internalNotes: [{ title: "内部说明", content: "仅发布人可见的内部变更" }],
      artifacts: [],
    },
  });
  assert.equal(draft.res.status, 201);
  assert.equal(draft.data.internalNotes[0].content, "仅发布人可见的内部变更");

  await request("admin", `/api/releases/${draft.data.id}/publish`, { method: "POST" });

  const publisherView = await request("publisher", `/api/software/${created.data.id}`);
  assert.equal(publisherView.data.releases[0].internalNotes[0].content, "仅发布人可见的内部变更");

  const viewerView = await request("viewer", `/api/software/${created.data.id}`);
  assert.equal(viewerView.data.releases.length, 1);
  assert.equal(viewerView.data.releases[0].notes[0].content, "公开说明");
  assert.equal(viewerView.data.releases[0].internalNotes, undefined);

  const viewerRelease = await request("viewer", `/api/releases/${draft.data.id}`);
  assert.equal(viewerRelease.res.status, 200);
  assert.equal(viewerRelease.data.internalNotes, undefined);
  assert.equal(JSON.stringify(viewerRelease.data).includes("仅发布人可见的内部变更"), false);
});

test("publisher cannot manage publisher list or delete releases", async () => {
  const list = await request("publisher", "/api/publishers");
  assert.equal(list.res.status, 403);

  const created = await request("admin", "/api/software", {
    method: "POST",
    body: { name: "Admin App" },
  });
  const draft = await request("admin", `/api/software/${created.data.id}/releases`, {
    method: "POST",
    body: { version: "0.1.0", artifacts: [] },
  });
  const del = await request("publisher", `/api/releases/${draft.data.id}`, { method: "DELETE" });
  assert.equal(del.res.status, 403);

  const adminDel = await request("admin", `/api/releases/${draft.data.id}`, { method: "DELETE" });
  assert.equal(adminDel.res.status, 200);
});

test("admin can archive software and viewers lose access", async () => {
  const created = await request("admin", "/api/software", {
    method: "POST",
    body: { name: "Archive App" },
  });
  const archived = await request("admin", `/api/software/${created.data.id}`, {
    method: "PATCH",
    body: { archived: true },
  });
  assert.equal(archived.data.archived, true);

  const publisherArchive = await request("publisher", `/api/software/${created.data.id}`, {
    method: "PATCH",
    body: { archived: false },
  });
  assert.equal(publisherArchive.res.status, 403);

  const viewer = await request("viewer", `/api/software/${created.data.id}`);
  assert.equal(viewer.res.status, 404);
});

test("openapi spec exposes query and edit commands", async () => {
  const jsonRes = await fetch(`${base}/openapi.json`);
  const spec = await jsonRes.json();
  assert.equal(jsonRes.status, 200);
  assert.equal(spec.paths["/api/software"].post.operationId, "createSoftware");
  assert.equal(spec.paths["/api/releases/{id}"].patch.operationId, "updateRelease");
  assert.equal(spec.paths["/api/releases/{id}/publish"].post.operationId, "publishRelease");

  const yamlRes = await fetch(`${base}/openapi.yaml`);
  const yamlText = await yamlRes.text();
  assert.equal(yamlRes.status, 200);
  assert.match(yamlText, /release-update/);

  const pathOps = [
    spec.paths["/api/software/{id}"].get,
    spec.paths["/api/software/{id}"].patch,
    spec.paths["/api/software/{id}/releases"].post,
    spec.paths["/api/releases/{id}"].get,
    spec.paths["/api/releases/{id}"].patch,
    spec.paths["/api/releases/{id}"].delete,
    spec.paths["/api/releases/{id}/publish"].post,
    spec.paths["/api/releases/{id}/unpublish"].post,
    spec.paths["/api/releases/{id}/export"].get,
    spec.paths["/api/software/{id}/export"].post,
  ];
  for (const operation of pathOps) {
    const idParam = (operation.parameters || []).find((item) => item.name === "id" && item.in === "path");
    assert.ok(idParam, `${operation.operationId} must declare inline path id`);
    assert.equal(idParam.$ref, undefined);
    assert.equal(idParam.required, true);
  }
});

test("note images keep size attributes and markdown size syntax", async () => {
  const created = await request("admin", "/api/software", {
    method: "POST",
    body: { name: "Image Size App" },
  });
  const draft = await request("admin", `/api/software/${created.data.id}/releases`, {
    method: "POST",
    body: {
      version: "1.0.0",
      notes: [
        {
          title: "图",
          content: [
            '<img src="/uploads/demo.png" alt="说明图片" width="400" />',
            "![说明图片|320](/uploads/demo.png)",
            "![说明图片](/uploads/demo.png){width=400}",
            "![说明图片](/uploads/demo.png =280x)",
            '<img src="/uploads/demo.png" style="width:400px" />',
            "T1\n\n<table><tr><td width=\"400\">cell</td></tr></table>",
          ].join("\n\n"),
        },
      ],
      artifacts: [],
    },
  });
  assert.equal(draft.res.status, 201);
  const html = draft.data.notes[0].html;
  assert.match(html, /width="400"/);
  assert.match(html, /width="320"/);
  assert.match(html, /width="280"/);
  assert.match(html, /style="width:400px"/);
  assert.match(html, /<td width="400">/);
  assert.equal(html.includes("{width=400}"), false);
  assert.equal(/<p>\s*<\/p>/.test(html), false);

  const fromHtml = await request("admin", `/api/releases/${draft.data.id}`, {
    method: "PATCH",
    body: {
      notes: [{ title: "图", html: '<img src="/uploads/demo.png" alt="说明图片" width="360" />' }],
    },
  });
  assert.equal(fromHtml.res.status, 200);
  assert.match(fromHtml.data.notes[0].html, /width="360"/);
});

test("image upload accepts json base64", async () => {
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const uploaded = await request("publisher", "/api/uploads/image", {
    method: "POST",
    body: { data: png, name: "dot.png" },
  });
  assert.equal(uploaded.res.status, 201);
  assert.match(uploaded.data.url, /^\/uploads\/.+\.png$/);

  const missing = await request("publisher", "/api/uploads/image", {
    method: "POST",
    body: { name: "none.png" },
  });
  assert.equal(missing.res.status, 400);
});

async function download(role, pathname, options = {}) {
  const res = await fetch(`${base}${pathname}`, {
    ...options,
    headers: { ...headers(role), ...(options.headers || {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  return { res, text };
}

test("release export html hides drafts and internal notes from viewers", async () => {
  const created = await request("admin", "/api/software", {
    method: "POST",
    body: { name: "导出验证软件", summary: "导出验证" },
  });
  const published = await request("admin", `/api/software/${created.data.id}/releases`, {
    method: "POST",
    body: {
      version: "1.0.0",
      notes: [{ title: "新功能", content: "公开说明" }],
      internalNotes: [{ title: "内部说明", content: "仅发布人可见的内部变更" }],
      artifacts: [{ platform: "windows", url: "https://example.com/export.exe" }],
    },
  });
  await request("admin", `/api/releases/${published.data.id}/publish`, { method: "POST" });
  const draft = await request("admin", `/api/software/${created.data.id}/releases`, {
    method: "POST",
    body: { version: "1.1.0", notes: [{ title: "草稿", content: "尚未发布" }], artifacts: [] },
  });

  const viewerDraft = await download("viewer", `/api/releases/${draft.data.id}/export`);
  assert.equal(viewerDraft.res.status, 404);

  const viewerOne = await download("viewer", `/api/releases/${published.data.id}/export`);
  assert.equal(viewerOne.res.status, 200);
  assert.match(viewerOne.res.headers.get("content-type") || "", /text\/html/);
  assert.match(viewerOne.text, /公开说明/);
  assert.equal(viewerOne.text.includes("仅发布人可见的内部变更"), false);
  assert.equal(viewerOne.text.includes("尚未发布"), false);

  const publisherBatch = await download("publisher", `/api/software/${created.data.id}/export`, {
    method: "POST",
    body: { ids: [published.data.id, draft.data.id] },
  });
  assert.equal(publisherBatch.res.status, 200);
  assert.match(publisherBatch.text, /公开说明/);
  assert.match(publisherBatch.text, /仅发布人可见的内部变更/);
  assert.match(publisherBatch.text, /尚未发布/);
});

test("invalid installer url is rejected", async () => {
  const created = await request("admin", "/api/software", {
    method: "POST",
    body: { name: "Url App" },
  });
  const draft = await request("admin", `/api/software/${created.data.id}/releases`, {
    method: "POST",
    body: {
      version: "1.0.0",
      artifacts: [{ platform: "windows", url: "javascript:alert(1)" }],
    },
  });
  assert.equal(draft.res.status, 400);
});
