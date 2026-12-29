import { reactive } from "vue";

export const session = reactive({
  ready: false,
  hosted: false,
  user: null,
  theme: "light",
  lang: "zh",
  preview: false,
  error: "",
  toast: "",
});

export function canManage() {
  return Boolean(session.user?.isPublisher) && !session.preview;
}

export function isAdmin() {
  return Boolean(session.user?.isAdmin) && !session.preview;
}
