<template>
  <label class="file-pick">
    <input
      class="file-pick-input"
      type="file"
      :accept="accept"
      :multiple="multiple"
      @change="onChange"
    />
    <span class="btn">{{ label }}</span>
    <span class="muted file-pick-hint">{{ fileName || hint }}</span>
  </label>
</template>

<script setup>
import { ref } from "vue";

defineProps({
  label: { type: String, default: "选择文件" },
  hint: { type: String, default: "未选择任何文件" },
  accept: { type: String, default: "image/*" },
  multiple: { type: Boolean, default: false },
});

const emit = defineEmits(["change"]);
const fileName = ref("");

function onChange(event) {
  const files = [...(event.target.files || [])];
  fileName.value = files.length > 1 ? `已选 ${files.length} 个文件` : files[0]?.name || "";
  emit("change", event);
}
</script>
