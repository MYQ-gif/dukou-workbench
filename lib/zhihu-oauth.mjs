/**
 * 知乎开放平台 OAuth 2.0 授权登录与多用户会话模块（零第三方依赖）
 * 文档：https://developer.zhihu.com/docs?key=zhihu_oauth_integrated
 *
 * 特性：
 *  1. 当配置了 ZHIHU_APP_ID & ZHIHU_APP_KEY（或 REQUIRE_AUTH=1）时，启用强制知乎登录门禁；
 *  2. 尽量从知乎 /access_token 响应、JWT 载荷或 userinfo 接口提取稳定知乎用户 ID，
 *     若接口只返回不透明 token，则结合长效 HttpOnly 设备身份 Cookie（dukou_uid）为每位登录用户生成独立稳定的 userId，
 *     保证不同登录用户的商品、素材、任务和账本彻底隔离；
 *  3. 会话元数据（不含 access_token 与 app_key）持久化到 data/sessions.json，服务重启不掉登录态。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COOKIE_NAME = 'dukou_zhihu_sid';
const UID_COOKIE = 'dukou_zhihu_uid';
const SESSION_TTL_SEC = 7 * 24 * 3600; // 本地会话 7 天有效
const UID_TTL_SEC = 90 * 24 * 3600;

const sessions = new Map();
let sessionFile = null;

function saveSessions() {
  if (!sessionFile) return;
  try {
    const obj = {};
    const now = Date.now();
    for (const [k, v] of sessions.entries()) {
      if (v && v.expiresAt > now) obj[k] = v;
    }
    const tmp = `${sessionFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmp, sessionFile);
  } catch { /* ignore */ }
}

export function init(dataDir) {
  if (!dataDir) return;
  sessionFile = path.join(dataDir, 'sessions.json');
  try {
    if (!fs.existsSync(sessionFile)) return;
    const raw = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
    const now = Date.now();
    for (const [k, v] of Object.entries(raw || {})) {
      if (v && v.userId && v.expiresAt > now) sessions.set(k, v);
    }
  } catch { /* ignore corrupt session file */ }
}

function cleanExpired() {
  const now = Date.now();
  let removed = false;
  for (const [k, v] of sessions.entries()) {
    if (!v || v.expiresAt <= now) {
      sessions.delete(k);
      removed = true;
    }
  }
  if (removed) saveSessions();
}

export function getConfig(req) {
  const appId = String(process.env.ZHIHU_APP_ID || '').trim();
  const appKey = String(process.env.ZHIHU_APP_KEY || '').trim();
  const customRedirect = String(process.env.ZHIHU_REDIRECT_URI || '').trim();

  const xfProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = xfProto || (req?.socket?.encrypted ? 'https' : 'http');
  const xfHost = String(req?.headers?.['x-forwarded-host'] || '').split(',')[0].trim();
  const host = xfHost || String(req?.headers?.host || 'localhost:8790').trim();
  const redirectUri = customRedirect || `${proto}://${host}/auth/zhihu/callback`;

  return {
    configured: Boolean(appId && appKey),
    appId,
    appKey,
    redirectUri,
    isHttps: redirectUri.startsWith('https://'),
  };
}

/** 只要配置了知乎 OAuth（或显式设置 REQUIRE_AUTH=1），就要求必须登录才能使用工作台 */
export function isAuthRequired(req) {
  if (process.env.REQUIRE_AUTH === '0') return false;
  return getConfig(req).configured || process.env.REQUIRE_AUTH === '1';
}

export function buildAuthorizeUrl(req) {
  const cfg = getConfig(req);
  if (!cfg.configured) return null;
  const qs = new URLSearchParams({
    redirect_uri: cfg.redirectUri,
    app_id: cfg.appId,
    response_type: 'code',
  });
  return `https://openapi.zhihu.com/authorize?${qs.toString()}`;
}

function parseCookies(req) {
  const out = {};
  const raw = String(req?.headers?.cookie || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    try {
      out[k] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[k] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

function tryDecodeJwtPayload(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = Buffer.from(pad, 'base64').toString('utf8');
    const obj = JSON.parse(json);
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

function extractIdentityFromObj(obj) {
  if (!obj || typeof obj !== 'object') return { rawId: '', displayName: '' };
  const nested = obj.user || obj.data || obj.profile || null;
  const src = nested && typeof nested === 'object' ? { ...obj, ...nested } : obj;
  const idKeys = ['uid', 'user_id', 'open_id', 'openid', 'member_id', 'url_token', 'sub', 'id'];
  let rawId = '';
  for (const k of idKeys) {
    if (src[k] !== undefined && src[k] !== null && String(src[k]).trim()) {
      rawId = String(src[k]).trim();
      break;
    }
  }
  const nameKeys = ['name', 'nickname', 'username', 'screen_name'];
  let displayName = '';
  for (const k of nameKeys) {
    if (src[k] && String(src[k]).trim()) {
      displayName = String(src[k]).trim().slice(0, 32);
      break;
    }
  }
  return { rawId, displayName };
}

async function probeZhihuUserInfo(accessToken) {
  const endpoints = [
    'https://openapi.zhihu.com/userinfo',
    'https://openapi.zhihu.com/user/info',
    'https://openapi.zhihu.com/me',
  ];
  for (const ep of endpoints) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    try {
      const resp = await fetch(ep, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: ctrl.signal,
      });
      if (!resp.ok) continue;
      const data = await resp.json().catch(() => null);
      const hit = extractIdentityFromObj(data);
      if (hit.rawId || hit.displayName) return hit;
    } catch {
      /* optional endpoint probe, ignore */
    } finally {
      clearTimeout(timer);
    }
  }
  return { rawId: '', displayName: '' };
}

export async function exchangeAuthorizationCode(code, req) {
  const cfg = getConfig(req);
  if (!cfg.configured) {
    throw new Error('服务端尚未配置 ZHIHU_APP_ID / ZHIHU_APP_KEY');
  }
  const cleanCode = String(code || '').trim();
  if (!cleanCode) {
    throw new Error('缺少知乎回调 authorization_code 参数');
  }

  const body = new URLSearchParams({
    app_id: cfg.appId,
    app_key: cfg.appKey,
    grant_type: 'authorization_code',
    redirect_uri: cfg.redirectUri,
    code: cleanCode,
  });

  const resp = await fetch('https://openapi.zhihu.com/access_token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const text = await resp.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* ignore */ }

  if (!resp.ok || !data.access_token) {
    const msg = data.error_description || data.message || data.error || `HTTP ${resp.status}`;
    throw new Error(`知乎换取 access_token 失败：${msg}`);
  }

  // 逐级提取稳定的知乎用户唯一 ID：响应字段 > JWT 载荷 > userinfo 探测 > 设备持久 UID Cookie
  let identity = extractIdentityFromObj(data);
  if (!identity.rawId) {
    const jwtHit = extractIdentityFromObj(tryDecodeJwtPayload(data.access_token));
    if (jwtHit.rawId || jwtHit.displayName) {
      identity = { rawId: jwtHit.rawId || identity.rawId, displayName: jwtHit.displayName || identity.displayName };
    }
  }
  if (!identity.rawId) {
    const probeHit = await probeZhihuUserInfo(data.access_token);
    if (probeHit.rawId || probeHit.displayName) {
      identity = { rawId: probeHit.rawId || identity.rawId, displayName: probeHit.displayName || identity.displayName };
    }
  }

  const cookies = parseCookies(req);
  const existingUid = /^u_[a-f0-9]{16}$/.test(cookies[UID_COOKIE] || '') ? cookies[UID_COOKIE] : '';
  const userId = identity.rawId
    ? `zh_${crypto.createHash('sha256').update(identity.rawId).digest('hex').slice(0, 16)}`
    : existingUid || `u_${crypto.randomBytes(8).toString('hex')}`;
  const displayName = identity.displayName || `知乎用户 ${userId.slice(-4).toUpperCase()}`;

  cleanExpired();
  const ttlSec = Math.max(Number(data.expires_in) || 3600, SESSION_TTL_SEC);
  const sid = crypto.randomBytes(18).toString('hex');
  const expiresAt = Date.now() + ttlSec * 1000;
  sessions.set(sid, {
    userId,
    displayName,
    createdAt: Date.now(),
    expiresAt,
    tokenType: data.token_type || 'Bearer',
  });
  saveSessions();

  return { sid, userId, displayName, expiresAt, ttlSec, isHttps: cfg.isHttps };
}

export function createTestSession(userId, displayName = '测试用户') {
  const sid = crypto.randomBytes(18).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_SEC * 1000;
  sessions.set(sid, { userId, displayName, createdAt: Date.now(), expiresAt, tokenType: 'Bearer' });
  saveSessions();
  return { sid, userId, displayName, expiresAt, ttlSec: SESSION_TTL_SEC };
}

export function parseCookieSid(req) {
  return parseCookies(req)[COOKIE_NAME] || '';
}

export function getSession(req) {
  cleanExpired();
  const sid = parseCookieSid(req);
  if (!sid) return null;
  const sess = sessions.get(sid);
  if (!sess || sess.expiresAt <= Date.now()) {
    sessions.delete(sid);
    return null;
  }
  return { sid, ...sess };
}

export function clearSession(req) {
  const sid = parseCookieSid(req);
  if (sid) {
    sessions.delete(sid);
    saveSessions();
  }
}

export function makeAuthCookies({ sid, userId, maxAgeSec, isHttps } = {}) {
  const base = ['Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (isHttps) base.push('Secure');
  const list = [`${COOKIE_NAME}=${encodeURIComponent(sid || '')}; Max-Age=${Math.max(0, Number(maxAgeSec) || 0)}; ${base.join('; ')}`];
  if (userId) {
    list.push(`${UID_COOKIE}=${encodeURIComponent(userId)}; Max-Age=${UID_TTL_SEC}; ${base.join('; ')}`);
  }
  return list;
}

export function makeSessionCookie(sid, { maxAgeSec, isHttps } = {}) {
  return makeAuthCookies({ sid, maxAgeSec, isHttps })[0];
}
