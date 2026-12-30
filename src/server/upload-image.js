import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MAX_BYTES = 5 * 1024 * 1024;
const MIME_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

export function sniffImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return "";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return "image/gif";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return "";
}

export function saveImageBuffer(uploadDir, buffer, originalName = "") {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("请选择图片文件");
  }
  if (buffer.length > MAX_BYTES) {
    throw new Error("图片不能超过 5 MB");
  }
  const mime = sniffImageMime(buffer);
  const ext = MIME_EXT[mime];
  if (!ext) {
    throw new Error("仅支持 JPG / PNG / GIF / WEBP 图片");
  }
  const filename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return {
    url: `/uploads/${filename}`,
    name: String(originalName || filename).slice(0, 180),
  };
}

export function decodeImageData(data) {
  const raw = String(data || "").trim();
  if (!raw) return null;
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  const payload = match ? match[2] : raw.replace(/\s+/g, "");
  try {
    return Buffer.from(payload, "base64");
  } catch {
    return null;
  }
}

export async function fetchImageBuffer(url) {
  let parsed;
  try {
    parsed = new URL(String(url || ""));
  } catch {
    throw new Error("图片地址无效");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("图片地址必须是 http 或 https");
  }
  const response = await fetch(parsed, {
    redirect: "follow",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error("无法下载图片");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_BYTES) {
    throw new Error("图片不能超过 5 MB");
  }
  return buffer;
}
