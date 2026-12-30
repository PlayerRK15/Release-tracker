<template>
  <div class="panel" style="max-width: 720px">
    <div class="topbar">
      <div class="brand">
        <h1>{{ isNew ? "新增软件" : "编辑软件" }}</h1>
        <p>维护软件名称、图标和简介</p>
      </div>
      <button class="btn" @click="goBack">返回</button>
    </div>

    <div class="field">
      <label>软件名称</label>
      <input v-model="form.name" maxlength="80" />
    </div>
    <div class="field">
      <label>简介</label>
      <input v-model="form.summary" maxlength="300" />
    </div>
    <div class="field">
      <label>图标</label>
      <div class="row">
        <img v-if="form.icon" class="icon" :src="assetUrl(form.icon)" alt="" />
        <FilePick label="上传图标" hint="支持 JPG / PNG / GIF / WEBP" @change="onIcon" />
      </div>
    </div>
    <div v-if="!isNew && admin" class="field">
      <label>
        <input v-model="form.archived" type="checkbox" />
        归档后普通成员不可见
      </label>
    </div>
    <div class="actions">
      <button class="btn primary" :disabled="saving" @click="save">保存</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import FilePick from "../components/FilePick.vue";
import { api, assetUrl, uploadImage } from "../api.js";
import { notify } from "../host.js";
import { canManage, isAdmin } from "../session.js";

const route = useRoute();
const router = useRouter();
const isNew = computed(() => route.name === "software-new");
const admin = computed(() => isAdmin());
const saving = ref(false);
const form = reactive({
  name: "",
  summary: "",
  icon: "",
  archived: false,
});

function goBack() {
  router.push(isNew.value ? "/" : `/software/${route.params.id}`);
}

async function onIcon(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const result = await uploadImage(file);
    form.icon = result.url;
  } catch (error) {
    await notify("error", error.message);
  }
}

async function save() {
  if (!form.name.trim()) {
    await notify("warning", "请填写软件名称");
    return;
  }
  saving.value = true;
  try {
    if (isNew.value) {
      const created = await api("/api/software", { method: "POST", body: form });
      await notify("success", "软件已创建");
      router.push(`/software/${created.id}`);
    } else {
      await api(`/api/software/${route.params.id}`, { method: "PATCH", body: form });
      await notify("success", "已保存");
      router.push(`/software/${route.params.id}`);
    }
  } catch (error) {
    await notify("error", error.message);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  if (!canManage()) {
    router.replace("/");
    return;
  }
  if (!isNew.value) {
    const data = await api(`/api/software/${route.params.id}`);
    form.name = data.name;
    form.summary = data.summary;
    form.icon = data.icon;
    form.archived = data.archived;
  }
});
</script>
