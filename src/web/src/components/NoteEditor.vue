<template>
  <div
    class="note-editor"
    :class="{ dragging }"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <textarea
      :value="modelValue"
      :placeholder="placeholder"
      @input="$emit('update:modelValue', $event.target.value)"
      @paste="onPaste"
    ></textarea>
    <div class="row">
      <FilePick
        label="插入图片"
        hint="可多选，也可粘贴或拖入图片"
        multiple
        @change="onPick"
      />
    </div>
    <div v-if="selected" class="image-size-bar">
      <span>图片宽度</span>
      <button class="btn" type="button" @click="applyWidth(240)">小</button>
      <button class="btn" type="button" @click="applyWidth(400)">中</button>
      <button class="btn" type="button" @click="applyWidth(640)">大</button>
      <button class="btn" type="button" @click="applyWidth(0)">原始</button>
      <input
        class="plain-input size-input"
        type="number"
        min="16"
        max="2400"
        :value="selected.width || ''"
        placeholder="像素"
        @change="applyWidth($event.target.value)"
      />
    </div>
    <div class="markdown" @click="onPreviewClick" v-html="preview"></div>
  </div>
</template>

<script setup>
import { computed, ref } from "vue";
import FilePick from "./FilePick.vue";
import { assetUrl, uploadImage } from "../api.js";
import { notify } from "../host.js";
import { collectImageFiles, prepareImageFile } from "../image-file.js";
import { previewHtml, setImageWidth } from "../markdown.js";

const props = defineProps({
  modelValue: { type: String, default: "" },
  placeholder: { type: String, default: "支持 Markdown，可粘贴、拖入或选择图片" },
});
const emit = defineEmits(["update:modelValue"]);

const dragging = ref(false);
const selected = ref(null);
const preview = computed(() => previewHtml(props.modelValue, assetUrl));

function onDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false;
}

async function insertFiles(files) {
  const images = collectImageFiles(files);
  if (!images.length) return;
  let content = props.modelValue || "";
  try {
    for (const file of images) {
      const prepared = await prepareImageFile(file);
      const result = await uploadImage(prepared);
      const alt = String(file.name || "说明图片").replace(/\.[^.]+$/, "") || "说明图片";
      content = `${content}\n\n![${alt}](${result.url})\n`;
    }
    emit("update:modelValue", content);
  } catch (error) {
    await notify("error", error.message);
  }
}

function onPick(event) {
  const files = [...(event.target.files || [])];
  event.target.value = "";
  insertFiles(files);
}

function onPaste(event) {
  const files = collectImageFiles(event.clipboardData?.files);
  if (!files.length) return;
  event.preventDefault();
  insertFiles(files);
}

function onDrop(event) {
  dragging.value = false;
  insertFiles(event.dataTransfer?.files);
}

function onPreviewClick(event) {
  const img = event.target.closest?.("img");
  if (!img) {
    selected.value = null;
    return;
  }
  const src = img.getAttribute("src") || "";
  const stored = src.includes("/uploads/") ? `/uploads/${src.split("/uploads/")[1]}` : src;
  selected.value = {
    src: stored,
    width: Number(img.getAttribute("width") || img.clientWidth || 0),
  };
}

function applyWidth(value) {
  if (!selected.value) return;
  const width = Number(value);
  emit("update:modelValue", setImageWidth(props.modelValue, selected.value.src, width));
  selected.value = { ...selected.value, width: width || 0 };
}
</script>
