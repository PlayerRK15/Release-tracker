<template>
  <div class="panel" style="max-width: 720px">
    <div class="topbar">
      <div class="brand">
        <h1>发布人设置</h1>
        <p>系统管理员默认可管理发布。这里可再指定其他成员。</p>
      </div>
      <button class="btn ghost" @click="$router.push('/')">返回</button>
    </div>

    <div class="stack">
      <div v-for="item in publishers" :key="item.userid" class="row" style="justify-content: space-between">
        <span>{{ names[item.userid] || `用户 ${item.userid}` }}</span>
        <button class="btn danger" @click="remove(item.userid)">移除</button>
      </div>
      <div v-if="publishers.length === 0" class="muted">尚未指定额外发布人</div>
    </div>

    <div class="actions" style="margin-top: 16px">
      <button class="btn primary" @click="add">添加发布人</button>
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

async function load() {
  publishers.value = await api("/api/publishers");
  const ids = publishers.value.map((item) => item.userid);
  if (session.hosted && ids.length) {
    const users = await fetchUsers(ids);
    for (const user of users) names[user.userid] = user.nickname;
  } else {
    for (const id of ids) names[id] = id === 2 ? "指定发布人" : `用户 ${id}`;
  }
}

async function persist(userids) {
  publishers.value = await api("/api/publishers", { method: "PUT", body: { userids } });
  await load();
}

async function add() {
  const selected = await pickUsers(publishers.value.map((item) => item.userid));
  if (!selected) return;
  const next = new Set(publishers.value.map((item) => item.userid));
  for (const user of selected) next.add(user.userid);
  try {
    await persist([...next]);
    await notify("success", "发布人已更新");
  } catch (error) {
    await notify("error", error.message);
  }
}

async function remove(userid) {
  try {
    await persist(publishers.value.map((item) => item.userid).filter((id) => id !== userid));
    await notify("success", "已移除");
  } catch (error) {
    await notify("error", error.message);
  }
}

onMounted(async () => {
  if (!isAdmin()) {
    router.replace("/");
    return;
  }
  try {
    await load();
  } catch (error) {
    await notify("error", error.message);
  }
});
</script>
