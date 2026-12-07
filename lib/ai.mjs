// AI 链路（马负责）——出图 / 出文案 / 视频字幕翻译 / 视觉导演两阶段备料
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { newId, nowISO } from './jobs.mjs';
import * as providers from './providers.mjs';
import * as visual from './visual.mjs';
import * as geo from './geo.mjs';
import * as inquiry from './inquiry.mjs';
import * as seedance from './seedance.mjs';
import * as compose from './compose.mjs';

const MOCK = providers.isMock();
const MOCK_CAPS = String(process.env.MOCK_CAPS || '')
  .split(',')
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);

export function mode() {
  return MOCK ? 'mock' : 'live';
}

export function providerStatus() {
  return providers.status();
}

const CAP_OF = {
  image: 'IMAGE',
  copy: 'TEXT',
  video: 'ASR',
  clip: 'VIDEO',
  visual: 'IMAGE',
  analyze: 'TEXT',
  geo: 'TEXT',
  inquiry: 'TEXT',
  detail: 'IMAGE',
};

export async function run(job, db, ctx) {
  const cap = CAP_OF[job.type];
  if (!cap) throw new Error(`unknown job type: ${job.type}`);

  // 阶段一纯文本分析（specOnly）只走 TEXT 能力，不消耗出图额度
  const isSpecOnly = job.type === 'analyze' || (job.type === 'visual' && job.params?.specOnly);
  const effectiveCap = isSpecOnly ? 'TEXT' : cap;
  const mocked = MOCK || MOCK_CAPS.includes(effectiveCap);

  // 真实进度上报：链路不传就是 no-op，老调用方零影响
  const report = typeof ctx?.onProgress === 'function' ? ctx.onProgress : () => {};
  report(5, mocked ? '准备假数据' : `调用 ${effectiveCap} 模型`);

  if (mocked) {
    if (isSpecOnly) return mockAnalyze(job, db);
    if (job.type === 'image') return mockImage(job, db, ctx);
    if (job.type === 'copy') return mockCopy(job, db, ctx);
    if (job.type === 'clip') return mockClip(job, db, ctx);
    if (job.type === 'visual') return mockVisual(job, db, ctx);
    if (job.type === 'geo') return mockGeo(job, db, ctx);
    if (job.type === 'inquiry') return mockInquiry(job, db, ctx);
    if (job.type === 'detail') return mockDetail(job, db, ctx);
    return mockVideo(job, db, ctx);
  }
  if (!providers.has(effectiveCap)) {
    const c = providers.capability(effectiveCap);
    const missing = [c.baseUrl ? '' : `${effectiveCap}_BASE_URL`, c.key ? '' : `${effectiveCap}_API_KEY`, c.model ? '' : `${effectiveCap}_MODEL`].filter(Boolean);
    throw new Error(`没配 ${missing.join(' / ')}。要么在 .env 里补上，要么把 AI_MOCK 设回 1 用假数据。`);
  }
  if (isSpecOnly) return liveAnalyze(job, db);
  if (job.type === 'image') return liveImage(job, db, ctx);
  if (job.type === 'copy') return liveCopy(job, db, ctx);
  if (job.type === 'clip') return liveClip(job, db, ctx);
  if (job.type === 'visual') return liveVisual(job, db, ctx);
  if (job.type === 'geo') return liveGeo(job, db, ctx);
  if (job.type === 'inquiry') return liveInquiry(job, db, ctx);
  if (job.type === 'detail') return liveDetail(job, db, ctx);
  return liveVideo(job, db, ctx);
}

export const PLATFORMS = [
  { id: 'taobao', name: '淘宝', region: 'domestic', w: 800, h: 800, color: '#ff5000', short: '淘' },
  { id: 'xianyu', name: '闲鱼', region: 'domestic', w: 800, h: 800, color: '#f5c518', short: '闲' },
  { id: 'jd', name: '京东', region: 'domestic', w: 800, h: 800, color: '#e1251b', short: '京' },
  { id: 'amazon', name: 'Amazon', region: 'overseas', w: 2000, h: 2000, color: '#ff9900', short: 'A' },
  { id: 'ebay', name: 'eBay', region: 'overseas', w: 1600, h: 1600, color: '#0064d2', short: 'e' },
  { id: 'shopee', name: 'Shopee', region: 'overseas', w: 1242, h: 1660, color: '#ee4d2d', short: 'S' },
  { id: 'lazada', name: 'Lazada', region: 'overseas', w: 1000, h: 1000, color: '#0f146d', short: 'L' },
  { id: 'tiktok', name: 'TikTok Shop', region: 'overseas', w: 1080, h: 1920, color: '#111111', short: 'T' },
];

export function platform(id) {
  return PLATFORMS.find((p) => p.id === id) || PLATFORMS.find((p) => p.id === 'shopee');
}

/* ---------------- 工具 ---------------- */

function product(db, id) {
  return db.products.find((p) => p.id === id) || null;
}

function addAsset(db, ctx, { productId, kind, url, width, height, meta }) {
  const p = product(db, productId);
  const asset = {
    id: newId('a'),
    userId: p?.userId || null,
    productId,
    kind,
    url,
    width: width || 0,
    height: height || 0,
    meta: meta || {},
    createdAt: nowISO(),
  };
  db.assets.push(asset);
  if (p) {
    p.assets = p.assets || [];
    p.assets.push(asset.id);
    p.updatedAt = nowISO();
  }
  return asset;
}

/**
 * 核心防漂移守卫：按优先级提取当前商品可用的参考图 dataURI
 * 优先级默认：精修底图(refined) > 用户多角度实拍(angle_real) > 一致性视角(angle) > 初始上传原图(upload)
 */
function pickReferenceUri(db, productId, uploadsDir, priority = ['refined', 'angle_real', 'angle', 'upload']) {
  const all = (db.assets || []).filter((a) => a.productId === productId && !a.deletedAt && a.url);
  for (const kind of priority) {
    const hit = all
      .filter((a) => a.kind === kind)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    if (hit) {
      const uri = dataUriFor(hit.url, uploadsDir);
      if (uri) return { uri, asset: hit };
    }
  }
  return { uri: null, asset: null };
}

/** 多参考图：按优先级收集当前商品未删除参考图的 dataURI（去重，最多 limit 张，且控制总载荷防跨洋 POST 丢包） */
function pickReferenceUris(db, productId, uploadsDir, priority = ['refined', 'angle_real', 'angle', 'upload'], limit = 3) {
  const all = (db.assets || []).filter((a) => a.productId === productId && !a.deletedAt && a.url);
  const out = [];
  const seen = new Set();
  let totalChars = 0;
  const MAX_REF_CHARS = 7_500_000; // ~5.5MB raw，避免跨洋并发请求体过大触发 fetch failed
  const take = (hit) => {
    if (!hit || out.length >= limit || seen.has(hit.url)) return false;
    const uri = dataUriFor(hit.url, uploadsDir);
    if (!uri) return false;
    if (out.length > 0 && totalChars + uri.length > MAX_REF_CHARS) return false;
    seen.add(hit.url);
    totalChars += uri.length;
    out.push(uri);
    return true;
  };
  // 主外观锚点固定在第 0 位：最早上传的那张正面实拍（没有就退到最老的 refined 主图）
  const uploadsAsc = all
    .filter((a) => a.kind === 'upload')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const refinedAsc = all
    .filter((a) => a.kind === 'refined')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  take(uploadsAsc[0] || refinedAsc[0]);
  for (const kind of priority) {
    const hits = all
      .filter((a) => a.kind === kind)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    for (const hit of hits) {
      if (out.length >= limit) return out;
      take(hit);
    }
  }
  return out;
}

/** 多参考图时的显式锚点提醒：正面特征与背面结构不可互换 */
const ANCHOR_NOTE_ZH =
  ' 多张参考图中以第 1 张为主外观锚点：正面 Logo/指示灯的位置与背面铰链位置不可互换，其余角度只作结构参考。';
const ANCHOR_NOTE_EN =
  ' With multiple references, the first image is the primary appearance anchor: front logo/indicator positions and rear hinge positions must never be swapped; other angles only serve as structural reference.';

const LANG_LABEL = { en: 'EN', th: 'TH', vi: 'VI', ar: 'AR', fr: 'FR', zh: 'ZH' };

function makePlaceholderSVG({ title, sub, lang, badge, platformId, w = 1242, h = 1660 }) {
  const pf = platform(platformId);
  const pad = Math.round(w * 0.09);
  const imgW = w - pad * 2;
  const imgH = Math.round(imgW * 0.72);
  const imgY = Math.round(h * 0.22);
  const t = escapeXml(truncate(title || 'Handcrafted Goods', 24));
  const s = escapeXml(truncate(sub || 'Handmade with care', 40));
  const b = escapeXml(badge || 'MAIN IMAGE');
  const titleSize = Math.round(w * 0.05);
  const subSize = Math.round(w * 0.024);
  const badgeSize = Math.round(w * 0.042);
  const metaSize = Math.round(w * 0.021);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f3ece1"/>
      <stop offset="1" stop-color="#d9c6a8"/>
    </linearGradient>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#a87548"/>
      <stop offset="1" stop-color="#6f4526"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect x="${pad}" y="${imgY}" width="${imgW}" height="${imgH}" rx="18" fill="url(#wood)" opacity="0.92"/>
  <rect x="${pad}" y="${imgY}" width="${imgW}" height="${Math.round(imgH * 0.08)}" rx="18" fill="#000" opacity="0.12"/>
  <text x="${w / 2}" y="${Math.round(h * 0.13)}" font-family="Georgia, serif" font-size="${titleSize}" fill="#3a2a1a" text-anchor="middle">${t}</text>
  <text x="${w / 2}" y="${Math.round(h * 0.17)}" font-family="Helvetica, Arial" font-size="${subSize}" fill="#6b5947" text-anchor="middle">${s}</text>
  <text x="${w / 2}" y="${Math.round(h * 0.8)}" font-family="Georgia, serif" font-size="${badgeSize}" fill="#3a2a1a" text-anchor="middle">${b}</text>
  <text x="${w / 2}" y="${Math.round(h * 0.845)}" font-family="Helvetica, Arial" font-size="${metaSize}" fill="#7a6852" text-anchor="middle">${LANG_LABEL[lang] || 'EN'} · ${escapeXml(pf.name)} · ${escapeXml(new Date().toISOString().slice(0, 10))}</text>
</svg>`;
}

function escapeXml(v) {
  return String(v).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

function truncate(v, n) {
  const s = String(v || '');
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/* ---------------- 阶段一：纯文本商业分析 + 主视觉定调（不生图） ---------------- */

function mockAnalyze(job, db) {
  const p = product(db, job.productId) || { title: '新商品' };
  const brief = job.params?.brief || p.brief || {};
  const analysis = visual.analyzeMock(p, brief);
  const spec = visual.buildSpec(analysis, (p.visualSpec?.version || 0) + 1);
  p.analysis = analysis;
  p.visualSpec = spec;
  p.category = analysis.category;
  p.updatedAt = nowISO();
  return { analysis, spec, specOnly: true };
}

async function liveAnalyze(job, db) {
  const p = product(db, job.productId) || { title: '新商品' };
  const brief = job.params?.brief || p.brief || {};
  const pf = platform(job.params?.platform || p.platform);
  const baseAnalysis = visual.analyzeMock(p, brief);
  let analysis = baseAnalysis;

  try {
    const cap = providers.capability('TEXT');
    const prompt = visual.promptFor('analyze', {
      title: p.title,
      platform: pf,
      targetLang: job.params?.lang || 'en',
      rawText: [p.rawText, brief.selling].filter(Boolean).join('；'),
    });
    const { data } = await providers.postJSON('TEXT', '/chat/completions', {
      model: cap.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
      response_format: { type: 'json_object' },
    });
    const text = data?.choices?.[0]?.message?.content || '';
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]);
      analysis = {
        ...baseAnalysis,
        ...parsed,
        palette: Array.isArray(parsed.palette) && parsed.palette.length >= 3 ? parsed.palette : baseAnalysis.palette,
        selling_points: Array.isArray(parsed.selling_points) && parsed.selling_points.length ? parsed.selling_points : baseAnalysis.selling_points,
      };
    }
  } catch {
    /* 文本分析失败时平滑回退到规则引擎版 */
  }

  const spec = visual.buildSpec(analysis, (p.visualSpec?.version || 0) + 1);
  p.analysis = analysis;
  p.visualSpec = spec;
  p.category = analysis.category;
  p.updatedAt = nowISO();
  return { analysis, spec, specOnly: true };
}

/* ---------------- mock 实现 ---------------- */

const QUALITY_SCALE = { '1k': 1, '2k': 1.5, '4k': 2 };

function imagePlan(job) {
  const params = job.params || {};
  const template = params.template || 'main';
  const pf = platform(params.platform);
  const defaultCnt = template === 'detail' ? 6 : template === 'refine' || template === 'refined' ? 2 : 2;
  const count = clampInt(params.count, 1, 6, defaultCnt);
  const quality = QUALITY_SCALE[params.quality] ? params.quality : '1k';
  const scale = QUALITY_SCALE[quality];
  const baseW = clampInt(params.width, 200, 4000, template === 'display' ? Math.round(pf.w * 0.75) : pf.w);
  const baseH = clampInt(params.height, 200, 4000, template === 'display' ? pf.h : pf.h);
  const w = Math.round(baseW * scale);
  const h = Math.round(baseH * scale);
  return { params, template, pf, count, quality, scale, w, h };
}

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.max(min, n));
}

function mockImage(job, db, ctx) {
  const { template } = imagePlan(job);
  if (template === 'detail') return mockDetail(job, db, ctx);

  const p = product(db, job.productId) || { title: 'Handcrafted Goods', sellingPoints: [] };
  const { params, pf, count, quality, w, h } = imagePlan(job);
  const lang = params.lang || 'en';
  const assets = [];

  const latestUpload = (db.assets || [])
    .filter((a) => a.productId === job.productId && !a.deletedAt && ['upload', 'angle_real', 'refined'].includes(a.kind) && a.url)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const uploadPath = latestUpload ? path.join(ctx.uploadsDir, path.basename(latestUpload.url)) : null;
  let basePhoto = uploadPath && fs.existsSync(uploadPath) ? compose.dataUri(uploadPath) : null;
  if (!basePhoto) {
    const pool = compose.poolPhotos(path.join(process.cwd(), 'demo'));
    if (pool.length) basePhoto = compose.dataUri(pool[0]);
  }

  const bullets = (p.sellingPoints || []).filter(Boolean).slice(0, 3);
  for (let i = 0; i < count; i++) {
    let svg;
    if (basePhoto) {
      const tint = ['#fff6c9', '#e6ecff', '#ddefe3', '#fbe2cf'][i % 4];
      svg = compose.composeCard({
        photo: basePhoto,
        w,
        h,
        title: i === 0 ? p.title : bullets[i % Math.max(1, bullets.length)] || p.title,
        sub: template === 'marketing' ? 'DUKOU · CAMPAIGN' : template === 'display' ? 'DUKOU · SHOWCASE' : 'DUKOU · HERO',
        bullets,
        badge: `${template.toUpperCase()} ${i + 1}`,
        index: i + 1,
        tint,
      });
    } else {
      svg = makePlaceholderSVG({
        title: p.title,
        sub: (p.sellingPoints || [])[i % Math.max(1, (p.sellingPoints || []).length)] || 'Handmade with care',
        lang,
        badge: `${template.toUpperCase()} ${i + 1}`,
        platformId: pf.id,
        w,
        h,
      });
    }
    const asset = addAsset(db, ctx, {
      productId: job.productId,
      kind: template === 'tweak' ? 'marketing' : template,
      url: null,
      width: w,
      height: h,
      meta: {
        model: basePhoto ? 'mock-compose-v1' : 'mock-image-v1',
        template,
        lang,
        platform: pf.id,
        count,
        quality,
        baseW: pf.w,
        baseH: pf.h,
        fromUpload: Boolean(basePhoto),
      },
    });
    const filename = `${asset.id}.svg`;
    fs.writeFileSync(path.join(ctx.uploadsDir, filename), svg, 'utf8');
    asset.url = `/files/${filename}`;
    assets.push(asset.id);
  }
  return { assets };
}

function saveCopy(db, ctx, { productId, lang, platformId, copy, model }) {
  if (!productId) return null;
  return addAsset(db, ctx, {
    kind: 'copy',
    url: null,
    width: 0,
    height: 0,
    productId,
    meta: { model, lang, platform: platformId || null, ...copy },
  });
}

function mockCopy(job, db, ctx) {
  const p = product(db, job.productId) || { title: 'Handcrafted Goods', sellingPoints: [] };
  const lang = (job.params && job.params.lang) || 'en';
  const pf = platform(job.params && job.params.platform);
  const points = (p.sellingPoints || []).length ? p.sellingPoints : ['Handmade', 'Solid wood', 'One of a kind'];
  const title = lang === 'en' ? `${p.title} — Handmade, One of a Kind` : p.title;
  const copy = {
    lang,
    title,
    bullets: points.map((x) => `· ${x}`),
    detail:
      lang === 'en'
        ? `Made by hand, one piece at a time. ${points.join(', ')}. Each item carries marks of its own history — no two are alike.`
        : `${points.join('，')}。手工制作，每一件都有它自己的痕迹。`,
    model: 'mock-copy-v1',
  };
  const asset = saveCopy(db, ctx, { productId: job.productId, lang, platformId: pf.id, copy, model: copy.model });
  return { ...copy, assetId: asset ? asset.id : null };
}

async function mockVideo(job, db, ctx) {
  const report = typeof ctx?.onProgress === 'function' ? ctx.onProgress : () => {};
  const lang = (job.params && job.params.targetLang) || 'en';
  const subtitles = sampleSubtitles(lang);
  const uploadsDir = ctx?.uploadsDir;
  if (!uploadsDir) {
    return { lang, videoUrl: null, srtUrl: null, assetId: null, subtitles, note: 'mock：缺少上传目录，只返回样例字幕', caption: sampleCaption(lang) };
  }

  report(20, '写字幕');
  const id = newId('a');
  const srtName = `${id}.srt`;
  const vttName = `${id}.vtt`;
  fs.writeFileSync(path.join(uploadsDir, srtName), toSrt(subtitles), 'utf8');
  fs.writeFileSync(path.join(uploadsDir, vttName), toVtt(subtitles), 'utf8');
  const srtUrl = `/files/${srtName}`;
  const vttUrl = `/files/${vttName}`;
  const srcVideo = resolveUpload(job.params?.fileUrl, uploadsDir);
  const duration = Number(job.params?.duration) || lastSubtitleEnd(subtitles, 8);

  report(55, '合成样例成片');
  const dubbed = await materializeMockVideo({ srcVideo, subtitles, duration, uploadsDir, id });

  const asset = addAsset(db, ctx, {
    productId: job.productId,
    kind: 'subtitle',
    url: srtUrl,
    width: 0,
    height: 0,
    meta: { lang, segments: subtitles.length, mock: true, videoUrl: dubbed.videoUrl || null, vttUrl },
  });

  report(90, '整理结果');
  return withCaption({
    lang,
    videoUrl: dubbed.videoUrl,
    srtUrl,
    vttUrl,
    assetId: asset.id,
    subtitles,
    note: dubbed.note,
  }, { lang, hint: job.params?.hint, mock: true, report });
}

/* ---------------- live 实现（AI_MOCK=0 且对应能力配好 key 才走这里） ---------------- */

function sniffExt(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return 'png';
}

const EN_IMAGE_HOSTS = /siliconflow|flux|stability|replicate|fal\.|openai|together|deepinfra|novita|bfl/i;

export function imagePromptLang() {
  const forced = String(process.env.IMAGE_PROMPT_LANG || '').toLowerCase();
  if (forced === 'en' || forced === 'zh') return forced;
  const base = String(providers.capability('IMAGE').baseUrl || '').toLowerCase();
  if (!base) return 'zh';
  return EN_IMAGE_HOSTS.test(base) ? 'en' : 'zh';
}

export function imagePrompt(p, { template, lang, w, h, pf, ask, promptLang, needModel, multiRef, stylePreset }) {
  const pLang = promptLang || imagePromptLang();
  // 优先走 visual.mjs 的结构化导演提示词（包含绝对主体锁定 + 主视觉 spec + 5模式隔离）
  const stepMap = {
    refined: 'refine',
    refine: 'refine',
    display: 'display',
    main: 'main',
    marketing: 'poster',
    mockup: 'mockup',
    detail: 'detail',
  };
  const step = stepMap[template] || 'main';
  const targetLang = String(lang || 'zh');
  const isZhTarget = /^zh/i.test(targetLang);
  const displayTitle = visual.sanitizeDisplayTitle(p.title, p.analysis?.categoryName || '') || '精选好物';
  const topPoint = (p.sellingPoints || []).filter(Boolean)[0] || '';
  // 图内文案控制：只给简短主标，若目标语言非中文而商品名是中文，交由模型提炼纯外文短标题，绝不中英混塞导致乱码
  const hasCjk = /[\u4e00-\u9fff]/.test(displayTitle + topPoint);
  const inlineCopy =
    template === 'main' || template === 'marketing'
      ? isZhTarget || !hasCjk
        ? [displayTitle, topPoint ? topPoint.slice(0, 8) : ''].filter(Boolean).join(' · ')
        : ''
      : '';
  const basePrompt = visual.promptFor(step, {
    title: displayTitle,
    categoryName: p.analysis?.categoryName || '',
    spec: p.visualSpec || {},
    analysis: p.analysis || {},
    platform: pf,
    w,
    h,
    lang: pLang,
    targetLang,
    copyText: inlineCopy,
    brandName: p.brief?.brandName || '',
    hasBrandLogo: Boolean(p.brief?.logoAssetId),
    stylePreset: stylePreset || p.brief?.stylePreset || 'auto',
    needModel: Boolean(needModel),
    ratio: w === h ? '1:1 方形' : w > h ? '16:9 横版' : '9:16 竖版',
  });

  const points = (p.sellingPoints || []).slice(0, 3).join(', ');
  const marketLine = visual.marketLine(p.market || '');
  const extra = [
    marketLine,
    points ? `Core selling points to reflect visually: ${points}.` : '',
    ask ? `Additional user brief: ${truncate(ask, 160)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const anchorNote = multiRef ? (pLang === 'en' ? ANCHOR_NOTE_EN : ANCHOR_NOTE_ZH) : '';
  return `${basePrompt} ${extra}${anchorNote}`.trim();
}

async function liveCopy(job, db, ctx) {
  const p = product(db, job.productId) || {};
  const lang = (job.params && job.params.lang) || 'en';
  const pf = platform(job.params && job.params.platform);
  const cap = providers.capability('TEXT');

  const prompt = [
    `你是跨境电商运营，为 ${lang} 市场写一条 listing。`,
    `商品：${p.title || ''}`,
    `已知卖点：${(p.sellingPoints || []).join('、') || '（未填，可自行从描述提炼）'}`,
    p.rawText ? `原始描述：${p.rawText}` : '',
    '要求：标题不超过 80 字符；bullets 3–5 条，每条 40 字符内；detail 一段 60–90 词。',
    '只返回 JSON：{"title":"","bullets":[""],"detail":""}，不要任何解释。',
  ]
    .filter(Boolean)
    .join('\n');

  const body = {
    model: cap.model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.7,
    response_format: { type: 'json_object' },
  };

  let { data } = await providers.postJSON('TEXT', '/chat/completions', body);
  let text = data?.choices?.[0]?.message?.content || '';
  if (!text.trim()) throw new Error('文案模型返回空内容');

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('文案模型没按 JSON 返回');
    parsed = JSON.parse(m[0]);
  }

  const copy = {
    lang,
    title: String(parsed.title || p.title || '').slice(0, 200),
    bullets: Array.isArray(parsed.bullets) ? parsed.bullets.map(String).slice(0, 6) : [],
    detail: String(parsed.detail || ''),
    model: cap.model,
  };
  const asset = saveCopy(db, ctx, { productId: job.productId, lang, platformId: pf.id, copy, model: copy.model });
  return { ...copy, assetId: asset ? asset.id : null };
}

async function generateOneImage(p, { template, lang, pf, w, h, index, promptOverride, reference, ask, ctx, needModel, imageModel, stylePreset }) {
  // 硬拦截：除了纯无图调试，禁止在没有参考图的情况下盲目出商品图（防止"传耳机出玻璃杯"）
  if (!reference || (Array.isArray(reference) && reference.length === 0)) {
    throw new Error('[渡口防漂移守卫] 缺少有效的产品参考图，已拦截生成以防主体漂移，请先上传产品实拍图。');
  }
  // 多角度实拍：多张时让参考图一起生效（单张仍按字符串传）
  const refPayload = Array.isArray(reference) ? (reference.length === 1 ? reference[0] : reference) : reference;

  const cap = providers.capability('IMAGE');
  const prompt = promptOverride || imagePrompt(p, {
    template,
    lang,
    w,
    h,
    pf,
    ask,
    needModel,
    stylePreset,
    multiRef: Array.isArray(reference) && reference.length > 1,
  });
  const siliconflow = /siliconflow/i.test(cap.baseUrl);
  const ark = /volces|ark\.cn-beijing/i.test(cap.baseUrl);
  if (ark && w * h > 4_624_220) {
    const k = Math.sqrt(4_624_220 / (w * h));
    w = Math.max(200, Math.floor((w * k) / 8) * 8);
    h = Math.max(200, Math.floor((h * k) / 8) * 8);
  }
  // 方舟出图有最小面积要求（921,600 像素，如淘宝 800x800=640,000 会报 400），不足时等比放大
  if (ark && w * h < 921_600) {
    const k = Math.sqrt(921_600 / (w * h));
    w = Math.ceil((w * k) / 8) * 8;
    h = Math.ceil((h * k) / 8) * 8;
  }

  // 前端底栏可动态指定出图模型；未指定时回落到 .env 的 IMAGE_MODEL
  const useModel = String(imageModel || process.env.IMAGE_MODEL || cap.model || '').trim() || cap.model;

  const body = siliconflow
    ? {
        model: useModel,
        prompt,
        negative_prompt: 'different product, wrong object, glass cup, warped product, extra parts, floating objects, text, watermark, logo, oversaturated',
        image_size: `${w}x${h}`,
        batch_size: 1,
        num_inference_steps: 28,
        guidance_scale: 7.5,
        image: refPayload,
      }
    : ark
    ? {
        model: useModel,
        prompt,
        size: `${w}x${h}`,
        response_format: process.env.IMAGE_RESPONSE === 'b64_json' ? 'b64_json' : 'url',
        watermark: false,
        image: refPayload,
      }
    : {
        model: useModel,
        prompt,
        size: `${w}x${h}`,
        n: 1,
        image: refPayload,
      };

  const { data } = await providers.postJSON('IMAGE', '/images/generations', body, { timeout: 180_000 });

  const first = data?.images?.[0] || data?.data?.[0] || null;
  if (!first) throw new Error('出图接口没有返回图片');
  const buf = first.b64_json ? Buffer.from(first.b64_json, 'base64') : await providers.download(first.url);

  const id = newId('a');
  const ext = sniffExt(buf);
  const filename = `${id}.${ext}`;
  fs.writeFileSync(path.join(ctx.uploadsDir, filename), buf);
  return {
    id,
    filename,
    meta: { model: useModel, template, lang, platform: pf.id, w, h, quality: null, index },
  };
}

/** 品牌 Logo 的 dataURI（brief.logoAssetId 指向已入库素材） */
function logoDataUri(p, db, productId, uploadsDir) {
  const id = p?.brief?.logoAssetId;
  if (!id) return '';
  const a = (db.assets || []).find((x) => x.id === id && x.url && !x.deletedAt);
  return a ? dataUriFor(a.url, uploadsDir) : '';
}

/** 成图微调：图 1 = 当前成图，图 2 = 商品主参考，只改用户点名的地方 */
async function liveTweakImage(job, db, ctx) {
  const p = product(db, job.productId) || {};
  const params = job.params || {};
  const pf = platform(params.platform || p.platform);
  const lang = String(params.lang || (p.targetLangs || [])[0] || 'zh');

  const baseName = path.basename(String(params.baseImageUrl || ''));
  const baseAssetRecord = baseName
    ? (db.assets || []).find((a) => !a.deletedAt && a.url === `/files/${baseName}`)
    : null;
  const w = Number(params.width) || Number(baseAssetRecord?.width) || Math.round(pf.w || 1200);
  const h = Number(params.height) || Number(baseAssetRecord?.height) || Math.round(pf.h || Math.round(w * 1.34));
  let baseUri = '';
  if (baseName && fs.existsSync(path.join(ctx.uploadsDir, baseName))) {
    baseUri = dataUriFor(`/files/${baseName}`, ctx.uploadsDir) || '';
  }
  if (!baseUri) {
    const latest = (db.assets || [])
      .filter((a) => a.productId === job.productId && !a.deletedAt && a.url && ['marketing', 'main', 'display', 'mockup', 'detail'].includes(a.kind))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    baseUri = latest ? dataUriFor(latest.url, ctx.uploadsDir) || '' : '';
  }
  if (!baseUri) throw new Error('未找到可微调的成图，请先生成一张再试。');

  const { uri: mainRef } = pickReferenceUri(db, job.productId, ctx.uploadsDir);
  const logoSrc = logoDataUri(p, db, job.productId, ctx.uploadsDir);
  const refs = [baseUri, mainRef || '', logoSrc || ''].filter(Boolean);

  const brandLine = p.brief?.brandName ? ` Brand name: "${p.brief.brandName}".` : '';
  const logoSentence = logoSrc ? ' A brand logo reference is attached — keep it in its original corner placement, undistorted.' : '';
  const prompt = [
    'Strictly based on Reference Image 1 (the current commercial poster),',
    "apply ONLY the user's requested edits while keeping the layout, lighting, typography style and the exact product geometry, materials and logo placement from Reference Image 2 consistent.",
    `User edit request: ${truncate(String(params.prompt || ''), 300)}.`,
    brandLine,
    logoSentence,
    'Never render placeholder text such as "未命名商品", "Untitled" or "New Product".',
  ]
    .filter(Boolean)
    .join(' ');

  const one = await generateOneImage(p, {
    template: 'marketing',
    lang,
    pf,
    w,
    h,
    index: 0,
    promptOverride: prompt,
    reference: refs.length > 1 ? refs : refs[0],
    ctx,
    imageModel: params.imageModel,
  });
  const asset = addAsset(db, ctx, {
    productId: job.productId,
    kind: 'marketing',
    url: `/files/${one.filename}`,
    width: w,
    height: h,
    meta: {
      ...one.meta,
      tweak: true,
      tweakPrompt: String(params.prompt || '').slice(0, 200),
      baseImageUrl: String(params.baseImageUrl || ''),
    },
  });
  return { assets: [asset.id], assetId: asset.id, note: '基于当前成图局部微调（已锁定原产品结构）' };
}

async function liveImage(job, db, ctx) {
  const { template } = imagePlan(job);
  // 严格路由：如果请求的是 detail，直接分发给 6 段详情页管线，绝不走普通单图通道
  if (template === 'detail') return liveDetail(job, db, ctx);
  // 成图微调：以当前成图为第 1 参考、商品原始主参考为第 2 参考，只改用户点名的部分
  if ((job.params || {}).mode === 'tweak') return liveTweakImage(job, db, ctx);

  const p = product(db, job.productId) || {};
  const { params, pf, count, quality, w, h } = imagePlan(job);
  const lang = params.lang || 'en';
  const needModel = Boolean(params.needModel || p.brief?.model === 'yes');
  const assets = [];
  const errors = [];

  // 严格复用锁定的基底素材库：精修图(refined) > 多视角实拍(angle_real) > 生成视角(angle) > 初始原图(upload)
  const { uri: reference, asset: refAsset } = pickReferenceUri(db, job.productId, ctx.uploadsDir);
  if (!reference) {
    throw new Error('当前商品还没有参考图，请先上传产品实拍图后再生成。');
  }
  const referenceUris = pickReferenceUris(db, job.productId, ctx.uploadsDir);
  const logoSrc = logoDataUri(p, db, job.productId, ctx.uploadsDir);
  if (logoSrc) referenceUris.push(logoSrc);
  const refList = referenceUris.length > 1 ? referenceUris : reference;

  const CONCURRENCY = Math.max(1, Math.min(3, Number(process.env.IMAGE_CONCURRENCY) || 2));
  const jobsQueue = Array.from({ length: count }, (_, i) => i);
  const report = typeof ctx?.onProgress === 'function' ? ctx.onProgress : () => {};
  let finished = 0;
  report(12, `参考图已锁定，开始出图（共 ${count} 张）`);
  const worker = async () => {
    while (jobsQueue.length) {
      const i = jobsQueue.shift();
      try {
        const one = await generateOneImage(p, {
          template,
          lang,
          pf,
          w,
          h,
          index: i,
          reference: refList,
          ask: params.prompt,
          ctx,
          needModel,
          imageModel: params.imageModel,
          stylePreset: params.stylePreset || p.brief?.stylePreset || 'auto',
        });
        const asset = addAsset(db, ctx, {
          productId: job.productId,
          kind: template,
          url: `/files/${one.filename}`,
          width: w,
          height: h,
          meta: {
            ...one.meta,
            count,
            quality,
            usedRefined: refAsset?.kind === 'refined',
            refAssetId: refAsset?.id || null,
            specVersion: p.visualSpec?.version || 1,
          },
        });
        assets.push(asset.id);
      } catch (err) {
        errors.push(err.message);
      } finally {
        finished += 1;
        // 真实进度：12% 起步，出图阶段占到 95%
        report(12 + Math.round((finished / Math.max(1, count)) * 83), `已完成 ${finished}/${count} 张`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, count || 1) }, worker));
  if (assets.length === 0 && errors.length) throw new Error(errors[0]);
  return { assets, errors, usedRefined: refAsset?.kind === 'refined' };
}

/* ---------------- 字幕翻译 & 短视频 ---------------- */

const VIDEO_LANG_NAMES = {
  en: '英语',
  th: '泰语',
  vi: '越南语',
  ja: '日语',
  ko: '韩语',
  ru: '俄语',
  pt: '葡萄牙语',
  zh: '中文',
};

/** 去掉句末弱停顿标点，保留句号/问号/感叹号 */
function tidySubtitlePhrase(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[，、,;；]+$/u, '')
    .trim();
}

function charWeight(text) {
  return Math.max(1, [...String(text || '')].length);
}

/**
 * 把一段口播按意群切开：中文优先看 ，。！？；、；英文看 .?! 以及合适的逗号停顿。
 * 不合并、不翻译，只切文本。
 */
export function splitPhraseText(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];

  const splitKeeping = (input, re) => {
    const parts = String(input).split(re).filter((p) => p != null && p !== '');
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const cur = parts[i];
      if (re.test(cur) && out.length) {
        out[out.length - 1] += cur;
      } else if (!re.test(cur)) {
        out.push(cur);
      }
    }
    return out.map((p) => p.trim()).filter(Boolean);
  };

  // 先按强句读切开
  let chunks = splitKeeping(raw, /([。！？!?；;]+)/u);
  if (chunks.length <= 1) chunks = [raw];

  // 再把仍含多个意群的长句按弱停顿切开
  const refined = [];
  for (const chunk of chunks) {
    const hasCjk = /[\u4e00-\u9fff]/.test(chunk);
    const weakRe = hasCjk ? /([，、]+)/u : /(,\s+)/u;
    if (!weakRe.test(chunk)) {
      refined.push(chunk);
      continue;
    }
    // 中文：有逗号/顿号就按意群切开（「这是一个鼠标，拥有很好的传感器，手感很好」→ 三段）
    // 英文：只在足够长时按逗号切开，避免 Yes, ok 被切碎
    const len = [...chunk].length;
    const shouldSplit = hasCjk
      ? true
      : len >= 20 && (chunk.match(/,/g) || []).length >= 1;
    if (!shouldSplit) {
      refined.push(chunk);
      continue;
    }
    const pieces = splitKeeping(chunk, weakRe);
    if (pieces.length <= 1) refined.push(chunk);
    else refined.push(...pieces);
  }

  return refined.map(tidySubtitlePhrase).filter(Boolean);
}

/**
 * 在父段 [start,end] 内按字符权重分配时间轴，不重叠，最后一条贴齐 end。
 */
export function allocatePhraseTimings(phrases, start, end) {
  const list = (phrases || []).map((p) => String(p || '').trim()).filter(Boolean);
  if (!list.length) return [];
  const s0 = Number(start);
  let e0 = Number(end);
  const startOk = Number.isFinite(s0) ? s0 : 0;
  if (!Number.isFinite(e0) || e0 <= startOk) {
    const chars = list.reduce((n, p) => n + charWeight(p), 0);
    e0 = startOk + Math.max(1.2, chars * 0.35);
  }
  const weights = list.map(charWeight);
  const totalW = weights.reduce((a, b) => a + b, 0);
  const span = e0 - startOk;
  const out = [];
  let cursor = startOk;
  for (let i = 0; i < list.length; i++) {
    const share = span * (weights[i] / totalW);
    const next = i === list.length - 1 ? e0 : cursor + share;
    const a = Math.round(cursor * 100) / 100;
    let b = Math.round(next * 100) / 100;
    if (b <= a) b = Math.round((a + 0.05) * 100) / 100;
    out.push({ start: a, end: b, text: list[i] });
    cursor = next;
  }
  if (out.length) {
    out[out.length - 1].end = Math.round(e0 * 100) / 100;
    if (out[out.length - 1].end <= out[out.length - 1].start) {
      out[out.length - 1].end = Math.round((out[out.length - 1].start + 0.05) * 100) / 100;
    }
  }
  return out;
}

/**
 * 保留 ASR 多段；若某一段本身含多个意群/过长，再按短语切开并重分配该段时间轴。
 */
export function refineSubtitleSegments(segments) {
  const src = Array.isArray(segments) ? segments : [];
  const out = [];
  for (const seg of src) {
    const text = String(seg?.text || '').trim();
    if (!text) continue;
    const start = Number(seg.start) || 0;
    const end = Number(seg.end) || 0;
    const phrases = splitPhraseText(text);
    if (phrases.length <= 1) {
      out.push({ start, end: end > start ? end : start, text: phrases[0] || text });
      continue;
    }
    out.push(...allocatePhraseTimings(phrases, start, end));
  }
  return out;
}

/** 翻译结果一行对一行；模型少返回时用原文补齐，绝不把多行合成一行 */
export function zipTranslatedSubtitles(segments, translatedLines) {
  const lines = Array.isArray(translatedLines) ? translatedLines : [];
  return (segments || []).map((s, i) => {
    const fallback = String(s.text || '').trim();
    const got = lines[i] != null ? String(lines[i]).trim() : '';
    return {
      start: s.start,
      end: s.end,
      text: got || fallback,
    };
  });
}

async function translateLines(lines, targetLang, hint) {
  if (!lines.length) return [];
  const cap = providers.capability('TEXT');
  const langName = VIDEO_LANG_NAMES[targetLang] || targetLang;
  const promptParts = [
    `把下面每条字幕翻译成${langName}（语言代码 ${targetLang}），保持口播语气、简短。`,
    '严格一行对一行：不要合并多行，不要拆成更多行，不要调换顺序。',
    '如果某条字幕已经是目标语言，请保留原意，只做必要的轻微润色，不要生硬改写或换一套说法。',
  ];
  const cleanedHint = typeof hint === 'string' ? hint.trim() : '';
  if (cleanedHint) {
    promptParts.push(
      '以下是用户对视频内容的补充说明，请优先按语境理解不确定或多义的词，保持口语、不要生硬直译。',
      '这段说明不是口播原文，不要把它当成字幕，也不要用它覆盖、改写或替换语音识别得到的原文。只把它当作翻译时的语境参考。',
      `用户补充说明：${cleanedHint}`,
    );
  }
  promptParts.push(
    `只返回 JSON：{"lines":[""]}，lines 数组长度必须等于 ${lines.length}，与输入一一对应。`,
    JSON.stringify({ lines }),
  );
  const prompt = promptParts.join('\n');
  const { data } = await providers.postJSON('TEXT', '/chat/completions', {
    model: cap.model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3,
    response_format: { type: 'json_object' },
  });
  const text = data?.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || '{}');
  const out = Array.isArray(parsed.lines) ? parsed.lines.map(String) : [];
  // 绝不因模型少返回而塌缩成一行：缺的用原文补
  return lines.map((line, i) => {
    const got = out[i] != null ? String(out[i]).trim() : '';
    return got || line;
  });
}

function toSrt(segments) {
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const ts = (s) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const sec = Math.floor((ms % 60_000) / 1000);
    return `${pad(h)}:${pad(m)}:${pad(sec)},${pad(ms % 1000, 3)}`;
  };
  return segments
    .map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.text}\n`)
    .join('\n');
}

function toVtt(segments) {
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const ts = (s) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const sec = Math.floor((ms % 60_000) / 1000);
    return `${pad(h)}:${pad(m)}:${pad(sec)}.${pad(ms % 1000, 3)}`;
  };
  const body = segments
    .map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.text}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

/** ffmpeg subtitles 滤镜路径转义（Windows 盘符冒号、反斜杠、中文路径） */
function escapeFfmpegFilterPath(p) {
  return String(p)
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

function pickSubtitleFont() {
  const win = process.platform === 'win32';
  const candidates = win
    ? [
        { file: 'C:\\Windows\\Fonts\\msyh.ttc', name: 'Microsoft YaHei', dir: 'C:\\Windows\\Fonts' },
        { file: 'C:\\Windows\\Fonts\\msyhbd.ttc', name: 'Microsoft YaHei', dir: 'C:\\Windows\\Fonts' },
        { file: 'C:\\Windows\\Fonts\\simhei.ttf', name: 'SimHei', dir: 'C:\\Windows\\Fonts' },
        { file: 'C:\\Windows\\Fonts\\arialuni.ttf', name: 'Arial Unicode MS', dir: 'C:\\Windows\\Fonts' },
        { file: 'C:\\Windows\\Fonts\\arial.ttf', name: 'Arial', dir: 'C:\\Windows\\Fonts' },
      ]
    : [
        { file: '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', name: 'Noto Sans CJK SC', dir: '/usr/share/fonts/opentype/noto' },
        { file: '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', name: 'Noto Sans', dir: '/usr/share/fonts/truetype/noto' },
        { file: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', name: 'DejaVu Sans', dir: '/usr/share/fonts/truetype/dejavu' },
        { file: '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', name: 'Liberation Sans', dir: '/usr/share/fonts/truetype/liberation' },
        { file: '/usr/share/fonts/truetype/freefont/FreeSans.ttf', name: 'FreeSans', dir: '/usr/share/fonts/truetype/freefont' },
      ];
  for (const c of candidates) {
    if (fs.existsSync(c.file)) return { fontsdir: c.dir, fontName: c.name };
  }
  return { fontsdir: null, fontName: 'Sans' };
}

/**
 * 把 SRT 烧进画面（硬字幕）。样式：正文 #F5F0E6，底条/描边 #0A2E5C，居中偏下。
 * 优先 libass subtitles 滤镜；若环境无 libass 则降级 drawtext 逐句硬烧；均失败时由调用方退回 H.264 兼容配音成片 + 软字幕轨。
 */
function escapeDrawtext(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ');
}

function findFontFile() {
  const win = process.platform === 'win32';
  const files = win
    ? [
        'C:\\Windows\\Fonts\\msyh.ttc',
        'C:\\Windows\\Fonts\\simhei.ttf',
        'C:\\Windows\\Fonts\\arial.ttf',
      ]
    : [
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
        '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
        '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
      ];
  return files.find((f) => fs.existsSync(f)) || null;
}

async function burnSubtitlesOntoVideo({ srcVideo, srtPath, subtitles = [], outPath }) {
  const ffmpeg = await getFfmpeg();
  if (!ffmpeg) throw new Error('本机没有 ffmpeg，无法烧入字幕');
  if (!srcVideo || !fs.existsSync(srcVideo)) throw new Error('没有可烧字幕的视频');
  if (!srtPath || !fs.existsSync(srtPath)) throw new Error('没有字幕文件');

  const { fontsdir, fontName } = pickSubtitleFont();
  const style = [
    `FontName=${fontName}`,
    'FontSize=22',
    'PrimaryColour=&H00E6F0F5', // #F5F0E6
    'OutlineColour=&H005C2E0A', // #0A2E5C
    'BackColour=&HB20A2E5C',
    'BorderStyle=3',
    'Outline=2',
    'Shadow=0',
    'Alignment=2',
    'MarginV=42',
  ].join(',');
  const escSrt = escapeFfmpegFilterPath(srtPath);
  // 限制长边 <=1280（防止 1080p/4K 视频在 512MB 容器烧字幕时 OOM），偶数对齐 yuv420p
  const safeScale = "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2";
  const lowMemX264 = [
    '-threads', '1',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-crf', '24',
    '-x264-params', 'rc-lookahead=10:ref=1:bframes=0',
    '-pix_fmt', 'yuv420p',
  ];
  let subFilter = `subtitles='${escSrt}':force_style='${style}'`;
  if (fontsdir) subFilter = `subtitles='${escSrt}':fontsdir='${escapeFfmpegFilterPath(fontsdir)}':force_style='${style}'`;
  const vf = `${safeScale},${subFilter}`;

  try {
    await runTool(
      ffmpeg,
      [
        '-y',
        '-threads', '1',
        '-i',
        srcVideo,
        '-vf',
        vf,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-sn',
        ...lowMemX264,
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        outPath,
      ],
      180_000,
    );
    if (fs.existsSync(outPath) && fs.statSync(outPath).size >= 64) return;
  } catch (subErr) {
    // 若 libass subtitles 不可用且存在字幕数组，自动降级尝试 drawtext 逐句硬烧
    const validLines = (subtitles || []).filter((s) => String(s?.text || '').trim());
    const fontFile = findFontFile();
    if (!validLines.length || validLines.length > 40) throw subErr;
    const drawFilters = validLines.map((s) => {
      const st = Math.max(0, Number(s.start) || 0).toFixed(2);
      const ed = Math.max(Number(st) + 0.1, Number(s.end) || (Number(st) + 2)).toFixed(2);
      const fontArg = fontFile ? `fontfile='${escapeFfmpegFilterPath(fontFile)}':` : '';
      return `drawtext=${fontArg}text='${escapeDrawtext(s.text)}':fontcolor=#F5F0E6:fontsize=26:box=1:boxcolor=#0A2E5C@0.82:boxborderw=10:x=(w-text_w)/2:y=h-th-42:enable='between(t,${st},${ed})'`;
    });
    await runTool(
      ffmpeg,
      [
        '-y',
        '-threads', '1',
        '-i',
        srcVideo,
        '-vf',
        `${safeScale},${drawFilters.join(',')}`,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-sn',
        ...lowMemX264,
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        outPath,
      ],
      180_000,
    );
  }
  if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 64) throw new Error('烧字幕后的成片没有写出来');
}

function mimeOf(filename) {
  const ext = path.extname(filename).toLowerCase();
  return (
    {
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.webm': 'video/webm',
      '.m4a': 'audio/mp4',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.aac': 'audio/aac',
    }[ext] || 'application/octet-stream'
  );
}

const execFileAsync = promisify(execFile);

const SAMPLE_SUBS = {
  en: [
    { start: 0.0, end: 2.4, text: 'This table was made by hand.' },
    { start: 2.4, end: 5.1, text: 'Solid wood, no chemical finish.' },
    { start: 5.1, end: 8.0, text: 'One piece only.' },
  ],
  th: [
    { start: 0.0, end: 2.4, text: 'โต๊ะตัวนี้ทำด้วยมือ' },
    { start: 2.4, end: 5.1, text: 'ไม้จริง ไม่เคลือบสารเคมี' },
    { start: 5.1, end: 8.0, text: 'มีเพียงชิ้นเดียว' },
  ],
  vi: [
    { start: 0.0, end: 2.4, text: 'Chiếc bàn này được làm thủ công.' },
    { start: 2.4, end: 5.1, text: 'Gỗ nguyên tấm, không phủ hóa chất.' },
    { start: 5.1, end: 8.0, text: 'Chỉ có một chiếc.' },
  ],
  ja: [
    { start: 0.0, end: 2.4, text: 'このテーブルは手作りです。' },
    { start: 2.4, end: 5.1, text: '無垢材で、化学塗装はしていません。' },
    { start: 5.1, end: 8.0, text: '一点ものです。' },
  ],
  ko: [
    { start: 0.0, end: 2.4, text: '이 테이블은 수작업으로 만들었습니다.' },
    { start: 2.4, end: 5.1, text: '원목이며 화학 마감제를 쓰지 않았습니다.' },
    { start: 5.1, end: 8.0, text: '단 한 점뿐입니다.' },
  ],
  ru: [
    { start: 0.0, end: 2.4, text: 'Этот стол сделан вручную.' },
    { start: 2.4, end: 5.1, text: 'Массив дерева, без химической отделки.' },
    { start: 5.1, end: 8.0, text: 'Только один экземпляр.' },
  ],
  pt: [
    { start: 0.0, end: 2.4, text: 'Esta mesa foi feita à mão.' },
    { start: 2.4, end: 5.1, text: 'Madeira maciça, sem acabamento químico.' },
    { start: 5.1, end: 8.0, text: 'Peça única.' },
  ],
  zh: [
    { start: 0.0, end: 2.4, text: '这张桌子是手工做的。' },
    { start: 2.4, end: 5.1, text: '实木，没有化学油漆。' },
    { start: 5.1, end: 8.0, text: '只此一件。' },
  ],
};

function sampleSubtitles(lang) {
  return (SAMPLE_SUBS[lang] || SAMPLE_SUBS.en).map((s) => ({ ...s }));
}

const CAPTION_MAX = 280;

const SAMPLE_CAPTIONS = {
  en: 'Handmade solid wood. One piece only.',
  th: 'โต๊ะไม้จริงทำด้วยมือ ชิ้นเดียวเท่านั้น',
  vi: 'Bàn gỗ nguyên tấm làm thủ công — chỉ có một chiếc.',
  ja: '一点ものの手作り無垢材テーブル。',
  ko: '수작업 원목 테이블, 오직 한 점.',
  ru: 'Стол из массива, сделан вручную. Только один.',
  pt: 'Mesa de madeira maciça, feita à mão. Peça única.',
  zh: '一张纯手工实木桌，只此一件。',
};

function sampleCaption(lang) {
  return SAMPLE_CAPTIONS[lang] || SAMPLE_CAPTIONS.en;
}

function clipCaption(text) {
  const s = String(text || '')
    .trim()
    .replace(/^["“”«»「『]+/, '')
    .replace(/["“”«»」』]+$/, '')
    .trim();
  if (!s) return '';
  const chars = [...s];
  return chars.length > CAPTION_MAX ? chars.slice(0, CAPTION_MAX).join('') : s;
}

async function generateCaption(subtitles, targetLang, hint) {
  const lines = (subtitles || []).map((s) => String(s.text || '').trim()).filter(Boolean);
  if (!lines.length) return '';
  const cap = providers.capability('TEXT');
  const langName = VIDEO_LANG_NAMES[targetLang] || targetLang;
  const parts = [
    `根据下面的视频字幕，用${langName}（语言代码 ${targetLang}）写一句简短抓眼的发帖标题或勾子，用来发到 X（Twitter）。`,
    '只要一句，像「GitHub该如何更好的使用？」这种口吻：点出主题、引发好奇，不要复述或罗列字幕，不要长段落。',
    `不超过 ${CAPTION_MAX} 个字符。只输出文案本身，不要加引号、不要解释、不要前后缀。`,
  ];
  const cleanedHint = typeof hint === 'string' ? hint.trim() : '';
  if (cleanedHint) {
    parts.push(
      '以下是用户对视频内容的补充说明，请用它帮助理解主题，但不要把这段说明原文当成文案。',
      `用户补充说明：${cleanedHint}`,
    );
  }
  parts.push('字幕：', JSON.stringify({ lines }));
  const { data } = await providers.postJSON('TEXT', '/chat/completions', {
    model: cap.model,
    messages: [{ role: 'user', content: parts.join('\n') }],
    temperature: 0.6,
  });
  return clipCaption(data?.choices?.[0]?.message?.content || '');
}

async function withCaption(result, { lang, hint, mock, report } = {}) {
  try {
    report?.(96, '写发帖文案');
    const caption = mock
      ? sampleCaption(lang)
      : await generateCaption(result.subtitles, lang, hint);
    result.caption = caption || '';
  } catch {
    result.caption = '';
  }
  return result;
}

function resolveUpload(fileUrl, uploadsDir) {
  if (!fileUrl || !uploadsDir) return null;
  const name = path.basename(String(fileUrl));
  if (!name || name === '.' || name === '..') return null;
  const file = path.join(uploadsDir, name);
  return fs.existsSync(file) ? file : null;
}

function lastSubtitleEnd(subtitles, fallback = 8) {
  let max = 0;
  for (const s of subtitles || []) {
    const end = Number(s.end);
    if (Number.isFinite(end) && end > max) max = end;
  }
  return max > 0 ? max : fallback;
}

let cachedFfmpeg;
let cachedFfprobe;
let cachedFfmpegInfo;

async function whichTool(names) {
  for (const name of names) {
    if (!name) continue;
    try {
      await execFileAsync(name, ['-version'], { timeout: 5000, windowsHide: true });
      return name;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function getFfmpeg() {
  if (cachedFfmpeg !== undefined) return cachedFfmpeg;
  const candidates = [process.env.FFMPEG_PATH, 'ffmpeg', 'ffmpeg.exe'].filter(Boolean);
  let found = await whichTool(candidates);
  if (!found) {
    try {
      const mod = await import('ffmpeg-static');
      const staticBin = mod?.default || mod;
      if (typeof staticBin === 'string' && fs.existsSync(staticBin)) {
        found = await whichTool([staticBin]);
      }
    } catch {
      /* optional static fallback not installed */
    }
  }
  cachedFfmpeg = found;
  return cachedFfmpeg;
}

async function getFfprobe() {
  if (cachedFfprobe === undefined) {
    cachedFfprobe = await whichTool([process.env.FFPROBE_PATH, 'ffprobe', 'ffprobe.exe'].filter(Boolean));
  }
  return cachedFfprobe;
}

export async function ffmpegStatus() {
  if (cachedFfmpegInfo) return cachedFfmpegInfo;
  const bin = await getFfmpeg();
  if (!bin) {
    cachedFfmpegInfo = { available: false, hasLibx264: false, hasSubtitles: false, hasDrawtext: false };
    return cachedFfmpegInfo;
  }
  let hasLibx264 = false;
  let hasSubtitles = false;
  let hasDrawtext = false;
  try {
    const [{ stdout: filters }, { stdout: encoders }] = await Promise.all([
      execFileAsync(bin, ['-hide_banner', '-filters'], { timeout: 5000, windowsHide: true }),
      execFileAsync(bin, ['-hide_banner', '-encoders'], { timeout: 5000, windowsHide: true }),
    ]);
    hasSubtitles = /\bsubtitles\b/.test(filters);
    hasDrawtext = /\bdrawtext\b/.test(filters);
    hasLibx264 = /\blibx264\b/.test(encoders);
  } catch { /* ignore */ }
  cachedFfmpegInfo = { available: true, hasLibx264, hasSubtitles, hasDrawtext };
  return cachedFfmpegInfo;
}

async function runTool(bin, args, timeoutMs = 120_000) {
  try {
    return await execFileAsync(bin, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  } catch (err) {
    const detail = String(err.stderr || err.message || err).replace(/\s+/g, ' ').slice(0, 280);
    throw new Error(`${path.basename(String(bin))} 失败：${detail}`);
  }
}

async function probeDuration(file) {
  const ffprobe = await getFfprobe();
  if (ffprobe) {
    try {
      const { stdout } = await runTool(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], 20_000);
      const n = Number(String(stdout).trim());
      if (Number.isFinite(n) && n > 0) return n;
    } catch {
      /* fall through */
    }
  }
  const ffmpeg = await getFfmpeg();
  if (!ffmpeg) return null;
  try {
    await runTool(ffmpeg, ['-i', file], 20_000);
  } catch (err) {
    const m = String(err.message || '').match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return null;
}

function beepFilter(subtitles, totalDur) {
  const parts = [`anullsrc=r=44100:cl=mono:d=${totalDur.toFixed(3)}[base]`];
  const labels = ['[base]'];
  (subtitles || []).forEach((s, i) => {
    const start = Math.max(0, Number(s.start) || 0);
    const win = Math.max(0.08, (Number(s.end) || start + 0.2) - start);
    const dur = Math.min(0.16, Math.max(0.08, win * 0.35));
    const delay = Math.round(start * 1000);
    parts.push(`sine=frequency=880:sample_rate=44100:duration=${dur.toFixed(3)},volume=0.22,adelay=${delay}|${delay}[b${i}]`);
    labels.push(`[b${i}]`);
  });
  parts.push(`${labels.join('')}amix=inputs=${labels.length}:duration=first:dropout_transition=0:normalize=0[aout]`);
  return parts.join(';');
}

async function renderBeepTrackVideo({ srcVideo, subtitles, duration, outPath }) {
  const ffmpeg = await getFfmpeg();
  if (!ffmpeg) throw new Error('本机没有 ffmpeg');
  const total = Math.max(1, Number(duration) || lastSubtitleEnd(subtitles, 8));
  const filter = beepFilter(subtitles, total);
  if (srcVideo) {
    try {
      await runTool(ffmpeg, [
        '-i', srcVideo,
        '-filter_complex', filter,
        '-map', '0:v:0',
        '-map', '[aout]',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-shortest',
        '-movflags', '+faststart',
        outPath,
      ]);
      return;
    } catch {
      await runTool(ffmpeg, [
        '-i', srcVideo,
        '-filter_complex', filter,
        '-map', '0:v:0',
        '-map', '[aout]',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-shortest',
        '-movflags', '+faststart',
        outPath,
      ]);
      return;
    }
  }
  await runTool(ffmpeg, [
    '-f', 'lavfi',
    '-i', `color=c=0x0A2E5C:s=640x360:r=25:d=${total.toFixed(3)}`,
    '-filter_complex', filter,
    '-map', '0:v:0',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',
    '-movflags', '+faststart',
    outPath,
  ]);
}

async function materializeMockVideo({ srcVideo, subtitles, duration, uploadsDir, id }) {
  const ffmpeg = await getFfmpeg();
  const outName = `${id}.mp4`;
  const outPath = path.join(uploadsDir, outName);
  const url = `/files/${outName}`;

  if (ffmpeg) {
    try {
      await renderBeepTrackVideo({ srcVideo, subtitles, duration, outPath });
      let note = srcVideo
        ? 'mock：已生成可播放成片（音轨为卡点提示音，未接真 TTS），不做口型同步'
        : 'mock：未上传原视频，已生成可播放样例成片（卡点提示音），不做口型同步';
      try {
        const srtTmp = path.join(os.tmpdir(), `${id}-burn.srt`);
        const burned = path.join(uploadsDir, `${id}-burned.mp4`);
        fs.writeFileSync(srtTmp, toSrt(subtitles || []), 'utf8');
        await burnSubtitlesOntoVideo({ srcVideo: outPath, srtPath: srtTmp, outPath: burned });
        fs.renameSync(burned, outPath);
        try { fs.unlinkSync(srtTmp); } catch { /* ignore */ }
        note += '；样例字幕已烧入画面';
      } catch (burnErr) {
        note += `；字幕未烧入画面：${burnErr.message}`;
      }
      return { videoUrl: url, note };
    } catch (err) {
      if (!srcVideo) {
        return { videoUrl: null, note: `mock：字幕已生成，成片未生成：${err.message}` };
      }
    }
  }

  if (srcVideo) {
    const ext = path.extname(srcVideo) || '.mp4';
    const copyName = `${id}${ext}`;
    const copyPath = path.join(uploadsDir, copyName);
    fs.copyFileSync(srcVideo, copyPath);
    return {
      videoUrl: `/files/${copyName}`,
      note: ffmpeg
        ? 'mock：成片合成失败，已用原视频拷贝作为可播放成片（未换音轨）。字幕与 srt 已生成。'
        : 'mock：本机没有 ffmpeg，成片沿用原视频、未换音轨。字幕与 srt 已生成。安装 ffmpeg 后可合成卡点音/配音成片。',
    };
  }

  return {
    videoUrl: null,
    note: 'mock：本机没有 ffmpeg，且没有原视频，只出字幕和 srt。安装 ffmpeg 后可演示成片。',
  };
}

function atempoFilter(ratio) {
  const parts = [];
  let r = ratio;
  if (!Number.isFinite(r) || r <= 0) return null;
  r = Math.min(Math.max(r, 0.5 ** 4), 2 ** 4);
  while (r > 2.0001) {
    parts.push('atempo=2.0');
    r /= 2;
  }
  while (r < 0.4999) {
    parts.push('atempo=0.5');
    r *= 2;
  }
  parts.push(`atempo=${Math.max(0.5, Math.min(2, r)).toFixed(3)}`);
  return parts.join(',');
}

function pickTtsConfig(lang) {
  const cap = providers.capability('ASR');
  const host = String(cap.baseUrl || '').toLowerCase();
  const override = String(process.env.ASR_TTS_MODEL || '').trim();
  if (host.includes('siliconflow')) {
    // CosyVoice2 没有独立 language 参数；语种由 input 文本决定。
    // 官方支持中/英/日/韩及方言；俄语、葡萄牙语不在官方列表，仍走同一路径与默认音色 alex。
    const model = override || 'FunAudioLLM/CosyVoice2-0.5B';
    return { cap, model, voice: `${model}:alex`, format: 'mp3', lang: lang || 'en' };
  }
  return { cap, model: override || 'tts-1', voice: 'alloy', format: 'mp3', lang: lang || 'en' };
}

async function ttsToFile(text, outPath, lang) {
  const { cap, model, voice, format } = pickTtsConfig(lang);
  if (!cap.baseUrl || !cap.key) throw new Error('ASR 未配置，无法调用 /audio/speech 配音');
  const body = { model, input: String(text).slice(0, 400), voice, response_format: format };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch(`${cap.baseUrl}/audio/speech`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cap.key}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok) {
      const msg = buf.toString('utf8').slice(0, 200);
      throw new Error(`TTS upstream ${res.status}: ${msg}`);
    }
    if (buf.length < 64) throw new Error('TTS 返回的音频太短');
    fs.writeFileSync(outPath, buf);
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('TTS 超时');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fitClipToWindow(ffmpeg, src, dest, srcDur, window) {
  const ratio = srcDur / Math.max(0.08, window);
  if (!srcDur || ratio <= 1.08) {
    fs.copyFileSync(src, dest);
    return dest;
  }
  const filter = atempoFilter(ratio);
  if (!filter) {
    fs.copyFileSync(src, dest);
    return dest;
  }
  await runTool(ffmpeg, ['-i', src, '-filter:a', filter, '-c:a', 'pcm_s16le', dest], 30_000);
  return dest;
}

async function mixTimedClips(clips, totalDur, outWav) {
  const ffmpeg = await getFfmpeg();
  if (!ffmpeg) throw new Error('本机没有 ffmpeg');
  const args = ['-f', 'lavfi', '-t', totalDur.toFixed(3), '-i', 'anullsrc=r=24000:cl=mono'];
  for (const c of clips) args.push('-i', c.file);
  const filters = clips.map((c, i) => {
    const delay = Math.max(0, Math.round((Number(c.start) || 0) * 1000));
    return `[${i + 1}:a]adelay=${delay}:all=1,aformat=sample_rates=24000:channel_layouts=mono[s${i}]`;
  });
  const mixInputs = ['[0:a]', ...clips.map((_, i) => `[s${i}]`)].join('');
  filters.push(`${mixInputs}amix=inputs=${clips.length + 1}:duration=first:dropout_transition=0:normalize=0[aout]`);
  args.push('-filter_complex', filters.join(';'), '-map', '[aout]', '-t', totalDur.toFixed(3), '-c:a', 'pcm_s16le', outWav);
  await runTool(ffmpeg, args, 120_000);
}

async function isBrowserFriendlyH264(ffmpeg, videoPath) {
  try {
    await runTool(ffmpeg, ['-i', videoPath], 15_000);
  } catch (err) {
    const msg = String(err.message || '');
    // 只有明确为 H.264 且 8-bit yuv420p 时才允许直接 copy；手机拍的 HEVC/H.265 或 10bit 必须转码 H.264 以防 Windows 电脑黑屏
    return /Video:\s*h264\b/i.test(msg) && /\byuv420p\b/i.test(msg) && !/yuv420p10/i.test(msg);
  }
  return false;
}

async function muxAudioFileOntoVideo(videoPath, audioPath, outPath, srtPath = null) {
  const ffmpeg = await getFfmpeg();
  if (!ffmpeg) throw new Error('本机没有 ffmpeg');
  const hasSrt = srtPath && fs.existsSync(srtPath);
  const canCopyVideo = await isBrowserFriendlyH264(ffmpeg, videoPath);
  const lowMemTranscode = [
    '-threads', '1',
    '-vf', "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-crf', '24',
    '-x264-params', 'rc-lookahead=10:ref=1:bframes=0',
    '-pix_fmt', 'yuv420p',
  ];
  const vArgs = canCopyVideo ? ['-threads', '1', '-c:v', 'copy'] : lowMemTranscode;
  // 优先内封 mov_text 字幕轨进 MP4（且非 H.264 自动转成电脑/手机通吃的低内存 H.264 yuv420p），失败自动降级纯音轨
  if (hasSrt) {
    try {
      await runTool(ffmpeg, [
        '-y',
        '-threads', '1',
        '-i', videoPath,
        '-i', audioPath,
        '-i', srtPath,
        '-filter_complex', '[1:a]apad[aout]',
        '-map', '0:v:0',
        '-map', '[aout]',
        '-map', '2:s:0',
        ...vArgs,
        '-c:a', 'aac',
        '-b:a', '128k',
        '-c:s', 'mov_text',
        '-disposition:s:0', 'default',
        '-shortest',
        '-movflags', '+faststart',
        outPath,
      ]);
      return;
    } catch { /* fallback below */ }
  }
  const argsMain = [
    '-y',
    '-threads', '1',
    '-i', videoPath,
    '-i', audioPath,
    '-filter_complex', '[1:a]apad[aout]',
    '-map', '0:v:0',
    '-map', '[aout]',
    ...vArgs,
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',
    '-movflags', '+faststart',
    outPath,
  ];
  try {
    await runTool(ffmpeg, argsMain);
    return;
  } catch {
    await runTool(ffmpeg, [
      '-y',
      '-threads', '1',
      '-i', videoPath,
      '-i', audioPath,
      '-filter_complex', '[1:a]apad[aout]',
      '-map', '0:v:0',
      '-map', '[aout]',
      ...lowMemTranscode,
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      '-movflags', '+faststart',
      outPath,
    ]);
  }
}

async function withBudget(ms, fn, message) {
  let timer;
  try {
    return await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function dubVideo({ srcVideo, subtitles, lang, outPath, srtPath, report }) {
  const ffmpeg = await getFfmpeg();
  if (!ffmpeg) throw new Error('本机没有 ffmpeg，无法合成配音成片');
  if (!srcVideo) throw new Error('没有原视频，无法合成配音成片');
  const lines = (subtitles || []).filter((s) => String(s.text || '').trim());
  if (!lines.length) throw new Error('没有可配音的字幕');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dukou-dub-'));
  try {
    const clips = [];
    const conc = 2;
    let cursor = 0;
    let done = 0;
    const worker = async () => {
      while (cursor < lines.length) {
        const i = cursor;
        cursor += 1;
        const seg = lines[i];
        const raw = path.join(tmp, `tts_${i}.mp3`);
        await ttsToFile(String(seg.text).trim(), raw, lang);
        const dur = (await probeDuration(raw)) || 0;
        const window = Math.max(0.08, (Number(seg.end) || 0) - (Number(seg.start) || 0));
        const fitted = path.join(tmp, `fit_${i}.wav`);
        await fitClipToWindow(ffmpeg, raw, fitted, dur, window);
        clips.push({ i, file: fitted, start: Number(seg.start) || 0 });
        done += 1;
        report?.(55 + Math.round((done / lines.length) * 25), `配音 ${done}/${lines.length}`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(conc, lines.length) }, worker));
    clips.sort((a, b) => a.i - b.i);

    const videoDur = (await probeDuration(srcVideo)) || lastSubtitleEnd(lines, 8);
    const total = Math.max(videoDur, lastSubtitleEnd(lines, videoDur));
    const mixed = path.join(tmp, 'dub.wav');
    await mixTimedClips(clips, total, mixed);
    report?.(88, '正在把配音合成到成片');
    const dubbedOnly = path.join(tmp, 'dubbed.mp4');
    await muxAudioFileOntoVideo(srcVideo, mixed, dubbedOnly, srtPath);

    const srtFile = path.join(tmp, 'burn.srt');
    fs.writeFileSync(srtFile, toSrt(lines), 'utf8');
    report?.(92, '烧入画面硬字幕');
    try {
      await burnSubtitlesOntoVideo({ srcVideo: dubbedOnly, srtPath: srtFile, subtitles: lines, outPath });
      return { hardsub: true };
    } catch (burnErr) {
      fs.copyFileSync(dubbedOnly, outPath);
      return { hardsub: false, hardsubError: burnErr.message };
    }
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

async function liveVideo(job, db, ctx) {
  const report = typeof ctx?.onProgress === 'function' ? ctx.onProgress : () => {};
  const params = job.params || {};
  const targetLang = params.targetLang || 'en';
  if (!params.fileUrl) throw new Error('没有传视频。选一个文件再点翻译并配音。');

  const name = path.basename(String(params.fileUrl));
  const file = path.join(ctx.uploadsDir, name);
  if (!fs.existsSync(file)) throw new Error('上传的视频找不到，重新选一次文件');

  report(12, '语音识别中');
  const cap = providers.capability('ASR');
  const buf = fs.readFileSync(file);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mimeOf(name) }), name);
  form.append('model', cap.model);
  form.append('response_format', 'verbose_json');

  const { data } = await providers.postForm('ASR', '/audio/transcriptions', form, { timeout: 300_000 });
  const rawSegments = Array.isArray(data.segments) ? data.segments : [];
  const sourceText = String(data.text || '').trim();
  if (!sourceText && !rawSegments.length) throw new Error('语音识别没返回文字，检查文件里有没有人声');

  const asrSegments = rawSegments.length
    ? rawSegments.map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: String(s.text || '').trim() })).filter((s) => s.text)
    : [{ start: 0, end: Number(params.duration) || 0, text: sourceText }];

  // 按口播意群切开：ASR 多段保留；单段过长/含多个意群时再切，并在父段时间轴内分配
  const cueSegments = refineSubtitleSegments(asrSegments);

  report(40, '翻译字幕');
  const translated = await translateLines(cueSegments.map((s) => s.text), targetLang, params.hint);
  const subtitles = zipTranslatedSubtitles(cueSegments, translated);

  const id = newId('a');
  const filename = `${id}.srt`;
  const vttName = `${id}.vtt`;
  const srtPath = path.join(ctx.uploadsDir, filename);
  fs.writeFileSync(srtPath, toSrt(subtitles), 'utf8');
  fs.writeFileSync(path.join(ctx.uploadsDir, vttName), toVtt(subtitles), 'utf8');
  const srtUrl = `/files/${filename}`;
  const vttUrl = `/files/${vttName}`;
  const asset = addAsset(db, ctx, {
    productId: job.productId,
    kind: 'subtitle',
    url: srtUrl,
    width: 0,
    height: 0,
    meta: { lang: targetLang, segments: subtitles.length, asr: cap.model, source: name, vttUrl },
  });

  let videoUrl = null;
  let hardsub = false;
  let note = '已生成目标语言字幕。配音成片未生成。';
  try {
    report(55, '生成配音');
    const outName = `${id}.mp4`;
    const outPath = path.join(ctx.uploadsDir, outName);
    const dubResult = await withBudget(
      120_000,
      () => dubVideo({ srcVideo: file, subtitles, lang: targetLang, outPath, srtPath, report }),
      '配音合成超时，先返回字幕',
    );
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 64) throw new Error('成片文件没有写出来');
    videoUrl = `/files/${outName}`;
    hardsub = !!dubResult?.hardsub;
    asset.meta.videoUrl = videoUrl;
    asset.meta.hardsub = hardsub;
    if (hardsub) {
      note = '已生成目标语言字幕与配音成片（字幕已烧入画面），不做口型同步与音色克隆';
    } else {
      note = `已生成目标语言配音成片与网页字幕轨（硬字幕未烧入：${dubResult?.hardsubError || '环境未提供 libass'}；已内封 MP4 字幕轨与 .vtt/.srt）。不做口型同步。`;
    }
  } catch (err) {
    videoUrl = null;
    note = `字幕已生成，成片未生成：${err.message}。不做口型同步。`;
  }

  return withCaption({
    lang: targetLang,
    videoUrl,
    hardsub,
    srtUrl,
    vttUrl,
    assetId: asset.id,
    subtitles,
    note,
  }, { lang: targetLang, hint: params.hint, mock: false, report });
}

const MIME_BY_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function dataUriFor(url, uploadsDir) {
  if (!url) return null;
  if (/^https?:\/\//.test(url) || url.startsWith('data:')) return url;
  if (!url.startsWith('/files/')) return null;
  const file = path.join(uploadsDir, path.basename(url));
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(file).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'image/png';
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

function latestUploadUrl(db, productId) {
  const p = product(db, productId);
  if (!p) return null;
  const uploads = (p.assets || [])
    .map((id) => db.assets.find((a) => a.id === id))
    .filter((a) => a && !a.deletedAt && ['refined', 'upload', 'angle_real'].includes(a.kind) && a.url);
  return uploads.length ? uploads[uploads.length - 1].url : null;
}

function clipPrompt(p, params) {
  const base = (p.sellingPoints || []).slice(0, 2).join('，');
  if (params.prompt) return String(params.prompt);
  return [
    `电商商品短视频：${p.title || '手作商品'}`,
    base ? `突出${base}` : '',
    '缓慢推近 + 轻微横移，暖色自然光，真实材质细节，画面干净无文字，适合竖版信息流投放',
  ]
    .filter(Boolean)
    .join('；');
}

function mockClip(job, db, ctx) {
  const p = product(db, job.productId) || { title: 'Handcrafted Goods' };
  const svg = makePlaceholderSVG({
    title: p.title,
    sub: 'CLIP · mock',
    lang: 'en',
    badge: 'VIDEO MOCK',
    platformId: (job.params && job.params.platform) || 'shopee',
    w: 720,
    h: 1280,
  });
  const asset = addAsset(db, ctx, {
    productId: job.productId,
    kind: 'clip',
    url: null,
    width: 720,
    height: 1280,
    meta: { model: 'mock-clip-v1', mock: true },
  });
  const filename = `${asset.id}.svg`;
  fs.writeFileSync(path.join(ctx.uploadsDir, filename), svg, 'utf8');
  asset.url = `/files/${filename}`;
  return {
    assets: [asset.id],
    clipUrl: null,
    posterUrl: asset.url,
    note: 'mock：Seedance 未接或 AI_MOCK=1，这里只出首帧预览，不生成真视频',
  };
}

async function liveClip(job, db, ctx) {
  const p = product(db, job.productId) || {};
  const params = job.params || {};
  const firstFrame = dataUriFor(params.imageUrl || latestUploadUrl(db, job.productId), ctx.uploadsDir);
  const prompt = clipPrompt(p, params);

  const { buffer, model, taskId, ms } = await seedance.generateClip({
    prompt,
    firstFrame,
    model: params.model || undefined,
    resolution: params.resolution || '720p',
    duration: Number(params.duration) || 5,
    cameraFixed: Boolean(params.cameraFixed),
  });

  const id = newId('a');
  const filename = `${id}.mp4`;
  fs.writeFileSync(path.join(ctx.uploadsDir, filename), buffer);
  const asset = addAsset(db, ctx, {
    productId: job.productId,
    kind: 'clip',
    url: `/files/${filename}`,
    width: 0,
    height: 0,
    meta: { model, taskId, ms, seconds: Number(params.duration) || 5, hasFirstFrame: Boolean(firstFrame), prompt },
  });

  return {
    assets: [asset.id],
    clipUrl: `/files/${filename}`,
    note: `Seedance 出片 ${Number(params.duration) || 5}s · ${Math.round(ms / 1000)}s 生成`,
  };
}

/* ---------------- 视觉备料：精修底图 + 一致性多视角（永久锁定复用） ---------------- */

function visualPlan(job) {
  const params = job.params || {};
  const brief = params.brief || {};
  const pf = platform(params.platform);
  const realAngles = Array.isArray(params.realAngles) ? params.realAngles : [];
  return { params, brief, pf, realAngles, angles: visual.anglePlan({ realAngles }) };
}

function mockVisual(job, db, ctx) {
  const p = product(db, job.productId) || { title: 'Handcrafted Goods' };
  const { brief, pf, angles } = visualPlan(job);
  const analysis = p.analysis || visual.analyzeMock(p, brief);
  const spec = p.visualSpec || visual.buildSpec(analysis, 1);
  p.analysis = analysis;
  p.visualSpec = spec;

  const assets = [];
  for (const r of visual.refinePlan(pf)) {
    const asset = addAsset(db, ctx, { productId: job.productId, kind: 'refined', url: null, width: r.w, height: r.h, meta: { crop: r.crop, mock: true } });
    const svg = makePlaceholderSVG({ title: p.title, sub: `REFINED · ${r.crop}`, lang: 'en', badge: 'REFINED', platformId: pf.id, w: r.w, h: r.h });
    const filename = `${asset.id}.svg`;
    fs.writeFileSync(path.join(ctx.uploadsDir, filename), svg, 'utf8');
    asset.url = `/files/${filename}`;
    assets.push(asset.id);
  }
  for (const angle of angles.generate) {
    const asset = addAsset(db, ctx, { productId: job.productId, kind: 'angle', url: null, width: 1000, height: 1000, meta: { angle, mock: true } });
    const svg = makePlaceholderSVG({
      title: p.title,
      sub: `${visual.ANGLE_LABEL[angle] || angle} · mock`,
      lang: 'en',
      badge: angle.toUpperCase(),
      platformId: pf.id,
      w: 1000,
      h: 1000,
    });
    const filename = `${asset.id}.svg`;
    fs.writeFileSync(path.join(ctx.uploadsDir, filename), svg, 'utf8');
    asset.url = `/files/${filename}`;
    assets.push(asset.id);
  }
  return {
    assets,
    spec,
    analysis,
    plan: angles,
    note: 'mock：精修与视角已锁定入库',
  };
}

async function liveVisual(job, db, ctx) {
  const p = product(db, job.productId) || {};
  const { params, brief, pf, angles } = visualPlan(job);

  // 关键修复：备料阶段必须先拿到用户上传的原图作为 reference，绝不允许无图盲生！
  const { uri: uploadReference, asset: uploadAsset } = pickReferenceUri(db, job.productId, ctx.uploadsDir, ['angle_real', 'upload']);
  if (!uploadReference) {
    throw new Error('未找到用户上传的产品实拍图，无法进行精修与多视角备料。请先上传产品原图。');
  }
  const visualUris = pickReferenceUris(db, job.productId, ctx.uploadsDir, ['angle_real', 'upload']);
  const visualRef = visualUris.length > 1 ? visualUris : uploadReference;

  const analysis = p.analysis || visual.analyzeMock(p, brief);
  const spec = p.visualSpec || visual.buildSpec(analysis, 1);
  p.analysis = analysis;
  p.visualSpec = spec;

  const lang = imagePromptLang();
  const assets = [];
  const errors = [];

  // 1. 生成并锁定「资产 A：产品精修底图（1:1 与 3:4）」——强制传入 uploadReference
  for (const r of visual.refinePlan(pf)) {
    try {
      const prompt = visual.promptFor('refine', { title: visual.sanitizeDisplayTitle(p.title, p.analysis?.categoryName || ''), w: r.w, h: r.h, spec, lang });
      const one = await generateOneImage(p, {
        template: 'refined',
        lang: 'en',
        pf,
        w: r.w,
        h: r.h,
        index: 0,
        promptOverride: prompt,
        reference: visualRef,
        ctx,
        imageModel: params.imageModel,
      });
      const asset = addAsset(db, ctx, {
        productId: job.productId,
        kind: 'refined',
        url: `/files/${one.filename}`,
        width: r.w,
        height: r.h,
        meta: { ...one.meta, crop: r.crop, sourceUploadId: uploadAsset?.id || null },
      });
      assets.push(asset.id);
    } catch (err) {
      errors.push(`精修 ${r.crop}: ${err.message}`);
    }
  }

  // 2. 基于刚锁定的精修底图（优先）或原图，生成可推断的「资产 B：一致性多视角图」
  const { uri: angleReference } = pickReferenceUri(db, job.productId, ctx.uploadsDir, ['refined', 'angle_real', 'upload']);
  for (const angle of angles.generate) {
    try {
      const prompt = visual.promptFor('angle', { title: visual.sanitizeDisplayTitle(p.title, p.analysis?.categoryName || ''), angle, spec, lang });
      const one = await generateOneImage(p, {
        template: 'angle',
        lang: 'en',
        pf,
        w: 1000,
        h: 1000,
        index: 0,
        promptOverride: prompt,
        reference: angleReference || visualRef,
        ctx,
        imageModel: params.imageModel,
      });
      const asset = addAsset(db, ctx, {
        productId: job.productId,
        kind: 'angle',
        url: `/files/${one.filename}`,
        width: 1000,
        height: 1000,
        meta: { ...one.meta, angle },
      });
      assets.push(asset.id);
    } catch (err) {
      errors.push(`${visual.ANGLE_LABEL[angle] || angle}: ${err.message}`);
    }
  }

  if (!assets.length) throw new Error(errors[0] || '基底素材生成失败');
  return { assets, spec, analysis, plan: angles, errors, note: '精修与多视角基底素材已锁定入库，后续全程复用' };
}

/* ---------------- 详情页六段（6 屏完整结构） ---------------- */

async function planDetailCopyWithAI(p, segIds, { lang = 'en', detailSpecs = [], certNote = '' } = {}) {
  try {
    if (providers.isMock() || !providers.has('TEXT')) return null;
    const cap = providers.capability('TEXT');
    const safeTitle = visual.sanitizeDisplayTitle(p?.title, p?.analysis?.categoryName || '') || 'target product';
    const specsSummary = (detailSpecs || [])
      .filter((d) => d && d.label && String(d.value || '').trim())
      .map((d) => `${d.label}: ${String(d.value).trim()}`)
      .join('; ');
    const sys = [
      'You are a senior e-commerce detail-page information designer.',
      `Generate concrete, authentic, product-specific infographic copy for each requested detail-page panel strictly in target language "${lang}" ONLY (NEVER mix two languages).`,
      'Every panel MUST contain real, specific, tangible product information (craftsmanship parts, materials, mechanism/texture, usage scenes, structured specs, realistic QC badges) — NEVER generic poster slogans, NEVER fabricated official certificates/red seals, and NEVER unrelated furniture/wood-cracking warranty copy.',
      'Keep every string concise and crisp so an image-generation model renders every letter sharply without typos:',
      '- headline: 2–5 short words (or 4–10 Chinese chars)',
      '- subtitle: 1 crisp line (5–10 words or 10–18 Chinese chars)',
      '- bullets: exactly 3 objects { "title": "2-4 words / 4-6 chars", "desc": "5-9 words / 8-16 chars" }',
      '- callouts (for "detail" panel): exactly 3 physical parts VISIBLE on this exact product { "part": "2-3 words / 4-7 chars", "spec": "3-6 words / 6-12 chars" }',
      '- scenes (for "scene" panel): exactly 2 real usage scenes { "title": "2-3 words / 4-6 chars", "desc": "5-9 words / 8-14 chars" }',
      '- specs (for "spec" panel): 4 concrete spec rows { "label": "1-2 words / 2-4 chars", "value": "2-5 words / 4-10 chars" }',
      '- badges (for "feature"/"reason" panels): exactly 3 trust points { "title": "2-3 words / 4-6 chars", "desc": "4-7 words / 6-12 chars" }',
      'Return ONLY a valid JSON object keyed by panel id, e.g. { "brand": {...}, "selling": {...}, "detail": {...}, ... }.',
    ].join('\n');
    const userPrompt = [
      `Product: ${safeTitle}`,
      `Category: ${p?.analysis?.categoryName || p?.analysis?.category || 'general'}`,
      `Selling points: ${(p?.sellingPoints || p?.analysis?.selling_points || []).join(' / ') || 'infer from product'}`,
      `Differences: ${(p?.analysis?.differences || []).join(' / ') || ''}`,
      `Extra description: ${String(p?.rawText || '').slice(0, 300)}`,
      specsSummary ? `User-supplied specs: ${specsSummary}` : '',
      certNote ? `Qualification note: ${certNote}` : '',
      `Panels to generate (JSON keys): ${segIds.join(', ')}`,
    ]
      .filter(Boolean)
      .join('\n');

    const { data } = await providers.postJSON(
      'TEXT',
      '/chat/completions',
      {
        model: cap.model || 'deepseek-chat',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: userPrompt },
        ],
      },
      { timeout: 18_000 },
    );
    const raw = String(data?.choices?.[0]?.message?.content || '').trim();
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : raw;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    const parsed = JSON.parse(start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function detailPlanFor(job, db, aiPanels = null) {
  const p = product(db, job.productId) || { title: '精选商品' };
  const params = job.params || {};
  const pf = platform(params.platform || p.platform);
  const needModel = Boolean(params.needModel ?? (p.brief?.model === 'yes'));
  const mergedCertIds = [
    ...(Array.isArray(p.brief?.certAssetIds) ? p.brief.certAssetIds : []),
    ...(Array.isArray(params.certAssetIds) ? params.certAssetIds : []),
  ].filter((v, i, arr) => v && arr.indexOf(v) === i);
  const certNote = String(params.certNote ?? p.brief?.certNote ?? '').trim();
  const detailCount = Math.max(2, Math.min(8, Math.round(Number(params.count || p.brief?.detailCount || 6))));
  const stylePreset = String(params.stylePreset || p.brief?.stylePreset || 'auto');
  // 彻底移除 geo.anchors(p) 实木餐桌硬编码兜底串词，防止跨品类出现「5年结构保修，开裂免费换板」
  const plan = visual.detailPlan(p, {
    platform: pf,
    lang: params.lang || 'en',
    promptLang: imagePromptLang(),
    needModel,
    brandName: p.brief?.brandName || '',
    hasBrandLogo: Boolean(p.brief?.logoAssetId),
    detailSpecs: Array.isArray(p.brief?.detailSpecs) ? p.brief.detailSpecs : [],
    certNote,
    hasCertImages: mergedCertIds.length > 0,
    count: detailCount,
    stylePreset,
    aiPanels,
  });
  return { p, pf, plan, mergedCertIds, detailCount, stylePreset, certNote };
}
function mockDetail(job, db, ctx) {
  const { p, pf, plan } = detailPlanFor(job, db);
  const assets = [];
  const latestUpload = (db.assets || [])
    .filter((a) => a.productId === job.productId && !a.deletedAt && ['refined', 'angle_real', 'upload'].includes(a.kind) && a.url)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const uploadPath = latestUpload ? path.join(ctx.uploadsDir, path.basename(latestUpload.url)) : null;
  let basePhoto = uploadPath && fs.existsSync(uploadPath) ? compose.dataUri(uploadPath) : null;
  if (!basePhoto) {
    const pool = compose.poolPhotos(path.join(process.cwd(), 'demo'));
    if (pool.length) basePhoto = compose.dataUri(pool[0]);
  }
  for (const seg of plan) {
    const asset = addAsset(db, ctx, {
      productId: job.productId,
      kind: 'detail',
      url: null,
      width: seg.w,
      height: seg.h,
      meta: { template: 'detail', segment: seg.id, segTitle: seg.title, index: seg.index, copy: seg.copy, mock: true },
    });
    const svg = basePhoto
      ? compose.composeCard({
          photo: basePhoto,
          w: seg.w,
          h: seg.h,
          title: seg.title,
          sub: seg.copy.split('\n')[0],
          badge: `DETAIL ${seg.index}`,
          index: seg.index,
          segment: seg.id,
        })
      : makePlaceholderSVG({
          title: `${seg.index}. ${seg.title}`,
          sub: seg.copy.split('\n')[0],
          lang: 'en',
          badge: `DETAIL ${seg.index}`,
          platformId: pf.id,
          w: seg.w,
          h: seg.h,
        });
    const filename = `${asset.id}.svg`;
    fs.writeFileSync(path.join(ctx.uploadsDir, filename), svg, 'utf8');
    asset.url = `/files/${filename}`;
    assets.push(asset.id);
  }
  return {
    assets,
    segments: plan.map((s) => ({ index: s.index, id: s.id, title: s.title, w: s.w, h: s.h, copy: s.copy })),
    note: `mock：${plan.length} 屏详情页已按结构生成`,
  };
}

async function liveDetail(job, db, ctx) {
  const params = job.params || {};
  const report = typeof ctx?.onProgress === 'function' ? ctx.onProgress : () => {};
  const draftPlan = detailPlanFor(job, db);
  report(6, `正在策划 ${draftPlan.plan.length} 屏详情页具体商品卖点与解剖标注`);
  const aiPanels = await planDetailCopyWithAI(
    draftPlan.p,
    draftPlan.plan.map((s) => s.id),
    {
      lang: params.lang || 'en',
      detailSpecs: Array.isArray(draftPlan.p.brief?.detailSpecs) ? draftPlan.p.brief.detailSpecs : [],
      certNote: draftPlan.certNote || '',
    },
  );
  const { p, pf, plan, mergedCertIds, stylePreset } = aiPanels ? detailPlanFor(job, db, aiPanels) : draftPlan;
  // 严格锁定精修底图与多视角参考图，保证各屏产品外观 100% 统一
  const { uri: reference, asset: refAsset } = pickReferenceUri(db, job.productId, ctx.uploadsDir, ['refined', 'angle_real', 'angle', 'upload']);
  if (!reference) {
    throw new Error('生成详情页前缺少产品参考图，请先上传产品实拍图。');
  }
  const detailUris = pickReferenceUris(db, job.productId, ctx.uploadsDir, ['refined', 'angle_real', 'angle', 'upload']);
  const detailLogo = logoDataUri(p, db, job.productId, ctx.uploadsDir);
  if (detailLogo) detailUris.push(detailLogo);
  const refList = detailUris.length > 1 ? detailUris : reference;
  // 卖家额外上传的营业执照 / 食品许可证 / 质检证书：只喂给资质背书屏（feature），其余屏不塞以免干扰画面
  const certUris = (mergedCertIds || [])
    .map((id) => (db.assets || []).find((a) => a.id === id && !a.deletedAt))
    .filter(Boolean)
    .map((a) => dataUriFor(a.url, ctx.uploadsDir))
    .filter(Boolean);

  const assets = [];
  const errors = [];
  const queue = [...plan];
  let finished = 0;
  report(12, `素材与分屏卖点已锁定，开始并发生成 ${plan.length} 屏详情页`);
  const worker = async () => {
    while (queue.length) {
      const seg = queue.shift();
      try {
        const segRefs = seg.id === 'feature' && certUris.length
          ? [...(Array.isArray(refList) ? refList : [refList]), ...certUris]
          : refList;
        const one = await generateOneImage(p, {
          template: 'detail',
          lang: params.lang || 'en',
          pf,
          w: seg.w,
          h: seg.h,
          index: seg.index,
          promptOverride: seg.prompt,
          reference: segRefs,
          ctx,
          imageModel: params.imageModel,
          stylePreset,
        });
        const asset = addAsset(db, ctx, {
          productId: job.productId,
          kind: 'detail',
          url: `/files/${one.filename}`,
          width: seg.w,
          height: seg.h,
          meta: {
            ...one.meta,
            template: 'detail',
            segment: seg.id,
            segTitle: seg.title,
            index: seg.index,
            copy: seg.copy,
            usedRefined: refAsset?.kind === 'refined',
            specVersion: p.visualSpec?.version || 1,
          },
        });
        assets.push(asset.id);
      } catch (err) {
        errors.push(`${seg.index}.${seg.title}: ${err.message}`);
      } finally {
        finished += 1;
        report(12 + Math.round((finished / Math.max(1, plan.length)) * 84), `已完成 ${finished}/${plan.length} 屏`);
      }
    }
  };
  const detailConc = Math.max(1, Math.min(3, Number(process.env.IMAGE_CONCURRENCY) || 2));
  await Promise.all(Array.from({ length: Math.min(detailConc, plan.length) }, worker));
  if (!assets.length) throw new Error(errors[0] || '详情页生成全失败');
  return {
    assets,
    segments: plan.map((s) => ({ index: s.index, id: s.id, title: s.title, w: s.w, h: s.h, copy: s.copy })),
    errors,
    note: `${plan.length} 屏详情页已生成${errors.length ? `（${errors.length} 屏失败）` : ''}`,
  };
}

/* ============ GEO 内容资产 ============ */

function saveTextAsset(db, ctx, { productId, kind, text, meta = {} }) {
  return addAsset(db, ctx, {
    kind,
    url: null,
    width: 0,
    height: 0,
    productId,
    meta: { model: meta.model || 'geo-v1', text, ...meta },
  });
}

function mockGeo(job, db, ctx) {
  const p = product(db, job.productId) || { title: 'Handcrafted Goods' };
  const brief = (job.params && job.params.brief) || p.brief || {};
  const qs = geo.questions(p, brief);
  const ancs = geo.anchors(p);
  const kws = geo.keywords(p, (job.params && job.params.lang) || 'en');
  const bl = geo.blocks(p, qs, ancs);

  const assets = [];
  const a1 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'faq', text: bl.faq.map((f) => `Q: ${f.q}\nA: ${f.a}`).join('\n\n'), meta: { model: 'mock-geo-v1', part: 'faq' } });
  const a2 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'anchor', text: ancs.map((a) => `${a.before} → ${a.after}（${a.why}）`).join('\n'), meta: { model: 'mock-geo-v1', part: 'anchor' } });
  const a3 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'keyword_layer', text: kws.map((k) => `${k.layer} ${k.term} → ${k.where}`).join('\n'), meta: { model: 'mock-geo-v1', part: 'keyword' } });
  for (const a of [a1, a2, a3]) if (a) assets.push(a.id);

  return {
    assets,
    questions: qs,
    anchors: ancs,
    keywords: kws,
    blocks: bl,
    note: 'mock：问题库与锚点按模板生成，接上 TEXT 模型后会更贴你的品类',
  };
}

async function liveGeo(job, db, ctx) {
  const p = product(db, job.productId) || {};
  const brief = (job.params && job.params.brief) || p.brief || {};
  const cap = providers.capability('TEXT');
  const body = {
    model: cap.model,
    messages: [{ role: 'user', content: geo.promptGeo(p, brief) }],
    temperature: 0.7,
    response_format: { type: 'json_object' },
  };
  const { data } = await providers.postJSON('TEXT', '/chat/completions', body);
  const text = data?.choices?.[0]?.message?.content || '';
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('GEO 模型没按 JSON 返回');
    parsed = JSON.parse(m[0]);
  }
  const qs = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 20) : [];
  const ancs = Array.isArray(parsed.anchors) ? parsed.anchors.slice(0, 6) : [];
  const kws = Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [];
  const bl = parsed.blocks || { faq: [], param: [], compare: [] };

  const assets = [];
  const a1 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'faq', text: (bl.faq || []).map((f) => `Q: ${f.q}\nA: ${f.a}`).join('\n\n'), meta: { model: cap.model, part: 'faq' } });
  const a2 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'anchor', text: ancs.map((a) => `${a.before} → ${a.after}（${a.why}）`).join('\n'), meta: { model: cap.model, part: 'anchor' } });
  const a3 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'keyword_layer', text: kws.map((k) => `${k.layer} ${k.term} → ${k.where}`).join('\n'), meta: { model: cap.model, part: 'keyword' } });
  for (const a of [a1, a2, a3]) if (a) assets.push(a.id);

  return { assets, questions: qs, anchors: ancs, keywords: kws, blocks: bl, note: 'GEO 内容资产已备好，三张卡在仓库「内容资产」里' };
}

/* ============ 询盘解析 ============ */

function mockInquiry(job, db, ctx) {
  const p = product(db, job.productId) || { title: '' };
  const text = (job.params && job.params.text) || '';
  const r = inquiry.parse(text);
  const assets = [];
  const a1 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'inquiry', text, meta: { model: 'mock-inquiry-v1', product: p.title } });
  const a2 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'reply', text: r.reply.en, meta: { model: 'mock-inquiry-v1', lang: 'en' } });
  for (const a of [a1, a2]) if (a) assets.push(a.id);
  return { assets, fields: r.fields, risks: r.risks, tiers: r.tiers, reply: r.reply, summary: r.summary, note: 'mock：五要素按规则抽取，接上 TEXT 模型后更准' };
}

async function liveInquiry(job, db, ctx) {
  const text = (job.params && job.params.text) || '';
  const langs = (job.params && job.params.langs) || ['en', 'zh'];
  const cap = providers.capability('TEXT');
  const body = {
    model: cap.model,
    messages: [{ role: 'user', content: inquiry.promptParse(text, langs) }],
    temperature: 0.5,
    response_format: { type: 'json_object' },
  };
  const { data } = await providers.postJSON('TEXT', '/chat/completions', body);
  const raw = data?.choices?.[0]?.message?.content || '';
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('询盘模型没按 JSON 返回');
    parsed = JSON.parse(m[0]);
  }
  const fields = Array.isArray(parsed.fields) ? parsed.fields : [];
  const risks = Array.isArray(parsed.risks) ? parsed.risks : [];
  const reply = parsed.reply && typeof parsed.reply === 'object' ? parsed.reply : { en: '' };
  const assets = [];
  const a1 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'inquiry', text, meta: { model: cap.model } });
  const a2 = saveTextAsset(db, ctx, { productId: job.productId, kind: 'reply', text: reply.en || Object.values(reply)[0] || '', meta: { model: cap.model, lang: 'en' } });
  for (const a of [a1, a2]) if (a) assets.push(a.id);
  return { assets, fields, risks, tiers: [], reply, summary: fields.map((f) => f.value).filter(Boolean).slice(0, 3).join(' · '), note: '询盘已解析，回信可复制' };
}
