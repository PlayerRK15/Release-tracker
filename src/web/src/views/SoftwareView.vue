<template>
  <div v-if="software">
    <div v-if="session.preview" class="preview-banner">正在以普通成员视角预览。</div>
    <div class="topbar">
      <div class="brand">
        <button class="btn" @click="$router.push('/')">返回目录</button>
        <h1>{{ software.name }}</h1>
        <p>{{ software.summary || "暂无简介" }}</p>
      </div>
      <div class="actions">
        <span v-if="software.archived" class="badge archived">已归档</span>
        <button v-if="manage" class="btn" @click="$router.push(`/software/${software.id}/edit`)">编辑软件</button>
        <button class="btn" :disabled="exporting || visibleReleases.length === 0" @click="exportSelected">
          {{ selectedIds.length ? `导出已选 ${selectedIds.length} 个` : "导出全部版本" }}
        </button>
        <button v-if="manage" class="btn primary" @click="$router.push(`/software/${software.id}/releases/new`)">发布新版本</button>
      </div>
    </div>

    <section v-if="software.latest" class="panel" style="margin-bottom: 16px">
      <div class="row">
        <span class="badge published">当前最新</span>
        <strong>v{{ software.latest.version }}</strong>
        <span class="muted">{{ formatDate(software.latest.releasedAt) }}</span>
      </div>
      <DownloadList :artifacts="software.latest.artifacts" />
    </section>

    <section class="panel">
      <div v-if="visibleReleases.length === 0" class="empty">暂无已发布版本</div>
      <div v-else class="row export-bar">
        <label class="row">
          <input type="checkbox" :checked="allSelected" @change="toggleAll" />
          全选版本
        </label>
        <span class="muted">导出为 HTML，可直接打开查看图文说明。</span>
      </div>
      <article v-for="item in visibleReleases" :key="item.id" class="release">
        <div class="row" style="justify-content: space-between">
          <div class="row">
            <input type="checkbox" :checked="selectedIds.includes(item.id)" @change="toggleOne(item.id)" />
            <h2>v{{ item.version }}</h2>
            <span class="badge" :class="item.status">{{ item.status === "published" ? "已发布" : "草稿" }}</span>
            <span class="muted">{{ formatDate(item.releasedAt) }}</span>
          </div>
          <div class="actions">
            <button class="btn" :disabled="exporting" @click="exportOne(item)">导出</button>
            <button v-if="manage" class="btn" @click="$router.push(`/software/${software.id}/releases/${item.id}/edit`)">编辑</button>
            <button v-if="manage && item.status !== 'published'" class="btn primary" @click="publish(item)">发布</button>
            <button v-else-if="manage" class="btn" @click="unpublish(item)">撤回</button>
            <button v-if="admin" class="btn danger" @click="remove(item)">删除</button>
          </div>
        </div>
        <div v-for="group in item.notes" :key="group.title" class="group">
          <h4>{{ group.title }}</h4>
          <div class="markdown" v-html="renderHtml(group.html)"></div>
        </div>
        <div v-if="showInternal && hasInternalNotes(item)" class="internal-block">
          <div class="row">
            <span class="badge internal">仅发布人可见</span>
            <strong>内部更新内容</strong>
          </div>
          <div v-for="group in item.internalNotes" :key="`internal-${group.title}`" class="group">
            <h4>{{ group.title }}</h4>
            <div class="markdown" v-html="renderHtml(group.html)"></div>
          </div>
        </div>
        <DownloadList :artifacts="item.artifacts" />
      </article>
    </section>
  </div>
  <div v-else class="empty">加载中…</div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import DownloadList from "../components/DownloadList.vue";
import { api, assetUrl, downloadApi, withPreview } from "../api.js";
import { confirmAction, notify } from "../host.js";
import { canManage, isAdmin, session } from "../session.js";
import { formatDate } from "../utils.js";

const route = useRoute();
const router = useRouter();
const software = ref(null);
const selectedIds = ref([]);
const exporting = ref(false);
const manage = computed(() => canManage());
const admin = computed(() => isAdmin());
const showInternal = computed(() => Boolean(session.user?.isPublisher) && !session.preview);

function hasInternalNotes(item) {
  return (item.internalNotes || []).some((group) => String(group.content || "").trim());
}
const visibleReleases = computed(() => {
  const list = software.value?.releases || [];
  if (session.preview || !manage.value) return list.filter((item) => item.status === "published");
  return list;
});
const allSelected = computed(
  () => visibleReleases.value.length > 0 && selectedIds.value.length === visibleReleases.value.length,
);

function toggleOne(id) {
  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id];
}

function toggleAll(event) {
  selectedIds.value = event.target.checked ? visibleReleases.value.map((item) => item.id) : [];
}

function renderHtml(html) {
  return String(html || "").replace(/(src|href)="(\/uploads\/[^"]+)"/g, (_m, attr, url) => `${attr}="${assetUrl(url)}"`);
}

async function load() {
  try {
    software.value = await api(withPreview(`/api/software/${route.params.id}`));
    selectedIds.value = selectedIds.value.filter((id) => (software.value.releases || []).some((item) => item.id === id));
  } catch (error) {
    await notify("error", error.message);
    router.push("/");
  }
}

async function exportOne(item) {
  exporting.value = true;
  try {
    await downloadApi(withPreview(`/api/releases/${item.id}/export`), {}, `${software.value.name}-${item.version}.html`);
    await notify("success", "版本说明已导出");
  } catch (error) {
    await notify("error", error.message);
  } finally {
    exporting.value = false;
  }
}

async function exportSelected() {
  exporting.value = true;
  try {
    const ids = selectedIds.value.length ? selectedIds.value : visibleReleases.value.map((item) => item.id);
    await downloadApi(
      withPreview(`/api/software/${software.value.id}/export`),
      { method: "POST", body: { ids } },
      `${software.value.name}-releases.html`,
    );
    await notify("success", "版本说明已导出");
  } catch (error) {
    await notify("error", error.message);
  } finally {
    exporting.value = false;
  }
}

async function publish(item) {
  try {
    await api(`/api/releases/${item.id}/publish`, { method: "POST" });
    await notify("success", "版本已发布");
    await load();
  } catch (error) {
    await notify("error", error.message);
  }
}

async function unpublish(item) {
  if (!(await confirmAction("撤回版本", "撤回后普通成员将无法看到该版本。"))) return;
  try {
    await api(`/api/releases/${item.id}/unpublish`, { method: "POST" });
    await notify("success", "已撤回为草稿");
    await load();
  } catch (error) {
    await notify("error", error.message);
  }
}

async function remove(item) {
  if (!(await confirmAction("删除版本", `确定删除 v${item.version} 吗？此操作不可恢复。`))) return;
  try {
    await api(`/api/releases/${item.id}`, { method: "DELETE" });
    await notify("success", "版本已删除");
    await load();
  } catch (error) {
    await notify("error", error.message);
  }
}

onMounted(load);
</script>
