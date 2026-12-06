/**
 * 知乎开放平台 OAuth 2.0 授权登录模块（零第三方依赖）
 * 文档：https://developer.zhihu.com/docs?key=zhihu_oauth_integrated
 *
 * 流程：
 *  1. GET /auth/zhihu/login    -> 302 跳转至 https://openapi.zhihu.com/authorize
 *  2. GET /auth/zhihu/callback -> 接收 ?authorization_code=xxx，后端 POST /access_token 换取令牌并签发 HttpOnly 会话 Cookie
 *  3. GET /api/auth/zhihu/status -> 返回当前是否已配置凭证及知乎登录状态（不暴露任何密钥或令牌）
 */
import crypto from 'node:crypto';

const COOKIE_NAME = 'dukou_zhihu_sid';
const sessions = new Map();

function cleanExpired() {
  const now = Date.now();
  for (const [k, v] of sessions.entries()) {
    if (!v || v.expiresAt <= now) sessions.delete(k);
  }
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

  cleanExpired();
  const ttlMs = Math.max(60, Number(data.expires_in) || 3600) * 1000;
  const sid = crypto.randomBytes(18).toString('hex');
  const expiresAt = Date.now() + ttlMs;
  sessions.set(sid, {
    createdAt: Date.now(),
    expiresAt,
    tokenType: data.token_type || 'Bearer',
  });

  return { sid, expiresAt, ttlSec: Math.round(ttlMs / 1000), isHttps: cfg.isHttps };
}

export function parseCookieSid(req) {
  const raw = String(req?.headers?.cookie || '');
  if (!raw) return '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === COOKIE_NAME) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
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
  if (sid) sessions.delete(sid);
}

export function makeSessionCookie(sid, { maxAgeSec, isHttps } = {}) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(sid)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Number(maxAgeSec) || 0)}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}
