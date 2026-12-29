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
