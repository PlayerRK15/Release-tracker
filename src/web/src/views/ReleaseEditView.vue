<template>
  <div class="stack">
    <div class="panel">
      <div class="topbar">
        <div class="brand">
          <h1>{{ isNew ? "新建版本" : "编辑版本" }}</h1>
          <p>编写图文说明并填写各平台安装包链接</p>
        </div>
        <button class="btn ghost" @click="goBack">返回</button>
      </div>
      <div class="row">
        <div class="field" style="flex: 1">
          <label>版本号</label>
          <input v-model="form.version" placeholder="例如 1.2.0" />
        </div>
        <div class="field" style="flex: 1">
          <label>发布日期</label>
          <input v-model="form.releasedAt" type="date" />
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="row" style="justify-content: space-between; margin-bottom: 12px">
        <strong>更新说明</strong>
        <button class="btn" @click="addGroup">添加分组</button>
      </div>
      <div v-for="(group, index) in form.notes" :key="index" class="field">
        <div class="row">
          <input v-model="group.title" class="plain-input" style="max-width: 200px" />
          <button class="btn ghost" @click="form.notes.splice(index, 1)">删除分组</button>
        </div>
        <textarea v-model="group.content" placeholder="支持 Markdown，可插入图片"></textarea>
        <div class="row">
          <input type="file" accept="image/*" @change="(event) => insertImage(event, group)" />
        </div>
        <div class="markdown" v-html="preview(group.content)"></div>
      </div>
    </div>

    <div class="panel">
      <div class="row" style="justify-content: space-between; margin-bottom: 12px">
        <div class="row">
          <strong>内部更新内容</strong>
          <span class="badge internal">仅发布人可见</span>
        </div>
        <button class="btn" @click="addInternalGroup">添加分组</button>
      </div>
      <p class="muted" style="margin-top: 0">普通成员看不到这部分内容，适合写内部变更、已知问题和发布备注。</p>
      <div v-for="(group, index) in form.internalNotes" :key="`internal-${index}`" class="field">
        <div class="row">
          <input v-model="group.title" class="plain-input" style="max-width: 200px" />
          <button class="btn ghost" @click="form.internalNotes.splice(index, 1)">删除分组</button>
        </div>
        <textarea v-model="group.content" placeholder="支持 Markdown，可插入图片"></textarea>
        <div class="row">
          <input type="file" accept="image/*" @change="(event) => insertImage(event, group)" />
        </div>
        <div class="markdown" v-html="preview(group.content)"></div>
      </div>
    </div>

    <div class="panel">
      <div class="row" style="justify-content: space-between; margin-bottom: 12px">
        <strong>安装包链接</strong>
        <button class="btn" @click="form.artifacts.push(emptyArtifact())">添加安装包</button>
      </div>
      <div v-for="(item, index) in form.artifacts" :key="index" class="artifact-row">
        <select v-model="item.platform" class="plain-input">
          <option v-for="platform in PLATFORMS" :key="platform.value" :value="platform.value">{{ platform.label }}</option>
        </select>
        <select v-model="item.arch" class="plain-input">
          <option v-for="arch in ARCHES" :key="arch.value" :value="arch.value">{{ arch.label }}</option>
        </select>
        <input v-model="item.label" class="plain-input" placeholder="显示名" />
        <input v-model="item.url" class="plain-input" placeholder="https:// 下载地址" />
        <button class="btn danger" @click="form.artifacts.splice(index, 1)">删除</button>
        <input v-model="item.sizeBytes" class="plain-input" placeholder="大小（字节，可选）" />
        <input v-model="item.sha256" class="plain-input" placeholder="SHA256（可选）" />
      </div>
    </div>

    <div class="actions">
      <button class="btn" :disabled="saving" @click="save(false)">保存草稿</button>
      <button class="btn primary" :disabled="saving" @click="save(true)">保存并发布</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { marked } from "marked";
import { api, uploadImage } from "../api.js";
import { notify } from "../host.js";
import { canManage } from "../session.js";
import { ARCHES, PLATFORMS, defaultInternalNotes, defaultNotes, emptyArtifact, todayInput } from "../utils.js";

const route = useRoute();
const router = useRouter();
const isNew = computed(() => route.name === "release-new");
const saving = ref(false);
const form = reactive({
  version: "",
  releasedAt: todayInput(),
  notes: defaultNotes(),
  internalNotes: defaultInternalNotes(),
  artifacts: [emptyArtifact()],
});

function goBack() {
  router.push(`/software/${route.params.id}`);
}

function addGroup() {
  form.notes.push({ title: "其他", content: "" });
}

function addInternalGroup() {
  form.internalNotes.push({ title: "内部说明", content: "" });
}

function preview(content) {
  return marked.parse(content || "", { breaks: true });
}

async function insertImage(event, group) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const result = await uploadImage(file);
    group.content = `${group.content || ""}\n\n![说明图片](${result.url})\n`;
  } catch (error) {
    await notify("error", error.message);
  }
}

async function save(publish) {
  if (!form.version.trim()) {
    await notify("warning", "请填写版本号");
    return;
  }
  saving.value = true;
  try {
    const payload = {
      version: form.version.trim(),
      releasedAt: form.releasedAt,
      notes: form.notes,
      internalNotes: form.internalNotes,
      artifacts: form.artifacts.filter((item) => item.url.trim()),
    };
    let release;
    if (isNew.value) {
      release = await api(`/api/software/${route.params.id}/releases`, { method: "POST", body: payload });
    } else {
      release = await api(`/api/releases/${route.params.rid}`, { method: "PATCH", body: payload });
    }
    if (publish) {
      await api(`/api/releases/${release.id}/publish`, { method: "POST" });
    }
    await notify("success", publish ? "版本已发布" : "草稿已保存");
    goBack();
  } catch (error) {
    await notify("error", error.message);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  if (!canManage()) {
    router.replace(`/software/${route.params.id}`);
    return;
  }
  if (!isNew.value) {
    const data = await api(`/api/releases/${route.params.rid}`);
    form.version = data.version;
    form.releasedAt = String(data.releasedAt || "").slice(0, 10);
    form.notes = (data.notes || []).map((group) => ({ title: group.title, content: group.content }));
    form.internalNotes = (data.internalNotes || []).map((group) => ({ title: group.title, content: group.content }));
    if (form.internalNotes.length === 0) form.internalNotes = defaultInternalNotes();
    form.artifacts = (data.artifacts || []).map((item) => ({
      platform: item.platform,
      arch: item.arch,
      label: item.label,
      url: item.url,
      sizeBytes: item.size_bytes ?? "",
      sha256: item.sha256 || "",
    }));
    if (form.artifacts.length === 0) form.artifacts.push(emptyArtifact());
  }
});
</script>
