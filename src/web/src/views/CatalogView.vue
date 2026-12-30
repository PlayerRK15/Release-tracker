<template>
  <div>
    <div class="catalog-bar">
      <div v-if="!session.hosted" class="brand">
        <h1>发布中心</h1>
        <p>查看各软件版本说明与安装包</p>
      </div>
      <input v-model="keyword" class="search" placeholder="搜索软件名称" @input="load" />
      <div class="actions">
        <button v-if="session.user?.isPublisher" class="btn" type="button" @click="togglePreview">
          {{ session.preview ? "退出预览" : "成员预览" }}
        </button>
        <button v-if="admin" class="btn" type="button" @click="openSettings">发布人设置</button>
        <button v-if="manage" class="btn primary" type="button" @click="$router.push('/software/new')">新增软件</button>
      </div>
    </div>

    <div v-if="session.preview" class="preview-banner">
      正在以普通成员视角预览，草稿、归档和内部说明已隐藏。
    </div>

    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="items.length === 0" class="empty">暂无软件发布</div>
    <div v-else class="grid">
      <article v-for="item in items" :key="item.id" class="card" @click="$router.push(`/software/${item.id}`)">
        <div class="row">
          <img v-if="item.icon" class="icon" :src="assetUrl(item.icon)" alt="" />
          <div v-else class="icon">{{ item.name.slice(0, 1) }}</div>
          <span v-if="item.archived" class="badge archived">已归档</span>
          <span v-else-if="item.latest" class="badge published">v{{ item.latest.version }}</span>
          <span v-else class="badge">尚未发布</span>
        </div>
        <h3>{{ item.name }}</h3>
        <p class="muted">{{ item.summary || "暂无简介" }}</p>
        <p class="muted" style="margin-top: 8px">
          {{ item.latest ? `更新于 ${formatDate(item.latest.releasedAt)}` : "等待第一个版本" }}
          <span v-if="manage && item.draftCount"> · {{ item.draftCount }} 个草稿</span>
        </p>
      </article>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { api, assetUrl, withPreview } from "../api.js";
import { notify } from "../host.js";
import { canManage, isAdmin, session } from "../session.js";
import { formatDate } from "../utils.js";

const router = useRouter();
const items = ref([]);
const keyword = ref("");
const loading = ref(true);
const manage = computed(() => canManage());
const admin = computed(() => isAdmin());

async function load() {
  loading.value = true;
  try {
    const q = keyword.value.trim();
    const path = `/api/software${q ? `?q=${encodeURIComponent(q)}` : ""}`;
    items.value = await api(withPreview(path));
  } catch (error) {
    await notify("error", error.message);
  } finally {
    loading.value = false;
  }
}

async function togglePreview() {
  session.preview = !session.preview;
  await load();
}

function openSettings() {
  session.preview = false;
  router.push("/settings");
}

onMounted(load);
</script>
