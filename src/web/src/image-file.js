const MAX_EDGE = 1568;
const MAX_BYTES = 5 * 1024 * 1024;

export function isImageFile(file) {
  return Boolean(file && String(file.type || "").startsWith("image/"));
}

export async function prepareImageFile(file) {
  if (!isImageFile(file)) {
    throw new Error("仅支持图片文件");
  }
  if (file.type === "image/gif" || typeof createImageBitmap !== "function") {
    if (file.size > MAX_BYTES) throw new Error("图片不能超过 5 MB");
    return file;
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_BYTES) {
    bitmap.close?.();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.86));
  if (!blob) throw new Error("图片处理失败");
  if (blob.size > MAX_BYTES) throw new Error("图片不能超过 5 MB");
  const ext = type === "image/png" ? ".png" : ".jpg";
  const base = String(file.name || "paste").replace(/\.[^.]+$/, "") || "paste";
  return new File([blob], `${base}${ext}`, { type });
}

export function collectImageFiles(list) {
  return [...(list || [])].filter(isImageFile);
}
