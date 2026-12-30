import {
  dialog,
  getLanguage,
  getSafeArea,
  getTheme,
  getUserInfo,
  isHosted,
  onLanguageChange,
  onSafeAreaChange,
  onThemeChange,
  ready,
  selectUsers,
  toast,
} from "@dootask/tools";
import { api, getDevRole } from "./api.js";
import { session } from "./session.js";

function applyTheme(theme) {
  session.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = session.theme;
  document.documentElement.style.colorScheme = session.theme;
}

function applySafeArea(area) {
  const top = Math.max(0, area?.top || 0);
  const bottom = Math.max(0, area?.bottom || 0);
  document.documentElement.style.setProperty("--safe-area-top", `${top}px`);
  document.documentElement.style.setProperty("--safe-area-bottom", `${bottom}px`);
}

export async function notify(type, text) {
  if (session.hosted && toast?.[type]) {
    toast[type](text);
    return;
  }
  session.toast = text;
  window.setTimeout(() => {
    if (session.toast === text) session.toast = "";
  }, 2400);
}

export async function confirmAction(title, message) {
  if (session.hosted) {
    return dialog.confirm({ title, message, okType: "danger" });
  }
  return window.confirm(`${title}\n${message}`);
}

function normalizePickedUsers(users) {
  return (Array.isArray(users) ? users : [])
    .map((item) => {
      if (typeof item === "number" || typeof item === "string") {
        return { userid: Number(item) };
      }
      const userid = Number(item?.userid ?? item?.id);
      return {
        userid,
        nickname: item?.nickname || item?.name || "",
      };
    })
    .filter((item) => Number.isInteger(item.userid) && item.userid > 0);
}

export async function pickUsers(selected = []) {
  if (session.hosted) {
    try {
      const result = await selectUsers({ selected, title: "选择发布人" });
      return normalizePickedUsers(result?.users);
    } catch (error) {
      if (error?.code === "cancelled" || error?.code === "canceled") return null;
      throw error;
    }
  }
  const raw = window.prompt("输入发布人用户 ID，多个用逗号分隔", selected.join(","));
  if (raw == null) return null;
  return normalizePickedUsers(raw.split(",").map((item) => item.trim()));
}

export async function bootHost() {
  const params = new URLSearchParams(window.location.search);
  applyTheme(params.get("theme") || "light");
  session.lang = params.get("lang") || "zh";
  session.hosted = await isHosted();

  if (session.hosted) {
    await ready();
    const [theme, lang, area] = await Promise.all([getTheme(), getLanguage(), getSafeArea()]);
    applyTheme(theme);
    session.lang = lang || session.lang;
    applySafeArea(area);
    onThemeChange(applyTheme);
    onLanguageChange((value) => {
      session.lang = value;
    });
    onSafeAreaChange(applySafeArea);
    await getUserInfo();
  } else {
    applySafeArea({ top: 0, bottom: 0 });
    getDevRole();
  }

  session.user = await api("/api/me");
  session.ready = true;
}
