import { DooTaskClient } from "@dootask/tools";
import { db } from "./db.js";

const cache = new Map();
const CACHE_MS = 60_000;

const DEV_USERS = {
  "dev:admin": {
    userid: 1,
    nickname: "系统管理员",
    email: "admin@local.dev",
    userimg: "",
    identity: ["admin"],
  },
  "dev:publisher": {
    userid: 2,
    nickname: "指定发布人",
    email: "publisher@local.dev",
    userimg: "",
    identity: [],
  },
  "dev:viewer": {
    userid: 3,
    nickname: "普通成员",
    email: "viewer@local.dev",
    userimg: "",
    identity: [],
  },
};

function identityList(identity) {
  if (Array.isArray(identity)) return identity.map(String);
  if (typeof identity === "string" && identity.trim()) {
    return identity.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

export function isSystemAdmin(user) {
  return identityList(user?.identity).includes("admin");
}

export function isPublisherUser(user) {
  if (!user) return false;
  if (isSystemAdmin(user)) return true;
  const row = db.prepare("SELECT userid FROM publisher WHERE userid = ?").get(user.userid);
  return Boolean(row);
}

export function publicUser(user) {
  return {
    userid: user.userid,
    nickname: user.nickname || "",
    email: user.email || "",
    userimg: normalizeAvatar(user.userimg || ""),
    identity: identityList(user.identity),
    isAdmin: isSystemAdmin(user),
    isPublisher: isPublisherUser(user),
  };
}

export function normalizeAvatar(url) {
  if (!url) return "";
  if (url.startsWith("/") || url.startsWith("data:")) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "nginx" || parsed.hostname === "localhost") {
      return parsed.pathname + parsed.search;
    }
  } catch {
    return url;
  }
  return url.replace("{{RemoteURL}}", "");
}

function pushToken(tokens, value) {
  const token = String(value || "").trim();
  if (token && !tokens.includes(token)) tokens.push(token);
}

function requestTokens(req) {
  const tokens = [];
  const header = String(req.headers.authorization || "").trim();
  if (header.toLowerCase().startsWith("bearer ")) {
    pushToken(tokens, header.slice(7));
  } else if (/^dt[aps]_/.test(header)) {
    pushToken(tokens, header);
  }
  pushToken(tokens, req.headers.token);
  return tokens;
}

function tokenKind(token) {
  if (token.startsWith("dta_")) return "dta";
  if (token.startsWith("dtp_")) return "dtp";
  if (token.startsWith("dts_")) return "dts";
  if (token.startsWith("dev:")) return "dev";
  return "login";
}

async function lookupUser(token) {
  if (process.env.ALLOW_DEV_AUTH === "1" && DEV_USERS[token]) {
    return { ...DEV_USERS[token] };
  }

  const cached = cache.get(token);
  if (cached && cached.expireAt > Date.now()) {
    return cached.user;
  }

  const client = new DooTaskClient({
    token,
    server: process.env.DOOTASK_SERVER || "http://nginx",
    timeoutMs: 10_000,
  });
  const user = await client.getUserInfo();
  if (!user?.userid) {
    throw new Error("身份校验失败");
  }
  cache.set(token, { user, expireAt: Date.now() + CACHE_MS });
  return user;
}

async function lookupUserFromRequest(req) {
  const tokens = requestTokens(req);
  if (!tokens.length) {
    const error = new Error("未登录或令牌缺失");
    error.status = 401;
    throw error;
  }

  let lastError;
  for (const token of tokens) {
    try {
      const user = await lookupUser(token);
      return { user, token };
    } catch (error) {
      lastError = error;
      console.error(
        "[release-tracker] auth failed",
        req.method,
        req.originalUrl || req.path,
        tokenKind(token),
        error?.message || "身份校验失败",
      );
    }
  }
  throw lastError;
}

export async function requireUser(req, res, next) {
  try {
    const { user, token } = await lookupUserFromRequest(req);
    req.user = user;
    req.token = token;
    next();
  } catch (error) {
    res.status(401).json({ error: error?.message || "身份校验失败" });
  }
}

export function requirePublisher(req, res, next) {
  if (!isPublisherUser(req.user)) {
    res.status(403).json({ error: "仅发布人可执行此操作" });
    return;
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!isSystemAdmin(req.user)) {
    res.status(403).json({ error: "仅系统管理员可执行此操作" });
    return;
  }
  next();
}

export function seedDevPublisher() {
  if (process.env.ALLOW_DEV_AUTH !== "1") return;
  const existing = db.prepare("SELECT userid FROM publisher WHERE userid = ?").get(2);
  if (!existing) {
    db.prepare("INSERT INTO publisher (userid, added_by, added_at) VALUES (?, ?, ?)").run(
      2,
      1,
      new Date().toISOString(),
    );
  }
}
