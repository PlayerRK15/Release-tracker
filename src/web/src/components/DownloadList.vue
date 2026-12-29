<template>
  <div v-if="artifacts?.length" class="downloads">
    <a
      v-for="item in artifacts"
      :key="item.id || item.url"
      class="download"
      :href="item.url"
      target="_blank"
      rel="noopener noreferrer"
    >
      <strong>{{ item.label || platformLabel(item.platform) }}</strong>
      <span class="muted">{{ platformLabel(item.platform) }} · {{ archLabel(item.arch) }}</span>
      <span v-if="formatSize(item.size_bytes || item.sizeBytes)" class="muted">{{ formatSize(item.size_bytes || item.sizeBytes) }}</span>
    </a>
  </div>
</template>

<script setup>
import { archLabel, formatSize, platformLabel } from "../utils.js";

defineProps({
  artifacts: { type: Array, default: () => [] },
});
</script>
