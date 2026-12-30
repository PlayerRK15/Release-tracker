<template>
  <div class="panel" style="max-width: 720px">
    <div class="topbar">
      <div class="brand">
        <h1>发布人设置</h1>
        <p>系统管理员默认可管理发布。这里可再指定其他成员。</p>
      </div>
      <button class="btn" type="button" @click="$router.push('/')">返回</button>
    </div>

    <div v-if="error" class="error-box">{{ error }}</div>
    <div class="stack">
      <div class="publisher-row">
        <div>
          <strong>系统管理员</strong>
          <p class="muted">默认可新增、编辑和发布，无需单独添加。</p>
        </div>
        <span class="badge published">默认发布人</span>
      </div>
      <div v-for="item in publishers" :key="item.userid" class="publisher-row">
        <span>{{ names[item.userid] || `用户 ${item.userid}` }}</span>
        <button class="btn danger" type="button" @click="remove(item.userid)">移除</button>
      </div>
      <div v-if="publishers.length === 0" class="muted">尚未指定额外发布人</div>
    </div>

    <div class="actions" style="margin-top: 16px">
      <button class="btn primary" type="button" :disabled="saving" @click="add">添加发布人</button>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { fetchUsers } from "@dootask/tools";
import { api } from "../api.js";
import { notify, pickUsers } from "../host.js";
import { isAdmin, session } from "../session.js";

const router = useRouter();
const publishers = ref([]);
const names = reactive({});
const error = ref("");
const saving = ref(false);

function isCancelled(err) {
  return err?.code === "cancelled" || err?.code === "canceled";
}

async function load() {
  error.value = "";
  publishers.value = await api("/api/publishers");
  const ids = publishers.value.map((item) => item.userid);
  if (!ids.length) return;
  if (session.hosted) {
    try {
      const users = await fetchUsers(ids);
      for (const user of users) names[user.userid] = user.nickname;
    } catch {
      for (const id of ids) names[id] = `用户 ${id}`;
    }
  } else {
    for (const id of ids) names[id] = id === 2 ? "指定发布人" : `用户 ${id}`;
  }
}

async function persist(userids) {
  publishers.value = await api("/api/publishers", { method: "PUT", body: { userids } });
  await load();
}

async function add() {
  saving.value = true;
  try {
    const selected = await pickUsers(publishers.value.map((item) => item.userid));
    if (!selected) return;
    const next = new Set(publishers.value.map((item) => item.userid));
    for (const user of selected) {
      const userid = Number(user?.userid ?? user);
      if (Number.isInteger(userid) && userid > 0) next.add(userid);
    }
    await persist([...next]);
    await notify("success", "发布人已更新");
  } catch (err) {
    if (isCancelled(err)) return;
    await notify("error", err.message || "无法选择发布人");
  } finally {
    saving.value = false;
  }
}

async function remove(userid) {
  try {
    await persist(publishers.value.map((item) => item.userid).filter((id) => id !== userid));
    await notify("success", "已移除");
  } catch (err) {
    await notify("error", err.message);
  }
}

onMounted(async () => {
  session.preview = false;
  if (!isAdmin()) {
    router.replace("/");
    return;
  }
  try {
    await load();
  } catch (err) {
    error.value = err.message || "无法加载发布人";
    await notify("error", error.value);
  }
});
</script>
