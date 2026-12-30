import { getAppToken } from "@dootask/tools";
import { session } from "./session.js";

const DEV_KEY = "release-tracker-dev-role";

export function getDevRole() {
  return localStorage.getItem(DEV_KEY) || "admin";
}

export function setDevRole(role) {
  localStorage.setItem(DEV_KEY, role);
}

function appBase() {
  const path = window.location.pathname.replace(/\/index\.html$/, "");
  if (path.endsWith("/")) return path.slice(0, -1);
  return path === "/" ? "" : path;
}

export function assetUrl(url) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return url;
  if (url.startsWith("/uploads/")) return `${appBase()}${url}`;
  return url;
}

async function authHeader() {
  if (!session.hosted) {
    return { Authorization: `Bearer dev:${getDevRole()}` };
  }
  return { Authorization: `Bearer ${await getAppToken()}` };
}

export function withPreview(path) {
  if (!session.preview) return path;
  return `${path}${path.includes("?") ? "&" : "?"}preview=1`;
}

export async function api(path, options = {}) {
  const headers = {
    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...(await authHeader()),
    ...(options.headers || {}),
  };
  const res = await fetch(`${appBase()}${path}`, {
    ...options,
    headers,
    body:
      options.body && !(options.body instanceof FormData) && typeof options.body !== "string"
        ? JSON.stringify(options.body)
        : options.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `请求失败 (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function uploadImage(file) {
  const body = new FormData();
  body.append("file", file);
  return api("/api/uploads/image", { method: "POST", body });
}

function filenameFromDisposition(header, fallback) {
  const utf = String(header || "").match(/filename\*=UTF-8''([^;]+)/i);
  if (utf) return decodeURIComponent(utf[1]);
  const plain = String(header || "").match(/filename="?([^"]+)"?/i);
  return plain?.[1] || fallback;
}

export async function downloadApi(path, options = {}, fallbackName = "export.html") {
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(await authHeader()),
    ...(options.headers || {}),
  };
  const res = await fetch(`${appBase()}${path}`, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const error = new Error(data.error || `请求失败 (${res.status})`);
    error.status = res.status;
    throw error;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filenameFromDisposition(res.headers.get("Content-Disposition"), fallbackName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
