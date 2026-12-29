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
