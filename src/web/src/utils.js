export const PLATFORMS = [
  { value: "windows", label: "Windows" },
  { value: "macos", label: "macOS" },
  { value: "linux", label: "Linux" },
  { value: "android", label: "Android" },
  { value: "ios", label: "iOS" },
  { value: "other", label: "其他" },
];

export const ARCHES = [
  { value: "universal", label: "通用" },
  { value: "x64", label: "x64" },
  { value: "arm64", label: "arm64" },
  { value: "x86", label: "x86" },
];

export function platformLabel(value) {
  return PLATFORMS.find((item) => item.value === value)?.label || value;
}

export function archLabel(value) {
  return ARCHES.find((item) => item.value === value)?.label || value;
}

export function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return "";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / 1024 / 1024).toFixed(1)} MB`;
}

export function todayInput() {
  return formatDate(new Date().toISOString());
}

export function defaultNotes() {
  return [
    { title: "新功能", content: "" },
    { title: "修复", content: "" },
    { title: "其他", content: "" },
  ];
}

export function defaultInternalNotes() {
  return [{ title: "内部说明", content: "" }];
}

export function emptyArtifact() {
  return {
    platform: "windows",
    arch: "x64",
    label: "",
    url: "",
    sizeBytes: "",
    sha256: "",
  };
}
