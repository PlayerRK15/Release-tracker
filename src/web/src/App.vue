<template>
  <div class="app-shell">
    <div v-if="!session.hosted" class="dev-bar">
      <span>本地调试角色</span>
      <select class="plain-input" style="width: 160px" :value="role" @change="switchRole">
        <option value="admin">系统管理员</option>
        <option value="publisher">指定发布人</option>
        <option value="viewer">普通成员</option>
      </select>
    </div>

    <div v-if="session.error" class="error-box">{{ session.error }}</div>
    <div v-else-if="!session.ready" class="boot">正在连接发布中心…</div>
    <router-view v-else />
    <div v-if="session.toast" class="toast">{{ session.toast }}</div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { bootHost } from "./host.js";
import { session } from "./session.js";
import { getDevRole, setDevRole } from "./api.js";

const role = ref(getDevRole());

onMounted(async () => {
  try {
    await bootHost();
  } catch (error) {
    session.error = error.message || "无法进入发布中心";
    session.ready = true;
  }
});

function switchRole(event) {
  setDevRole(event.target.value);
  window.location.reload();
}
</script>
