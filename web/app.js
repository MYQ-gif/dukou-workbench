window.addEventListener('error', (e) => { const box=document.querySelector('#chat .chat-inner')||document.body; const p=document.createElement('pre'); p.id='__errbox'; p.textContent='JS ERROR: '+e.message+' @ '+e.filename+':'+e.lineno; box.appendChild(p); });
// 前端逻辑 —— 原生 ES Module，无框架、无构建
// 分工：生图 / 记账 = 主人；视频翻译 = 马；接口层 = 卓
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const state = {
  products: [],
  current: null,
  tab: 'image',
  lastUpload: null,
  lastUploadName: null,
  lastUploadUrl: null,
  lastUploadPreview: null,
  uploads: [],
  video: null,
  platform: 'shopee',
  market: 'sg',
  lang: 'en',
  whTab: 'image',
};

/* 平台表：和 lib/ai.mjs 的 PLATFORMS 保持一致 */
const PLATFORMS = [
  { id: 'taobao', name: '淘宝', region: 'domestic', w: 800, h: 800, color: '#ff5000', short: '淘' },
  { id: 'xianyu', name: '闲鱼', region: 'domestic', w: 800, h: 800, color: '#f5c518', short: '闲' },
  { id: 'jd', name: '京东', region: 'domestic', w: 800, h: 800, color: '#e1251b', short: '京' },
  { id: 'amazon', name: 'Amazon', region: 'overseas', w: 2000, h: 2000, color: '#ff9900', short: 'A' },
  { id: 'ebay', name: 'eBay', region: 'overseas', w: 1600, h: 1600, color: '#0064d2', short: 'e' },
  { id: 'shopee', name: 'Shopee', region: 'overseas', w: 1242, h: 1660, color: '#ee4d2d', short: 'S' },
  { id: 'lazada', name: 'Lazada', region: 'overseas', w: 1000, h: 1000, color: '#0f146d', short: 'L' },
  { id: 'tiktok', name: 'TikTok Shop', region: 'overseas', w: 1080, h: 1920, color: '#111111', short: 'T' },
];
const pf = (id) => PLATFORMS.find((p) => p.id === id) || PLATFORMS.find((p) => p.id === 'shopee');

/* ---------------- API ---------------- */

function formatHttpError(res, data, fallback) {
  const msg = data?.error?.message;
  if (res.status === 429) {
    const retry = res.headers.get('retry-after');
    const wait = retry ? `，请 ${retry} 秒后再试` : '';
    return msg ? `${msg}${wait}` : `请求过于频繁或已触达额度上限${wait}`;
  }
  if (res.status === 405) {
    return `接口请求方式不允许（405）${msg ? `：${msg}` : '，请刷新页面重试'}`;
  }
  return msg || fallback || `HTTP ${res.status}`;
}

async function api(path, { method = 'GET', body, headers, silentAuth = false } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data?.error?.code === 'AUTH_REQUIRED' && !silentAuth) {
      window.__dukouShowAuthGate?.();
    }
    const err = new Error(formatHttpError(res, data));
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

/* ---------------- 商品 ---------------- */

async function loadProducts(preferId) {
  let items = [];
  try {
    const res = await api('/api/products?limit=50', { silentAuth: true });
    items = res.items || [];
  } catch (err) {
    if (err.status === 401) {
      state.products = [];
      state.current = null;
      window.__dukouOnGuestReadOnly?.();
      return;
    }
    throw err;
  }
  state.products = items;
  // 清理已不存在商品的本地残留对话缓存
  try {
    const validIds = new Set(items.map((p) => `dukou:chat:${p.id}`));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('dukou:chat:') && !validIds.has(k)) localStorage.removeItem(k);
    }
  } catch {}
  const sel = $('#prodSel');
  sel.innerHTML = items.length
    ? `<option value="">选择商品…</option>` +
      items.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('')
    : '<option value="">还没有商品</option>';
  if (!items.length) {
    state.current = null;
    $('#hTitle').textContent = '还没有商品';
    $('#pMeta').textContent = '选好平台语言，发张图或说句话就开始';
    syncProductPicker();
    chatReset();
    loadLedger();
    return;
  }
  const target = preferId || (state.current?.id && items.some((p) => p.id === state.current.id) ? state.current.id : null);
  if (!target) {
    state.current = null;
    sel.value = '';
    $('#hTitle').textContent = '还没有选择商品';
    $('#pMeta').textContent = items.length ? `已有 ${items.length} 个商品，点顶栏挑一个，或发图新建` : '发张图或说句话就开始';
    syncProductPicker();
    chatReset();
    loadLedger();
    renderWarehouse();
    return;
  }
  sel.value = items.find((p) => p.id === target) ? target : items[0].id;
  await selectProduct(sel.value);
}

function assetTally(p) {
  const list = (p.assets || []).filter((a) => !a.deletedAt);
  const imgs = list.filter((a) => ['main', 'display', 'marketing', 'mockup', 'detail', 'sub'].includes(a.kind)).length;
  const clips = list.filter((a) => a.kind === 'clip').length;
  return [imgs ? `${imgs} 张成图` : '', clips ? `${clips} 段视频` : ''].filter(Boolean).join(' · ') || '待生成';
}

function refreshMeta() {
  const p = state.current;
  if (!p) return;
  const mkHit = (state.markets || []).find((m) => m.id === (state.market || 'us'));
  const mk = mkHit ? mkHit.label : '';
  $('#pMeta').textContent = [pf(p.platform).name, mk, langName(state.lang || 'en'), assetTally(p)].filter(Boolean).join(' · ');
}

async function selectProduct(id, opts = {}) {
  state.current = await api(`/api/products/${id}`);
  const p = state.current;
  if (p.platform) setPlatform(p.platform, false);
  setMarket(p.market || 'us', false);
  $('#hTitle').textContent = p.title;
  refreshMeta();
  syncProductPicker();
  if (!opts.keepChat) chatReset();
  loadLedger();
  renderWarehouse();
}

/* ---------------- 商品选择：按钮 + 抽屉（带搜索） ---------------- */

function syncProductPicker() {
  const name = $('#pdName');
  if (name) name.textContent = state.current ? state.current.title : '选择商品…';
  const count = state.products?.length || 0;
  $('#pdFoot').textContent = count
    ? `共 ${count} 个商品。切换新产品请点「新建商品」或说「新建商品：名字」。`
    : '还没有商品。选好平台语言，发张图并说一句需求即可开始。';
  renderProductList();
}

function renderProductList() {
  const box = $('#pdList');
  const q = ($('#pdSearch').value || '').trim().toLowerCase();
  const items = (state.products || []).filter((p) => !q || String(p.title).toLowerCase().includes(q));
  if (!items.length) {
    box.innerHTML = q
      ? `<p class="pd-empty">没有匹配「${esc(q)}」的商品</p>`
      : '<p class="pd-empty">还没有商品</p>';
    return;
  }
  box.innerHTML = items
    .map(
      (p) => `<button class="pd-item ${state.current?.id === p.id ? 'active' : ''}" type="button" data-pick="${p.id}">
        <span class="pd-item-t">${esc(p.title)}</span>
        <span class="pd-item-d">${esc(pf(p.platform).name)} · ${esc(assetTally(p))}</span>
      </button>`
    )
    .join('');
}

function pdOpen(open) {
  const panel = $('#pd');
  if (open) {
    const btn = $('#btnProducts').getBoundingClientRect();
    const ox = btn.left + btn.width / 2;
    const oy = btn.top + btn.height / 2;
    panel.style.setProperty('--ox', `${ox}px`);
    panel.style.setProperty('--oy', `${oy}px`);
    panel.classList.remove('closing');
  }
  panel.classList.toggle('hidden', !open);
  $('#pdMask').classList.toggle('hidden', !open);
  $('#btnProducts').setAttribute('aria-expanded', String(open));
  if (open) {
    whOpen(false);
    $('#pdSearch').value = '';
    renderProductList();
    setTimeout(() => $('#pdSearch').focus(), 30);
  }
}

/* ---------------- 平台与语言选择 ---------------- */

function setPlatform(id, remember = true) {
  const p = pf(id);
  state.platform = p.id;
  if (remember && (!state.current || !state.current.market)) setMarket(DEFAULT_MARKET[p.id] || 'us', false);
  $('#pfName').textContent = p.name;
  const chip = $('#pfChip');
  chip.textContent = p.short;
  chip.style.background = p.color;
  chip.style.color = ['#f5c518', '#ff9900', '#f2c14e'].includes(p.color) ? '#1a1a1a' : '#fff';
  $$('#pfMenu .pf-item').forEach((b) => b.classList.toggle('on', b.dataset.pf === p.id));
  if (remember && state.current && state.current.platform !== p.id) {
    api(`/api/products/${state.current.id}`, { method: 'PATCH', body: { platform: p.id } }).catch(() => {});
    state.current.platform = p.id;
    refreshMeta();
  }
}

function closeMenus() {
  ['#lgMenu', '#mkMenu', '#pfMenu'].forEach((sel) => {
    const m = $(sel);
    if (m) m.classList.add('hidden');
  });
  $$('.pf-btn').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

function toggleMenu(menuSel, btnSel) {
  const m = $(menuSel);
  const b = $(btnSel);
  if (!m || !b) return;
  const willOpen = m.classList.contains('hidden');
  closeMenus();
  if (willOpen) {
    m.classList.remove('hidden');
    b.setAttribute('aria-expanded', 'true');
    const box = m.querySelector('.pf-search');
    if (box) {
      box.value = '';
      if (menuSel === '#mkMenu') fillMarkets(state.markets || []);
      else buildLangMenu();
    }
  }
}

const LANGS = [
  ['en', '英语'], ['es', '西班牙语'], ['pt', '葡萄牙语'], ['fr', '法语'], ['de', '德语'], ['it', '意大利语'],
  ['nl', '荷兰语'], ['pl', '波兰语'], ['sv', '瑞典语'], ['tr', '土耳其语'], ['ru', '俄语'], ['ar', '阿拉伯语'],
  ['he', '希伯来语'], ['ja', '日语'], ['ko', '韩语'], ['th', '泰语'], ['vi', '越南语'], ['id', '印尼语'],
  ['ms', '马来语'], ['zh', '中文'],
];
function langName(id) {
  const hit = LANGS.find((l) => l[0] === id);
  return hit ? hit[1] : LANGS[0][1];
}
function setLang(id) {
  const next = LANGS.some((l) => l[0] === id) ? id : 'en';
  state.lang = next;
  const name = $('#lgName');
  if (name) name.textContent = langName(next);
  $$('#lgItems .pf-item').forEach((b) => b.classList.toggle('on', b.dataset.lg === next));
}
function wireMenuSearch() {
  const pairs = [['#lgSearch', buildLangMenu], ['#mkSearch', () => fillMarkets(state.markets || [])]];
  for (const [sel, rerender] of pairs) {
    const el = $(sel);
    if (!el || el.dataset.wired) continue;
    el.dataset.wired = '1';
    el.addEventListener('input', () => rerender());
  }
}

function buildLangMenu() {
  const box = $('#lgItems');
  if (!box) return;
  const q = ($('#lgSearch')?.value || '').trim().toLowerCase();
  const hit = LANGS.filter((l) => !q || l[1].includes(q) || l[0].includes(q));
  box.innerHTML = hit.length
    ? hit.map((l) => '<button class="pf-item" type="button" role="option" data-lg="' + l[0] + '"><span>' + l[1] + '</span><span class="pf-dim">' + l[0].toUpperCase() + '</span></button>').join('')
    : '<p class="pf-empty">没有匹配的语言</p>';
  $$('#lgItems .pf-item').forEach((b) => b.addEventListener('click', () => { setLang(b.dataset.lg); closeMenus(); }));
  const cur = state.lang || 'en';
  $$('#lgItems .pf-item').forEach((b) => b.classList.toggle('on', b.dataset.lg === cur));
}

const DEFAULT_MARKET = { taobao: 'cn', xianyu: 'cn', jd: 'cn', shopee: 'sg', lazada: 'sg', tiktok: 'sg', amazon: 'us', ebay: 'us' };

function setMarket(id, remember = true) {
  const known = Array.isArray(state.markets) && state.markets.some((m) => m.id === id);
  const next = known ? id : state.market || 'us';
  state.market = next;
  const hit = (state.markets || []).find((m) => m.id === next);
  const mkName = $('#mkName');
  if (mkName) mkName.textContent = hit ? hit.label : '目标市场';
  $$('#mkItems .pf-item').forEach((b) => b.classList.toggle('on', b.dataset.mk === next));
  if (remember && state.current && (state.current.market || 'us') !== next) {
    api(`/api/products/${state.current.id}`, { method: 'PATCH', body: { market: next } }).catch(() => {});
    state.current.market = next;
  }
}

const MARKET_GROUPS = [
  ['常见', ['cn', 'hk', 'mo', 'tw', 'sg', 'my', 'th', 'vn', 'id', 'ph', 'jp', 'kr', 'in']],
  ['北美 / 拉美', ['us', 'ca', 'mx', 'br', 'cl', 'arg', 'co']],
  ['欧洲', ['uk', 'de', 'fr', 'it', 'es', 'nl', 'pl', 'se', 'ru']],
  ['中东 / 非洲', ['ae', 'sa', 'il', 'tr', 'eg', 'za', 'ng', 'ke']],
  ['大洋洲', ['au', 'nz']],
];
function marketGroupOf(id) {
  const hit = MARKET_GROUPS.find(([, ids]) => ids.includes(id));
  return hit ? hit[0] : '其他';
}

function fillMarkets(list) {
  if (!Array.isArray(list) || !list.length) return;
  state.markets = list;
  const box = $('#mkItems');
  if (box) {
    const q = ($('#mkSearch')?.value || '').trim().toLowerCase();
    const hit = list.filter((m) => !q || m.label.includes(q) || m.id.includes(q) || (m.lang || '').includes(q));
    const order = MARKET_GROUPS.map((g) => g[0]).concat(['其他']);
    const groups = new Map(order.map((g) => [g, []]));
    for (const m of hit) groups.get(marketGroupOf(m.id)).push(m);
    box.innerHTML = hit.length
      ? [...groups.entries()].filter(([, arr]) => arr.length)
        .map(([g, arr]) => '<div class="pf-group">' + g + '</div>' + arr.map((m) =>
          '<button class="pf-item" type="button" role="option" data-mk="' + m.id + '"><span>' + m.label + '</span><span class="pf-dim">' + (m.lang || '').toUpperCase() + '</span></button>').join('')).join('')
      : '<p class="pf-empty">没有匹配的市场</p>';
    $$('#mkItems .pf-item').forEach((b) => b.addEventListener('click', () => { setMarket(b.dataset.mk); closeMenus(); }));
  }
  const cur = state.market || 'us';
  setMarket(cur, false);
}

function buildPlatformMenu() {
  const item = (p) => `<button class="pf-item" data-pf="${p.id}" type="button">
      <span class="pf-chip" style="background:${p.color};color:${['#f5c518', '#ff9900', '#f2c14e'].includes(p.color) ? '#1a1a1a' : '#fff'}">${p.short}</span>
      <span class="pf-label">${p.name}</span>
      <span class="pf-size">${p.w}×${p.h}</span>
    </button>`;
  $('#pfDomestic').innerHTML = PLATFORMS.filter((p) => p.region === 'domestic').map(item).join('');
  $('#pfOverseas').innerHTML = PLATFORMS.filter((p) => p.region === 'overseas').map(item).join('');
  setPlatform(state.platform, false);
}

/* ---------------- 仓库（持久化基底素材 + 成品图） ---------------- */

function whAssets() {
  const assets = (state.current?.assets || []).filter((a) => !a.deletedAt);
  return {
    base: assets.filter((a) => a.kind === 'refined' || a.kind === 'angle' || a.kind === 'angle_real'),
    uploads: assets.filter((a) => a.kind === 'upload' || a.kind === 'angle_real'),
    images: assets.filter((a) => ['main', 'display', 'marketing', 'mockup', 'detail', 'sub', 'tweak'].includes(a.kind)),
    copies: assets.filter((a) => a.kind === 'copy'),
    content: assets.filter((a) => ['faq', 'anchor', 'keyword_layer'].includes(a.kind)),
    inquiry: assets.filter((a) => ['inquiry', 'reply'].includes(a.kind)),
  };
}

const CONTENT_LABEL = { faq: 'FAQ 与答案卡', anchor: '事实锚点', keyword_layer: '六层关键词', inquiry: '原始询盘', reply: '回信草稿' };

const whSel = { on: false, picked: new Set() };
let dragId = null;

function renderWhBar() {
  const n = whSel.picked.size;
  const bar = $('#whBar');
  if (!bar) return;
  $('#whBarText').textContent = n ? `已选 ${n} 张` : '点图选中，可批量删除';
  $('#whDel').disabled = !n;
}

function whSetSel(on) {
  whSel.on = on;
  whSel.picked.clear();
  const btn = $('#whSel');
  btn.textContent = on ? '完成' : '选择';
  btn.setAttribute('aria-pressed', String(on));
  $('#whBar').classList.toggle('hidden', !on);
  renderWhBar();
  renderWarehouse();
}

function togglePick(id, fig) {
  if (whSel.picked.has(id)) whSel.picked.delete(id);
  else whSel.picked.add(id);
  const picked = whSel.picked.has(id);
  fig.classList.toggle('picked', picked);
  if (picked) {
    fig.classList.remove('tick');
    void fig.offsetWidth;
    fig.classList.add('tick');
  }
  renderWhBar();
}

async function whDeletePicked() {
  const ids = [...whSel.picked];
  if (!ids.length || !state.current) return;
  ids.forEach((id) => document.querySelector(`.wh-item[data-asset="${id}"]`)?.classList.add('removing'));
  await new Promise((r) => setTimeout(r, 420));
  for (const id of ids) {
    await api(`/api/assets/${id}`, { method: 'DELETE' }).catch(() => {});
  }
  whSel.picked.clear();
  state.current = await api(`/api/products/${state.current.id}`);
  refreshMeta();
  renderWhBar();
  renderWarehouse();
  toast(`已删除 ${ids.length} 张`, async () => {
    for (const id of ids) await api(`/api/assets/${id}/restore`, { method: 'POST' }).catch(() => {});
    state.current = await api(`/api/products/${state.current.id}`);
    refreshMeta();
    renderWarehouse();
    toast('已恢复');
  });
}

let toastTimer = null;
function toast(text, onUndo) {
  const el = $('#toast');
  if (!el) return;
  $('#toastText').textContent = text;
  const btn = $('#toastUndo');
  btn.classList.toggle('hidden', !onUndo);
  btn.onclick = async () => {
    el.classList.remove('show');
    if (onUndo) await onUndo();
  };
  el.classList.remove('hidden');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), onUndo ? 6000 : 2400);
  el.addEventListener(
    'transitionend',
    () => {
      if (!el.classList.contains('show')) el.classList.add('hidden');
    },
    { once: true },
  );
}

function renderWarehouse() {
  const { base, images, copies, content, inquiry } = whAssets();
  const texts = copies.length + content.length + inquiry.length;
  const total = base.length + images.length + texts;
  $('#whCount').textContent = total;
  if (state.lastWhCount != null && total > state.lastWhCount) {
    const btn = $('#btnWarehouse');
    btn.classList.remove('bump');
    void btn.offsetWidth;
    btn.classList.add('bump');
  }
  state.lastWhCount = total;
  $('#whImgNum').textContent = base.length + images.length;
  $('#whCopyNum').textContent = texts;
  $$('.wh-tab').forEach((t) => t.classList.toggle('active', t.dataset.wh === state.whTab));

  const body = $('#whBody');
  if (!state.current) {
    body.innerHTML = '<p class="muted">还没有商品。新建一个，基底素材和成品图会攒在这里。</p>';
    return;
  }
  if (state.whTab === 'image') {
    if (!base.length && !images.length) {
      body.innerHTML = '<p class="muted">还没有图。回「生图」发张产品图并说一句需求，精修基底与成图会自动进这里。</p>';
      return;
    }
    const order = state.current.detailOrder || [];
    const imagesSorted = images.slice().sort((a, b) => {
      const ra = a.kind === 'detail' ? 1 : 0;
      const rb = b.kind === 'detail' ? 1 : 0;
      if (ra !== rb) return ra - rb;
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      if (ia < 0 && ib < 0) return 0;
      if (ia < 0) return 1;
      if (ib < 0) return -1;
      return ia - ib;
    });
    let seq = 0;
    const KIND_TEXT = {
      refined: '精修底图',
      angle: '视角基准',
      angle_real: '实拍视角',
      display: '产品展示',
      main: '电商主图',
      marketing: '营销海报',
      mockup: '品牌样机',
      detail: '详情页',
    };
    const card = (a) => {
      const isReal = a.kind === 'angle_real';
      const label =
        a.kind === 'refined'
          ? `精修底图 · ${a.meta?.crop || '1:1'}`
          : a.kind === 'angle' || a.kind === 'angle_real'
            ? `${KIND_TEXT[a.kind]} · ${a.meta?.angle || ''}`
            : `${KIND_TEXT[a.meta?.template || a.kind] || a.kind}${a.meta?.index ? ` #${a.meta.index}` : ''}`;
      const picked = whSel.picked.has(a.id);
      const canDrag = a.kind === 'detail';
      seq += 1;
      return `<figure class="wh-item${picked ? ' picked' : ''}" data-asset="${a.id}" data-drag="${canDrag ? '1' : '0'}" draggable="${canDrag}" style="--i:${seq}">
        <img src="${a.url}" alt="">
        ${whSel.on ? '<span class="pick" aria-hidden="true"></span>' : ''}
        <figcaption>${esc(label)} · ${a.width}×${a.height}
          ${isReal ? '<span class="chip-real">实拍</span>' : a.meta?.usedRefined ? '<span class="chip-ref">引精修</span>' : ''}
        </figcaption>
      </figure>`;
    };
    body.classList.toggle('picking', whSel.on);
    body.innerHTML = [
      base.length ? `<h4 class="wh-group">锁定基底素材库 <span class="muted">同产品周期内持续复用</span></h4><div class="wh-grid">${base.map(card).join('')}</div>` : '',
      images.length
        ? `<h4 class="wh-group">交付成品图 ${order.length ? '<span class="muted">详情屏可拖拽调序</span>' : ''}</h4><div class="wh-grid">${imagesSorted.map(card).join('')}</div>`
        : '',
    ].join('');

    body.querySelectorAll('.wh-item').forEach((fig) => {
      const id = fig.dataset.asset;
      fig.addEventListener('click', (ev) => {
        if (whSel.on) {
          ev.preventDefault();
          togglePick(id, fig);
          return;
        }
        const img = fig.querySelector('img');
        if (img) window.open(img.src, '_blank');
      });
      if (fig.dataset.drag === '1' && !whSel.on) {
        fig.addEventListener('dragstart', (ev) => {
          dragId = id;
          fig.classList.add('dragging');
          ev.dataTransfer?.setData('text/plain', id);
          if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
        });
        fig.addEventListener('dragend', () => {
          fig.classList.remove('dragging');
          fig.classList.remove('drop-target');
        });
        fig.addEventListener('dragover', (ev) => {
          if (!dragId || dragId === id) return;
          ev.preventDefault();
          fig.classList.add('drop-target');
        });
        fig.addEventListener('dragleave', () => fig.classList.remove('drop-target'));
        fig.addEventListener('drop', async (ev) => {
          ev.preventDefault();
          fig.classList.remove('drop-target');
          const from = dragId;
          dragId = null;
          if (!from || from === id) return;
          const list = imagesSorted.filter((x) => x.kind === 'detail').map((x) => x.id);
          const a = list.indexOf(from);
          const b = list.indexOf(id);
          if (a < 0 || b < 0) return;
          list.splice(b, 0, list.splice(a, 1)[0]);
          state.current.detailOrder = list;
          const figEl = fig.closest('.wh-grid');
          figEl?.classList.add('settling');
          await api(`/api/products/${state.current.id}`, { method: 'PATCH', body: { detailOrder: list } });
          renderWarehouse();
        });
      }
    });
  } else {
    if (!texts) {
      body.innerHTML = '<p class="muted">还没有文字产物。点「只要文案」写 listing，或说一句「这批买家会问什么」做内容资产，贴一段询盘也行。</p>';
      return;
    }
    const textCard = (a) => `<article class="wh-copy">
      <div class="wh-copy-head">
        <span class="tag">${esc(CONTENT_LABEL[a.kind] || a.kind)}</span>
        <button class="link" data-copy="${a.id}">复制全文</button>
      </div>
      <pre class="wh-text">${esc(a.meta?.text || '')}</pre>
    </article>`;
    body.innerHTML = [
      content.length ? `<h4 class="wh-group">内容资产 <span class="muted">买家问题 / 锚点 / 词表</span></h4>${content.slice().reverse().map(textCard).join('')}` : '',
      inquiry.length ? `<h4 class="wh-group">询盘与回信</h4>${inquiry.slice().reverse().map(textCard).join('')}` : '',
      copies.length
        ? `<h4 class="wh-group">listing 文案</h4>` +
          copies
            .slice()
            .reverse()
            .map(
              (a) => `<article class="wh-copy">
                <div class="wh-copy-head">
                  <span class="tag">${esc(a.meta?.lang || 'EN')} · ${esc(pf(a.meta?.platform).name)}</span>
                  <button class="link" data-copy="${a.id}">复制全文</button>
                </div>
                <h4>${esc(a.meta?.title || '(无标题)')}</h4>
                <ul>${(a.meta?.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
                <p>${esc(a.meta?.detail || '')}</p>
              </article>`
            )
            .join('')
        : '',
    ].join('');
    body.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.onclick = async () => {
        const all = [...copies, ...content, ...inquiry];
        const a = all.find((x) => x.id === btn.dataset.copy);
        const text =
          a.meta?.text || [a.meta?.title, ...(a.meta?.bullets || []), a.meta?.detail].filter(Boolean).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          btn.textContent = '已复制';
          setTimeout(() => (btn.textContent = '复制全文'), 1200);
        } catch {
          btn.textContent = '复制失败';
        }
      };
    });
  }
}

function whOpen(open) {
  $('#wh').classList.toggle('hidden', !open);
  $('#whMask').classList.toggle('hidden', !open);
  if (open) renderWarehouse();
}


/* ---------------- 对话 ---------------- */

function chatReset() {
  const box = $('#chat');
  box.innerHTML = '<div class="chat-inner"></div>';
  const inner = box.querySelector('.chat-inner');
  const p = state.current;
  const hist = loadHistory();
  for (const m of hist) say(inner, m.who, m.html, { persist: false, replay: true });
  if (!hist.length) {
    const own = (p?.assets || [])
      .map((x) => (typeof x === 'string' ? (state.current.assets || []).find((a) => a.id === x) : x))
      .filter((a) => a && !a.deletedAt);
    const made = own.filter((a) => ['main', 'display', 'marketing', 'mockup', 'detail'].includes(a.kind));
    const opening = made.length
      ? `<p>「${esc(p.title)}」已就位，基底素材库已锁定复用。</p>
     <p>最近生成的 ${Math.min(made.length, 3)} 张成图在下面，全部 ${made.length} 张在右上角「仓库」里。</p>
     <p class="muted-sm">同产品下可直接继续点单：出精修图、产品展示图、电商主图、营销海报或详情页套图（自选 3–8 屏）；指令不明确时我会先追问再出图。</p>`
      : `<p>${p ? `「${esc(p.title)}」已就位。` : '请先在顶栏选定目标平台与语言，再上传 1 张产品实拍图并输入一句话需求。'}</p>
     <p>收到图片与需求后，我会先做<strong>商业分析与纯文本主视觉定调</strong>，并一次性向你确认补充视角与交付方式，锁定素材库后再精准出图。</p>
     <p class="muted-sm">也可以直接点下面任意快捷指令开始：</p>`;
    say(
      inner,
      'ai',
      `${opening}
       <div class="tiles">
         <button class="tile" type="button" data-starter="detail" data-fill="帮我做一套电商详情页套图。核心卖点：">
           <span class="tile-t">1. 详情页套图（自选3–8屏）</span>
           <span class="tile-d">自由选择屏数与视觉风格，支持额外嵌入营业执照与食品/质检证书</span>
         </button>
         <button class="tile" type="button" data-starter="main" data-fill="出一张电商主图，突出核心卖点。核心卖点：">
           <span class="tile-t">2. 电商主图</span>
           <span class="tile-d">锁定原图主体，围绕单一核心卖点打造高点击主图</span>
         </button>
         <button class="tile" type="button" data-starter="display" data-fill="出一张产品展示图，突出材质与高级氛围感。核心卖点：">
           <span class="tile-t">3. 产品展示图</span>
           <span class="tile-d">商业布景与自然光影融合，突出高级质感与克制留白</span>
         </button>
         <button class="tile" type="button" data-starter="marketing" data-fill="出一张营销海报，适配当前平台语言。核心卖点：">
           <span class="tile-t">4. 营销海报 & 样机</span>
           <span class="tile-d">支持竖版/横版/方形海报，可延展手机版与包装/展架/广告牌样机</span>
         </button>
       </div>`,
      { persist: false }
    );
    if (made.length) {
      const bubble = $('#chat .chat-inner').lastElementChild;
      shots(bubble.querySelector('.bubble'), made.slice(-3));
    }
  }
  box.scrollTop = box.scrollHeight;
}

const histKey = () => (state.current ? `dukou:chat:${state.current.id}` : null);
function loadHistory() {
  const k = histKey();
  if (!k) return [];
  try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; }
}
function pushHistory(who, html) {
  const k = histKey();
  if (!k) return;
  const arr = loadHistory();
  arr.push({ who, html });
  try { localStorage.setItem(k, JSON.stringify(arr.slice(-24))); } catch {}
}
function patchHistory(html) {
  const k = histKey();
  if (!k) return;
  const arr = loadHistory();
  if (!arr.length) return;
  arr[arr.length - 1].html = html;
  try { localStorage.setItem(k, JSON.stringify(arr)); } catch {}
}

const NEW_WORDS = /^(?:新建商品|新商品|新建|新加|换个商品|换一个商品|换商品)/;
function newProductTitle(text) {
  const m = String(text || '').match(/^(?:新建商品|新商品|新建|新加|换个商品|换一个商品|换商品)\s*[:：,，]?\s*/);
  return m ? text.slice(m[0].length).trim() : '';
}

async function ensureProduct(text, fileName, forceNew = false) {
  const explicit = newProductTitle(text || '');
  const wantsNew = forceNew || NEW_WORDS.test(String(text || ''));
  if (state.current && !wantsNew) return state.current;

  const rawFallback = String(fileName || '').replace(/\.[^.]+$/, '').trim();
  // 绝不让哈希串 / IMG_ / mmexport 这类默认文件名变成商品名
  const fallback = /^[0-9a-f_-]{10,}$/i.test(rawFallback) ||
    /^(img|dsc|pxl|wx|mmexport|screenshot|image|photo|file|a_|p_)[0-9a-z_-]*$/i.test(rawFallback) ||
    (/^[a-z0-9_-]{16,}$/i.test(rawFallback) && /\d{4,}/.test(rawFallback))
    ? ''
    : rawFallback;
  const guess = String(text || '').slice(0, 18);
  const looksLikeAction = /^(用|把|做|出|生成|来|给我|帮|按|这|那|我要)/.test(guess.trim());
  const title = (explicit || (wantsNew || looksLikeAction ? '' : guess) || fallback || '未命名商品').trim();
  const product = await api('/api/products', {
    method: 'POST',
    body: {
      title: title.slice(0, 40),
      platform: state.platform,
      sellingPoints: [],
      market: state.market || 'us',
      rawText: wantsNew ? '' : String(text || ''),
      targetLangs: [state.lang || 'en'],
    },
  });
  await loadProducts(product.id);
  return state.current;
}

function say(container, who, html, opts = {}) {
  const el = document.createElement('div');
  el.className = `msg ${who}`;
  if (who === 'ai') {
    el.innerHTML = '<div class="avatar">渡</div><div class="bubble"></div>';
    el.querySelector('.bubble').innerHTML = html;
  } else {
    el.innerHTML = '<div class="bubble"></div>';
    el.querySelector('.bubble').innerHTML = html;
  }
  if (who === 'ai' && opts.reveal !== false && !opts.replay && !/static/.test(location.search)) el.classList.add('fresh');
  container.appendChild(el);
  if (opts.persist !== false) pushHistory(who, html);
  const scroller = el.closest('.chat');
  if (scroller) scroller.scrollTop = scroller.scrollHeight;
  return el;
}

function shots(bubble, assets) {
  const wrap = document.createElement('div');
  wrap.className = 'shots';
  assets.forEach((a, i) => {
    const fig = document.createElement('figure');
    fig.className = 'drop';
    fig.style.animationDelay = `${i * 45}ms`;
    fig.innerHTML = `<img src="${a.url}" alt=""><figcaption>${esc(tplLabel(a.meta?.template || a.kind))} · ${a.width}×${a.height}</figcaption>`;
    const img = fig.querySelector('img');
    img.onclick = () => window.open(a.url, '_blank');
    img.onload = () => {
      const scroller = bubble.closest('.chat');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    };
    wrap.appendChild(fig);
  });
  if (assets.length > 3) wrap.classList.add('many');
  bubble.appendChild(wrap);
  patchHistory(bubble.innerHTML);
}

function progressBubble(text, opts = {}) {
  const inner = $('#chat .chat-inner');
  const boot = opts.loader ? '<div class="duk-loader-wrap" aria-hidden="true"><span class="duk-loader"></span></div>' : '';
  const el = say(inner, 'ai', `${boot}<div class="typing"><i></i><i></i><i></i></div><p>${text}</p><div class="progress"><div class="bar"><i></i></div><span>0%</span></div>`, { persist: false });
  const bar = el.querySelector('.bar i');
  const label = el.querySelector('.progress span');
  const bootEl = el.querySelector('.duk-loader-wrap');
  const textEl = el.querySelector('p');
  const originalText = text;
  let slowTimer = null;
  if (opts.loader) {
    const after = Number(opts.slowAfter) || Number(window.__slowAfter) || 90000;
    slowTimer = setTimeout(() => {
      if (!el.isConnected || target >= 35) return;
      textEl.textContent = opts.slowText || '还在排队，没死机。这一步正常要 1–2 分钟，你可以先去别的 tab，出好了会留在这条消息里。';
      el.classList.add('slow');
    }, after);
  }
  let target = 0;
  let cur = 0;
  let raf = null;
  let tag = '';
  const frame = () => {
    cur = target > cur ? Math.min(target, cur + 3) : target;
    if (bar) bar.style.width = cur + '%';
    if (label) label.textContent = Math.round(cur) + '%' + (tag ? ' · ' + tag : '');
    if (cur < target) raf = requestAnimationFrame(frame);
    else raf = null;
  };

  return {
    update(pct, note) {
      target = Math.max(0, Math.min(100, Number(pct) || 0));
      if (note) tag = note;
      if (bootEl && target > 8) {
        bootEl.classList.add('done');
        setTimeout(() => bootEl.remove(), 260);
      }
      if (target >= 35 && el.classList.contains('slow')) {
        el.classList.remove('slow');
        textEl.textContent = originalText;
      }
      if (slowTimer && target >= 35) {
        clearTimeout(slowTimer);
        slowTimer = null;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    },
    done() {
      if (slowTimer) clearTimeout(slowTimer);
      el.remove();
    },
  };
}

/* ---------------- 上传 ---------------- */

async function uploadFile(file, opts = {}) {
  const buf = await file.arrayBuffer();
  const qs = new URLSearchParams();
  if (state.current) qs.set('productId', state.current.id);
  if (opts.kind) qs.set('kind', opts.kind);
  if (opts.angle) qs.set('angle', opts.angle);
  const res = await fetch(`/api/uploads?${qs.toString()}`, {
    method: 'POST',
    headers: {
      'content-type': file.type || 'application/octet-stream',
      'x-filename': encodeURIComponent(file.name),
      ...(opts.kind ? { 'x-asset-kind': opts.kind } : {}),
    },
    body: buf,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(formatHttpError(res, data, '上传失败'));
  return data;
}

/* ---------------- 任务轮询 ---------------- */

function jobPromise(jobId, onTick) {
  return new Promise((resolve, reject) => {
    const timer = setInterval(async () => {
      try {
        const job = await api(`/api/jobs/${jobId}`);
        onTick?.(job);
        if (job.status === 'done') { clearInterval(timer); resolve(job.result); }
        else if (job.status === 'failed') { clearInterval(timer); reject(new Error(job.error?.message || '任务失败')); }
        else if (job.status === 'cancelled') { clearInterval(timer); reject(new Error('任务已取消')); }
      } catch (e) { clearInterval(timer); reject(e); }
    }, 1000);
  });
}

/* ---------------- 5 种交付模式识别 ---------------- */

const DELIVERABLE_OPTIONS = [
  ['refine', '产品精修图'],
  ['display', '产品展示图'],
  ['main', '电商主图'],
  ['marketing', '营销海报'],
  ['detail', '详情页套图（自选屏数）'],
];

const STYLE_OPTIONS = [
  ['auto', '智能品类适配'],
  ['savory_craft', '浓香烟火·暗调食欲'],
  ['crystal_glow', '治愈晶透·氛围柔光'],
  ['cyber_rgb', '幻彩霓虹·暗黑电竞'],
  ['obsidian_gold', '黑金机能·工业高定'],
  ['editorial_frame', '白框杂志·清爽图文'],
  ['fresh_vitality', '冰爽水感·鲜活通透'],
  ['sunlit_desk', '暖阳桌面·居家实景'],
];

const NORMAL_COUNT_OPTIONS = [
  ['1', '1 张'],
  ['2', '2 张'],
  ['3', '3 张'],
  ['4', '4 张'],
];

const DETAIL_COUNT_OPTIONS = [
  ['3', '3 屏（精简转化）'],
  ['4', '4 屏（标准核心）'],
  ['5', '5 屏（含背书）'],
  ['6', '6 屏（完整旗舰）'],
  ['8', '8 屏（深度长图）'],
];

function parseAskedDetailCount(text) {
  const s = String(text || '');
  const m = s.match(/([2-8])\s*[屏页段张]/);
  if (m) return Number(m[1]);
  const mapCn = { 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8 };
  const mc = s.match(/([二两三四五六七八])\s*[屏页段张]/);
  if (mc && mapCn[mc[1]]) return mapCn[mc[1]];
  return null;
}

function parseAskedNormalCount(text) {
  const s = String(text || '');
  const m = s.match(/([1-6])\s*张/);
  if (m) return Number(m[1]);
  const mapCn = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
  const mc = s.match(/([一二两三四五六])\s*张/);
  if (mc && mapCn[mc[1]]) return mapCn[mc[1]];
  return null;
}

function inferStyleFromText(text) {
  const s = String(text || '');
  if (/烟火|暗调食欲|卤味|浓香|热气/.test(s)) return 'savory_craft';
  if (/晶透|治愈|夜灯|光斑|散景|晶石/.test(s)) return 'crystal_glow';
  if (/霓虹|电竞|幻彩|rgb|赛博/i.test(s)) return 'cyber_rgb';
  if (/黑金|机能|工业|暗黑金属/.test(s)) return 'obsidian_gold';
  if (/白框|白底杂志|留白杂志|图文分栏/.test(s)) return 'editorial_frame';
  if (/冰爽|冰块|水珠|水感|鲜果/.test(s)) return 'fresh_vitality';
  if (/暖阳|窗光|桌面实景|居家/.test(s)) return 'sunlit_desk';
  return '';
}

/** 检查用户单轮发出的消息有哪些关键维度不够明确 */
function inspectTurnAmbiguity(text, detectedMode) {
  const s = String(text || '').trim();
  const missing = [];
  const hasExplicitMode = /精修|修图|去背景|去杂物|展示图|产品展示|场景图|氛围图|详情页|详情长图|详情图|[二两三四五六七八2-8][段屏页]|六段|六屏|套图|海报|poster|宣传图|活动图|样机|营销图|主图|首图|listing/i.test(s);
  if (!hasExplicitMode) missing.push('交付图类（主图/展示图/海报/详情页）');

  const styleInText = inferStyleFromText(s);
  const hasExplicitStyle = Boolean(styleInText) || /风格|白底|极简|棚拍|暗调|亮调|复古|中式/.test(s);
  const barStyle = $('#stylePreset')?.value || 'auto';
  if (!hasExplicitStyle && barStyle === 'auto') missing.push('视觉风格');

  const hasExplicitCount = detectedMode === 'detail'
    ? Boolean(parseAskedDetailCount(s))
    : Boolean(parseAskedNormalCount(s));
  if (!hasExplicitCount) missing.push(detectedMode === 'detail' ? '详情页屏数' : '生成张数');

  // 剥离固定快捷词前缀与空置的「核心卖点：」后，检查是否真的写了本轮卖点或标题要求
  const stripped = s
    .replace(/帮我做一套电商详情页套图[。，,\s]*/g, '')
    .replace(/出一张(电商主图|产品展示图|营销海报)[^。]*[。，,\s]*/g, '')
    .replace(/核心卖点\s*[:：]\s*$/g, '')
    .replace(/^(做|出|来|生成|帮我|给我|再来|重新|换个)[一张套几个两三四五六2-8]*[产品商品电商]*(精修图|展示图|主图|营销海报|营销图|海报|详情页|套图|图片|图)[。，,\s]*/g, '')
    .trim();
  if (stripped.length < 3) missing.push('本轮主打卖点或标题文案');

  if (detectedMode === 'detail') {
    missing.push('是否额外添加营业执照/资质证书');
  }
  return { missing, styleInText };
}

function detectDeliverableMode(text) {
  const s = String(text || '');
  if (/精修|修图|白底图|去背景|去杂物/.test(s)) return 'refine';
  if (/展示图|产品展示|场景图|氛围图/.test(s)) return 'display';
  if (/详情页|详情长图|详情图|[二两三四五六七八2-8][段屏页].*详情|六段|六屏|整页详情|套图/.test(s)) return 'detail';
  if (/海报|poster|宣传图|活动图|样机/.test(s)) return 'marketing';
  if (/主图|首图|listing/.test(s)) return 'main';
  const sel = $('#template')?.value;
  if (['refine', 'display', 'main', 'marketing', 'detail'].includes(sel)) return sel;
  return 'main';
}


/* ---------------- 阶段一：8 维商业分析 + 纯文本主视觉 + 前置收口提问（不生图） ---------------- */

const ANGLES = [
  ['front', '正面'],
  ['deg45', '45°侧角'],
  ['side_right', '侧面'],
  ['back', '背面'],
  ['detail_macro', '细节特写'],
];

/** 详情页专属参数题：优先用阶段一模型返回的 specQuestions，否则按品类本地匹配 */
function getDetailSpecQuestions(analysis) {
  const fromModel = Array.isArray(analysis?.specQuestions) ? analysis.specQuestions.filter((q) => q && q.label) : [];
  if (fromModel.length) {
    return fromModel.slice(0, 4).map((q) => ({
      key: q.key || q.label,
      label: String(q.label),
      placeholder: String(q.placeholder || '选填，不填可跳过'),
    }));
  }
  const hay = [analysis?.categoryName, analysis?.category, analysis?.title].filter(Boolean).join(' ').toLowerCase();
  const has = (re) => re.test(hay);
  if (has(/香薰|蜡烛|扩香|香水|aroma|candle|diffuser|perfume/)) {
    return [
      { key: 'ingredients', label: '成分', placeholder: '如：天然植物精油 / 大豆蜡' },
      { key: 'size', label: '产品尺寸/净含量', placeholder: '如：200g / 直径 8cm' },
      { key: 'vessel', label: '容器材质', placeholder: '如：晶石 / 玻璃 / 原木底座' },
      { key: 'scent', label: '香味选择', placeholder: '如：英国梨与小苍兰 / 海盐鼠尾草' },
    ];
  }
  if (has(/耳机|数码|3c|电器|electronics|headphone|earbud|charger|camera/)) {
    return [
      { key: 'chip', label: '核心配置/芯片/蓝牙版本', placeholder: '如：蓝牙 5.4 / 双麦克风 ANC' },
      { key: 'battery', label: '续航与充电参数', placeholder: '如：40 小时续航 / 10 分钟快充听 5 小时' },
      { key: 'size', label: '尺寸与重量', placeholder: '如：236g' },
      { key: 'material', label: '外壳材质与防护等级', placeholder: '如：蛋白皮 + IPX4' },
    ];
  }
  if (has(/美妆|护肤|个护|beauty|skincare|cosmetic/)) {
    return [
      { key: 'ingredients', label: '核心成分与功效', placeholder: '如：5% 烟酰胺 / 提亮' },
      { key: 'size', label: '净含量/规格', placeholder: '如：30ml' },
      { key: 'skin', label: '适用肤质/人群', placeholder: '如：干性 / 敏感肌可用' },
      { key: 'pack', label: '包装材质与产地', placeholder: '如：玻璃瓶 / 日本' },
    ];
  }
  if (has(/食品|茶|饮品|food|tea|coffee|snack/)) {
    return [
      { key: 'ingredients', label: '配料与核心成分', placeholder: '如：100% 高山茶叶' },
      { key: 'size', label: '净含量/规格', placeholder: '如：250g / 20 包' },
      { key: 'flavor', label: '风味/口味选项', placeholder: '如：原味 / 桂花' },
      { key: 'shelf', label: '保质期与储存方式', placeholder: '如：18 个月 / 阴凉干燥' },
    ];
  }
  if (has(/服饰|箱包|家居|apparel|bag|home|furniture|textile/)) {
    return [
      { key: 'fabric', label: '面料/材质成分', placeholder: '如：100% 全棉 / 实木' },
      { key: 'size', label: '尺寸/尺码规格', placeholder: '如：长 120 × 宽 60 × 高 75cm' },
      { key: 'craft', label: '核心工艺细节', placeholder: '如：手工打磨 / 榫卯' },
      { key: 'care', label: '适用场景与洗护说明', placeholder: '如：客厅 / 干布擦拭' },
    ];
  }
  return [
    { key: 'spec', label: '核心参数/规格', placeholder: '如：尺寸、功率、容量' },
    { key: 'size', label: '产品尺寸/重量', placeholder: '如：20 × 12 × 8cm / 380g' },
    { key: 'material', label: '主体材质与工艺', placeholder: '如：实木 + 金属' },
    { key: 'options', label: '款式/颜色/风味选项', placeholder: '如：原木色 / 胡桃色' },
  ];
}

function askDirectorBrief({ title, thumb, analysis, spec, initialMode }) {
  const inner = $('#chat .chat-inner');
  // 收起旧的未完成确认卡，避免重复叠卡片
  document.querySelectorAll('#chat .msg.ai .director-card').forEach((card) => {
    card.closest('.msg')?.remove();
  });

  const pal = spec?.palette || {};
  const needModelDefault = ['apparel', 'beauty', 'home', 'sport', 'jewel'].includes(analysis?.category);
  // 品名预填：绝不显示「未命名商品」或哈希串，退化到阶段一分析的品类名
  const rawTitle = String(title || '').trim();
  const titleUsable =
    rawTitle &&
    !/^(未命名商品|未命名|新商品|商品|untitled|new product|unnamed)$/i.test(rawTitle) &&
    !/^[0-9a-f_-]{10,}$/i.test(rawTitle);
  const defaultProductName = titleUsable ? rawTitle : String(analysis?.categoryName || '');
  const initialStyle = $('#stylePreset')?.value || 'auto';
  const barCntInit = Number($('#imgCount')?.value);
  const st = {
    mode: initialMode || 'main',
    angles: [],
    model: needModelDefault ? 'yes' : 'no',
    quality: '1k',
    extraUploads: 0,
    stylePreset: initialStyle,
    detailCount: String(barCntInit >= 3 && barCntInit <= 8 ? barCntInit : 6),
  };

  const el = say(inner, 'ai', `
    <div class="director-card">
      <p class="ask-q">已完成商业分析与纯文本主视觉定调（暂未生图），确认以下细节后立刻锁定素材库开工：</p>
      <div class="ask-sub">${esc(title || '当前商品')}${thumb ? `<img class="thumb" src="${thumb}" alt="">` : ''}</div>

      <div class="opt" style="background:rgba(0,0,0,0.03);padding:8px 10px;margin-bottom:8px;">
        <div class="opt-label">一、商业分析与主视觉规范（纯文本定调）<span class="opt-hint">${esc(analysis?.categoryName || '')}</span></div>
        <ul style="margin:4px 0 6px 16px;padding:0;font-size:13px;line-height:1.5;">
          <li><b>产品定位：</b>${esc(analysis?.positioning || '')}</li>
          <li><b>目标客群：</b>${esc(analysis?.target_user || '')}</li>
          <li><b>视觉风格：</b>${esc(analysis?.visual_style || '')}</li>
          <li><b>光影与构图：</b>${esc(spec?.lighting || '')}；${esc(spec?.composition || '')}</li>
        </ul>
        ${pal.base ? `<div class="spec">${['base', 'accent', 'support'].map((k) => (pal[k] ? `<span class="sw" style="background:${pal[k]}" title="${k} ${pal[k]}"></span>` : '')).join('')}<span class="spec-t">主视觉色板 · 规范 v${spec?.version || 1}</span></div>` : ''}
      </div>

      <div class="opt">
        <div class="opt-label">0. 品牌与品名<span class="opt-hint">用于海报主标题与品牌栏位，留空则按画面自动提炼</span></div>
        <div class="opt-row" style="flex-wrap:wrap;gap:8px;">
          <input class="in" id="briefBrand" style="flex:0 0 190px" placeholder="品牌名称（选填）如 HUAWEI / 初窦">
          <input class="in" id="briefProductName" style="flex:1 1 240px" value="${esc(defaultProductName)}" placeholder="产品名称（建议填）如 无线降噪蓝牙耳机">
        </div>
        <div class="opt-row" style="margin-top:8px;align-items:center;gap:10px;">
          <label class="chip" style="cursor:pointer;border-style:dashed;">
            + 上传品牌 Logo（选填）
            <input type="file" id="briefLogoFile" accept="image/*" style="display:none;">
          </label>
          <span class="opt-hint" id="briefLogoHint">Logo 只排在角落/品牌栏，不贴在产品上</span>
          <img id="briefLogoPreview" class="thumb" alt="" style="display:none;width:44px;height:44px;object-fit:contain;">
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">1. 确认本次交付物<span class="opt-hint">精修与视角将作为基底素材锁死复用</span></div>
        <div class="opt-row" data-k="mode">
          ${DELIVERABLE_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.mode === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">1.5 选择全平台通用视觉风格<span class="opt-hint">Amazon / Shopee / TikTok / 独立站 / 淘宝等全平台通用</span></div>
        <div class="opt-row" data-k="stylePreset">
          ${STYLE_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.stylePreset === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt" id="briefDetailBlock" style="${st.mode === 'detail' ? '' : 'display:none;'}">
        <div class="opt-label">1.8 详情页屏数 & 营业执照/资质证书（选详情页专属）<span class="opt-hint">可自选屏数，并额外嵌入执照或质检证书</span></div>
        <div class="opt-row" data-k="detailCount" style="margin-bottom:8px;">
          ${DETAIL_COUNT_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.detailCount === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
        <div id="briefSpecRows">
          ${getDetailSpecQuestions(analysis)
            .map(
              (q) => `<div class="opt-row" style="margin-bottom:6px;">
                <input class="in" data-spec-key="${esc(q.key)}" data-spec-label="${esc(q.label)}" style="flex:1 1 100%" placeholder="${esc(q.label)}：${esc(q.placeholder)}">
              </div>`
            )
            .join('')}
        </div>
        <div class="opt-row" style="margin-top:6px;">
          <input class="in" id="briefCertNote" style="flex:1 1 100%" placeholder="营业执照 / 食品经营许可证 / 质检认证说明（选填）如：SC食品生产许可、HACCP认证">
        </div>
        <div class="opt-row" style="margin-top:8px;align-items:center;gap:10px;">
          <label class="chip" style="cursor:pointer;border-style:dashed;">
            + 额外上传营业执照 / 证书图（最多 3 张）
            <input type="file" id="briefCertFiles" accept="image/*" multiple style="display:none;">
          </label>
          <span class="opt-hint" id="briefCertHint">上传后将端正嵌入「资质与品质背书屏」白色卡槽内；不传绝不伪造</span>
        </div>
        <div id="briefCertThumbs" style="display:flex;gap:6px;margin-top:6px;"></div>
      </div>

      <div class="opt">
        <div class="opt-label">2. 补充其他角度实拍图（推荐，直接入库省去生成）<span class="opt-hint" id="extraAngleHint">有背面/侧面/细节图可直接传</span></div>
        <div class="opt-row" data-k="angles">
          ${ANGLES.map(([v, t]) => `<button type="button" class="chip" data-v="${v}">${t}</button>`).join('')}
          <label class="chip" style="cursor:pointer;border-style:dashed;">
            + 上传多视角图
            <input type="file" id="extraAngleFiles" accept="image/*" multiple style="display:none;">
          </label>
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">3. 是否需要真人模特出镜<span class="opt-hint">服饰/美妆/穿戴类推荐开启</span></div>
        <div class="opt-row" data-k="model">
          <button type="button" class="chip${st.model === 'no' ? ' on' : ''}" data-v="no">不用模特（纯产品）</button>
          <button type="button" class="chip${st.model === 'yes' ? ' on' : ''}" data-v="yes">需要匹配客群的模特</button>
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">4. 确认/补充核心卖点（最多 3 条）<span class="opt-hint">留空则沿用分析提炼</span></div>
        <div class="opt-row">
          <input class="in wide" id="briefSelling" value="${esc((analysis?.selling_points || []).join('、'))}" placeholder="例如：主动降噪、40小时续航、航空级铝合金">
        </div>
      </div>

      <div class="ask-foot">
        <button type="button" class="link" data-act="cancel">暂不生成</button>
        <button type="button" class="btn-primary" data-act="go">锁定素材库并开始制作</button>
      </div>
    </div>
  `, { persist: false });

  const bubble = el.querySelector('.bubble');
  const sellingInput = el.querySelector('#briefSelling');
  const extraInput = el.querySelector('#extraAngleFiles');
  const extraHint = el.querySelector('#extraAngleHint');
  const brandInput = el.querySelector('#briefBrand');
  const productNameInput = el.querySelector('#briefProductName');
  const logoInput = el.querySelector('#briefLogoFile');
  const logoHint = el.querySelector('#briefLogoHint');
  const logoPreview = el.querySelector('#briefLogoPreview');
  const brandLogo = { assetId: '', url: '' };

  logoInput?.addEventListener('change', async (ev) => {
    const f = (ev.target.files || [])[0];
    if (!f) return;
    logoHint.textContent = '正在上传 Logo…';
    try {
      const a = await uploadFile(f, { kind: 'brand_logo' });
      brandLogo.assetId = a?.assetId || a?.id || a?.asset?.id || '';
      brandLogo.url = a?.url || a?.asset?.url || '';
      if (brandLogo.url && logoPreview) {
        logoPreview.src = brandLogo.url;
        logoPreview.style.display = 'block';
      }
      logoHint.textContent = brandLogo.assetId ? 'Logo 已就绪，将排在角落/品牌栏' : 'Logo 上传返回异常，可先不传';
    } catch (err) {
      logoHint.textContent = `Logo 上传失败：${err.message}`;
    }
    ev.target.value = '';
  });

  const briefDetailBlock = el.querySelector('#briefDetailBlock');
  const certNoteInput = el.querySelector('#briefCertNote');
  const certFileInput = el.querySelector('#briefCertFiles');
  const certHint = el.querySelector('#briefCertHint');
  const certThumbs = el.querySelector('#briefCertThumbs');
  const certAssetIds = [];

  certFileInput?.addEventListener('change', async (ev) => {
    const files = [...(ev.target.files || [])].slice(0, Math.max(0, 3 - certAssetIds.length));
    ev.target.value = '';
    if (!files.length) return;
    certHint.textContent = '正在上传营业执照 / 认证材料…';
    try {
      for (const f of files) {
        if (certAssetIds.length >= 3) break;
        const a = await uploadFile(f, { kind: 'cert' });
        const id = a?.assetId || a?.id || a?.asset?.id || '';
        const url = a?.url || a?.asset?.url || '';
        if (!id) continue;
        certAssetIds.push(id);
        if (url && certThumbs) {
          const box = document.createElement('span');
          box.style.cssText = 'position:relative;display:inline-block;';
          box.innerHTML = `<img src="${url}" class="thumb" style="width:44px;height:44px;object-fit:cover;"><button type="button" data-cert-rm="${id}" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:999px;border:none;background:#111;color:#fff;font-size:11px;cursor:pointer;">×</button>`;
          certThumbs.appendChild(box);
        }
      }
      certHint.textContent = certAssetIds.length ? `已添加 ${certAssetIds.length} 张营业执照/证书（将嵌入资质背书屏）` : '未上传执照/证书';
    } catch (err) {
      certHint.textContent = `执照/证书上传失败：${err.message}`;
    }
  });

  certThumbs?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-cert-rm]');
    if (!btn) return;
    const id = btn.dataset.certRm;
    const idx = certAssetIds.indexOf(id);
    if (idx >= 0) certAssetIds.splice(idx, 1);
    btn.closest('span')?.remove();
    certHint.textContent = certAssetIds.length ? `已上传 ${certAssetIds.length} 张认证材料（只用于第 5 屏背书）` : '未上传认证材料';
  });

  extraInput?.addEventListener('change', async (ev) => {
    const files = [...(ev.target.files || [])].slice(0, 6);
    if (!files.length) return;
    extraHint.textContent = '正在上传多视角实拍图…';
    try {
      for (const f of files) {
        await uploadFile(f, { kind: 'angle_real' });
        st.extraUploads += 1;
      }
      if (state.current) state.current = await api(`/api/products/${state.current.id}`);
      renderWarehouse();
      extraHint.textContent = `已入库 ${st.extraUploads} 张实拍视角图（100% 还原复用）`;
    } catch (err) {
      extraHint.textContent = `上传失败：${err.message}`;
    }
    ev.target.value = '';
  });

  return new Promise((resolve) => {
    let done = false;
    const finish = async (ok) => {
      if (done) return;
      done = true;
      if (!ok) {
        el.remove();
        resolve(null);
        return;
      }
      const sellingList = sellingInput.value
        .split(/[、,，;；\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);
      const rawBrand = String(brandInput?.value || '').trim().slice(0, 30);
      const brandName = /^(无|没有|暂无|无品牌|白牌|不填|跳过|none|n\/a|na|null|-|—)$/i.test(rawBrand) ? '' : rawBrand;
      const productName = String(productNameInput?.value || '').trim().slice(0, 40);
      const detailSpecs = [...el.querySelectorAll('[data-spec-key]')]
        .map((inp) => ({ label: inp.dataset.specLabel || '', value: String(inp.value || '').trim() }))
        .filter((d) => d.label && d.value)
        .slice(0, 6);
      const certNote = String(certNoteInput?.value || '').trim().slice(0, 120);
      const chosenDetailCount = Math.max(2, Math.min(8, Number(st.detailCount) || 6));
      if ($('#stylePreset')) $('#stylePreset').value = st.stylePreset || 'auto';
      const brief = {
        angles: st.angles,
        usage: st.mode,
        model: st.model,
        stylePreset: st.stylePreset || 'auto',
        selling: sellingList.join('、'),
        sellingPoints: sellingList,
        extraUploads: st.extraUploads,
        brandName,
        productName,
        logoAssetId: brandLogo.assetId || '',
        askedAt: new Date().toISOString(),
        ...(st.mode === 'detail'
          ? {
              detailCount: chosenDetailCount,
              detailSpecs,
              certNote,
              certAssetIds: [...certAssetIds],
              detailSpecsAskedAt: Date.now(),
            }
          : {}),
      };
      // 品名/品牌/风格/详情页配置统一落库
      const needPatch = true;
      if (state.current && needPatch) {
        try {
          const newTitle = [brandName, productName].filter(Boolean).join(' ').slice(0, 40);
          const body = { brief };
          if (newTitle) body.title = newTitle;
          await api(`/api/products/${state.current.id}`, { method: 'PATCH', body });
          state.current = await api(`/api/products/${state.current.id}`);
          if (newTitle) {
            const opt = $('#prodSel')?.querySelector(`option[value="${state.current.id}"]`);
            if (opt) opt.textContent = state.current.title;
            if ($('#hTitle')) $('#hTitle').textContent = state.current.title;
          }
        } catch { /* 落库失败不阻塞出图 */ }
      }
      const modeName = DELIVERABLE_OPTIONS.find((x) => x[0] === st.mode)?.[1] || st.mode;
      bubble.innerHTML = `<p class="ask-done">已确认：交付【${esc(modeName)}】 · 模特【${st.model === 'yes' ? '需要' : '不用'}】${st.extraUploads ? ` · 已补充 ${st.extraUploads} 张实拍视角` : ''}${brandName ? ` · 品牌【${esc(brandName)}】` : ''}${brief.logoAssetId ? ' · 含品牌 Logo' : ''}。正在锁定基底素材并制作…</p>`;
      patchHistory(bubble.innerHTML);
      resolve({
        mode: st.mode,
        brief,
        sellingPoints: sellingList,
        needModel: st.model === 'yes',
        detailCount: chosenDetailCount,
        stylePreset: st.stylePreset || 'auto',
      });
    };

    el.addEventListener('click', (ev) => {
      const chip = ev.target.closest('.chip');
      if (chip && chip.dataset.v) {
        const k = chip.closest('.opt-row').dataset.k;
        if (k === 'angles') {
          chip.classList.toggle('on');
          st.angles = [...el.querySelectorAll('.opt-row[data-k="angles"] .chip.on')].map((c) => c.dataset.v);
        } else {
          el.querySelectorAll(`.opt-row[data-k="${k}"] .chip`).forEach((c) => c.classList.toggle('on', c === chip));
          st[k] = chip.dataset.v;
          if (k === 'mode' && briefDetailBlock) {
            briefDetailBlock.style.display = st.mode === 'detail' ? '' : 'none';
          }
        }
        return;
      }
      const act = ev.target.closest('[data-act]');
      if (act) finish(act.dataset.act === 'go');
    });
  });
}

/** 阶段一纯文本分析任务（不生图） */
async function runStageOneAnalyze(askText) {
  const pid = state.current.id;
  const prog = progressBubble('正在进行产品商业分析与纯文本主视觉定调…');
  try {
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: {
        type: 'analyze',
        productId: pid,
        params: {
          platform: state.platform,
          lang: state.lang || 'en',
          brief: { selling: askText || '' },
        },
      },
    });
    const res = await jobPromise(jobId, (job) => prog.update(job.progress || 0, job.stage || '分析中'));
    prog.done();
    state.current = await api(`/api/products/${pid}`);
    return res;
  } catch (e) {
    prog.done();
    throw e;
  }
}

/** 阶段二第一步：建立并持久化锁定「精修底图 + 一致性视角」双素材库 */
async function runPrepare(brief, opts = {}) {
  if (!state.current) return null;
  const silent = !!opts.silent;
  // ⚡ 省图直出：仅在后台自动备料（silent）时跳过新品基底精修；若用户显式选择「产品精修图」（!silent）则必须正常执行！
  if (silent && window.__dukouCostSaver?.skipPrepare) {
    return { skipped: true, assets: [] };
  }
  const inner = $('#chat .chat-inner');
  const pid = state.current.id;
  try {
    if (brief) {
      await api(`/api/products/${pid}`, {
        method: 'PATCH',
        body: {
          brief,
          ...(brief.sellingPoints?.length ? { sellingPoints: brief.sellingPoints } : {}),
        },
      });
    }
    const prog = silent
      ? progressBubble('正在锁定产品精修底图与一致性视角素材（后台）…')
      : progressBubble('正在生成产品精修图与一致性多视角基准…', { loader: true });
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: {
        type: 'visual',
        productId: pid,
        params: {
          platform: state.platform,
          brief: brief || {},
          realAngles: brief?.angles || [],
          assetId: state.lastUpload,
          assetIds: (state.uploads || []).map((u) => u.id),
        },
      },
    });
    const res = await jobPromise(jobId, (job) => prog.update(job.progress || 0, job.stage || '精修锁形'));
    prog.done();
    await selectProduct(pid, { keepChat: true });

    const all = state.current?.assets || [];
    const mine = (res.assets || []).map((id) => all.find((a) => a.id === id && !a.deletedAt)).filter(Boolean);
    if (silent) {
      say(inner, 'ai', `<p class="muted-sm">已锁定 ${mine.length} 张精修与视角基底素材（存入仓库「锁定基底素材库」，后续全程复用）。</p>`, { persist: false });
      return res;
    }
    // 用户明确要的就是「产品精修图」时，直接展示精修成图
    const refinedOnly = mine.filter((a) => a.kind === 'refined');
    const displayList = refinedOnly.length ? refinedOnly : mine;
    const bubble = say(inner, 'ai', `<p>产品精修图已生成（共 ${displayList.length} 张），并已锁定至当前商品基底素材库供后续复用。</p>`);
    if (displayList.length) shots(bubble.querySelector('.bubble'), displayList);
    return res;
  } catch (e) {
    say(inner, 'ai', `<p class="err">基底素材生成失败：${esc(e.message)}</p>`);
    return null;
  }
}

/* ---------------- 阶段二第二步：按指定模式精准出图 ---------------- */

async function doImage(askText, opts = {}) {
  const text = String(askText || '').trim();
  const tpl = opts.template || detectDeliverableMode(text);

  // 详情页模式严格走 6 屏详情页专用管线，绝不走单图通道
  if (tpl === 'detail') {
    return doDetail(text, opts);
  }
  // 精修图模式严格走精修锁定管线
  if (tpl === 'refine') {
    return runPrepare(opts.brief || state.current?.brief || {}, { silent: false });
  }

  await ensureProduct(text, state.lastUploadName);
  const inner = $('#chat .chat-inner');
  const before = new Set((state.current.assets || []).map((a) => a.id));
  const lang = state.lang || 'en';
  const platformId = state.platform;
  const count = opts.count || Number(($('#imgCount') || {}).value) || 2;
  const width = opts.width || null;
  const height = opts.height || null;
  const quality = opts.quality || '1k';
  const needModel = Boolean(opts.needModel ?? (state.current?.brief?.model === 'yes'));

  const stylePreset = opts.stylePreset || $('#stylePreset')?.value || state.current?.brief?.stylePreset || 'auto';

  const box = progressBubble(`正在生成【${tplLabel(tpl)}】（严格锁定精修底图与主视觉规范）…`);
  try {
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: {
        type: 'image',
        productId: state.current.id,
        params: {
          assetId: state.lastUpload,
          assetIds: (state.uploads || []).map((u) => u.id),
          platform: platformId,
          template: tpl,
          lang,
          count,
          width,
          height,
          quality,
          needModel,
          stylePreset,
          prompt: text || undefined,
        },
      },
    });
    await jobPromise(jobId, (job) => box.update(job.progress || 0, job.stage || job.status));
    box.done();
    state.current = await api(`/api/products/${state.current.id}`);
    const fresh = (state.current.assets || []).filter(
      (a) => !a.deletedAt && !['upload', 'copy', 'refined', 'angle', 'angle_real'].includes(a.kind) && !before.has(a.id)
    );
    const bubble = say(inner, 'ai', `<p>${fresh.length ? `【${tplLabel(tpl)}】已生成 ${fresh.length} 张，已同步存入仓库。` : '任务完成。'}</p>`);
    if (fresh.length) shots(bubble.querySelector('.bubble'), fresh);

    // 营销海报交付后，主动提供「手机版样式」与「品牌线下/包装样机」延伸入口
    if (tpl === 'marketing' && fresh.length) {
      say(
        inner,
        'ai',
        `<p class="muted-sm">需要基于同一套主视觉继续延伸线下或移动端物料吗？点一下直接生成：</p>
         <div class="tiles">
           <button class="tile" type="button" data-quick-mode="marketing_mobile">
             <span class="tile-t">生成手机版海报（9:16）</span>
             <span class="tile-d">保持内容与主视觉一致，适配移动端竖屏安全区</span>
           </button>
           <button class="tile" type="button" data-quick-mode="mockup">
             <span class="tile-t">生成品牌商业样机</span>
             <span class="tile-d">手机界面、产品包装、户外广告牌、线下展架与橱窗展示</span>
           </button>
         </div>`,
        { persist: false }
      );
    }

    refreshMeta();
    renderWarehouse();
    state.lastUpload = null;
    state.lastUploadPreview = null;
    state.uploads = [];
    $('#attachInfo').textContent = '未附图片';
    renderTray();
  } catch (e) {
    box.done();
    say(inner, 'ai', `<p class="err">出图失败：${esc(e.message)}</p>`);
  }
}

async function doClip(askText) {
  const text = String(askText || '').trim();
  await ensureProduct(text, state.lastUploadName);
  const inner = $('#chat .chat-inner');
  const seconds = /10\s*秒|十\s*秒/.test(text) ? 10 : 5;
  const thumb = uploadThumbsHtml();
  say(
    inner,
    'user',
    `${text ? `<p>${esc(text)}</p>` : ''}${thumb}<p class="meta-line">商品短视频 · ${seconds}s · 720p · Seedance</p>`,
  );
  const box = progressBubble('排队等 Seedance 出片…', { loader: true });
  try {
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: {
        type: 'clip',
        productId: state.current.id,
        params: { prompt: text || undefined, duration: seconds, resolution: '720p', platform: state.platform, imageUrl: state.lastUploadUrl || null },
      },
    });
    const result = await jobPromise(jobId, (job) => box.update(job.progress || 0, job.stage || job.status));
    box.done();
    const bubble = say(inner, 'ai', '<p>视频好了。</p>');
    const body = bubble.querySelector('.bubble');
    if (result.clipUrl) {
      body.insertAdjacentHTML('beforeend', `<video class="clip" src="${result.clipUrl}" controls playsinline preload="metadata"></video>`);
    } else if (result.posterUrl) {
      body.insertAdjacentHTML('beforeend', `<img class="thumb-lg" src="${result.posterUrl}" alt="首帧预览">`);
    }
    if (result.note) body.insertAdjacentHTML('beforeend', `<p class="muted-sm">${esc(result.note)}</p>`);
    state.current = await api(`/api/products/${state.current.id}`);
    refreshMeta();
    renderWarehouse();
    state.lastUpload = null;
    state.lastUploadPreview = null;
    state.uploads = [];
    $('#attachInfo').textContent = '未附图片';
    renderTray();
  } catch (e) {
    box.done();
    say(inner, 'ai', `<p class="err">出视频失败：${esc(e.message)}</p>`);
  }
}

async function doCopy() {
  await ensureProduct($('#ask').value.trim(), state.lastUploadName);
  const inner = $('#chat .chat-inner');
  say(inner, 'user', `<p>只要文案 · ${esc(pf(state.platform).name)}</p>`);
  const box = progressBubble('正在写文案…');
  try {
    const { jobId } = await api('/api/jobs', { method: 'POST', body: { type: 'copy', productId: state.current.id, params: { lang: state.lang || 'en', platform: state.platform } } });
    const result = await jobPromise(jobId, (job) => box.update(job.progress || 0, job.stage || job.status));
    box.done();
    say(inner, 'ai', `
      <h3>标题</h3><p>${esc(result.title || '')}</p>
      <h3>卖点</h3><ul>${(result.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      <h3>详情</h3><p>${esc(result.detail || '')}</p>
      <p class="muted-sm">已存进仓库 →</p>`);
    state.current = await api(`/api/products/${state.current.id}`);
    renderWarehouse();
  } catch (e) {
    box.done();
    say(inner, 'ai', `<p class="err">失败：${esc(e.message)}</p>`);
  }
}

const tplLabel = (t) =>
  ({
    refine: '产品精修图',
    refined: '产品精修图',
    display: '产品展示图',
    main: '电商主图',
    marketing: '营销海报',
    mockup: '品牌样机',
    detail: '详情页套图',
  }[t] || t);

const langLabel = (l) => langName(l);


/* ---------------- GEO 内容资产 ---------------- */

async function ensureTarget(askText) {
  if (state.current) return true;
  try {
    const list = await api('/api/products');
    const items = list.items || [];
    if (items.length === 1) {
      await selectProduct(items[0].id);
      return !!state.current;
    }
    if (!items.length) {
      await ensureProduct(askText, state.lastUploadName);
      return !!state.current;
    }
  } catch {
    /* ignore */
  }
  return false;
}

async function doGeo(askText) {
  const inner0 = $('#chat .chat-inner');
  if (!(await ensureTarget(askText))) {
    say(inner0, 'ai', '<p>先选一个商品：顶栏下拉里挑一个，再说这句。</p>');
    return;
  }
  const inner = $('#chat .chat-inner');
  say(inner, 'user', `<p>${esc(askText || '这批买家会问什么')}</p><p class="meta-line">内容资产 · ${esc(pf(state.platform).name)}</p>`);
  const box = progressBubble('正在拆买家问题、找事实锚点…');
  try {
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: {
        type: 'geo',
        productId: state.current.id,
        params: { platform: state.platform, lang: state.lang || 'en', brief: state.current.brief || {} },
      },
    });
    const r = await jobPromise(jobId, (job) => box.update(job.progress || 0, job.stage || job.status));
    box.done();
    const qRows = (r.questions || []).slice(0, 10).map((q) => `<li><b>${esc(q.catName)}</b> · ${esc(q.q)}<span class="muted-sm">（${esc(q.where)}）</span></li>`).join('');
    const aRows = (r.anchors || []).map((a) => `<li>${esc(a.before)} → <b>${esc(a.after)}</b><span class="muted-sm">（${esc(a.why)}）</span></li>`).join('');
    const kRows = (r.keywords || []).map((k) => `<li>${esc(k.layer)} · ${esc(k.term)}<span class="muted-sm"> → ${esc(k.where)}</span></li>`).join('');
    say(inner, 'ai', `
      <h3>买家会问什么</h3><ul>${qRows}</ul>
      <h3>事实锚点（把形容词换成数字）</h3><ul>${aRows}</ul>
      <h3>六层关键词</h3><ul>${kRows}</ul>
      <p class="muted-sm">${esc(r.note || '')} · 三张卡已存进仓库「内容资产」</p>`);
    state.current = await api(`/api/products/${state.current.id}`);
    refreshMeta();
    renderWarehouse();
    state.lastUpload = null;
    state.lastUploadPreview = null;
    state.uploads = [];
    $('#attachInfo').textContent = '未附图片';
    renderTray();
  } catch (e) {
    box.done();
    say(inner, 'ai', `<p class="err">做内容资产失败：${esc(e.message)}</p>`);
  }
}

/* ---------------- 详情页套图（自选 3–8 屏 + 每次选详情页时询问是否额外添加营业执照/证书 + 风格选择） ---------------- */

function askDetailAddonCard({ initialCount = 6, initialStyle = 'auto', existingCertIds = [], existingCertNote = '' } = {}) {
  const inner = $('#chat .chat-inner');
  const certIds = [...existingCertIds];
  const st = {
    count: String(initialCount || 6),
    stylePreset: initialStyle || $('#stylePreset')?.value || 'auto',
  };
  const allAssets = state.current?.assets || [];
  const existingThumbsHtml = certIds
    .map((id) => {
      const a = allAssets.find((x) => x.id === id && !x.deletedAt);
      return a?.url
        ? `<span data-cert-wrap="${esc(id)}" style="position:relative;display:inline-block;"><img src="${a.url}" class="thumb" style="width:44px;height:44px;object-fit:cover;"><button type="button" data-cert-rm="${esc(id)}" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:999px;border:none;background:#111;color:#fff;font-size:11px;cursor:pointer;">×</button></span>`
        : '';
    })
    .join('');

  const el = say(
    inner,
    'ai',
    `<div class="director-card">
      <p class="ask-q">准备生成详情页套图 —— 请确认本次屏数，以及是否额外嵌入营业执照 / 食品或质检证书：</p>

      <div class="opt">
        <div class="opt-label">1. 选择详情页屏数<span class="opt-hint">不再固定 6 屏，按需选择</span></div>
        <div class="opt-row" data-k="count">
          ${DETAIL_COUNT_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.count === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">2. 选择全平台通用视觉风格<span class="opt-hint">Amazon / Shopee / TikTok / 独立站 / 淘宝等全平台通用</span></div>
        <div class="opt-row" data-k="stylePreset">
          ${STYLE_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.stylePreset === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">3. 额外添加营业执照 / 食品许可证 / 质检证书（选填）<span class="opt-hint">上传后将端正排入「资质与品质背书屏」白色卡片内</span></div>
        <div class="opt-row" style="margin-bottom:6px;">
          <input class="in" id="addonCertNote" value="${esc(existingCertNote)}" style="flex:1 1 100%" placeholder="资质文字说明（选填）如：营业执照已核验、SC食品生产许可、质检合格">
        </div>
        <div class="opt-row" style="align-items:center;gap:10px;">
          <label class="chip" style="cursor:pointer;border-style:dashed;">
            + 上传营业执照 / 证书图片（最多 3 张）
            <input type="file" id="addonCertFiles" accept="image/*" multiple style="display:none;">
          </label>
          <span class="opt-hint" id="addonCertHint">${certIds.length ? `当前已附 ${certIds.length} 张执照/证书` : '可跳过；不上传时绝不伪造假红章'}</span>
        </div>
        <div id="addonCertThumbs" style="display:flex;gap:6px;margin-top:6px;">${existingThumbsHtml}</div>
      </div>

      <div class="ask-foot" style="gap:8px;flex-wrap:wrap;">
        <button type="button" class="link" data-act="cancel">取消</button>
        <button type="button" class="chip" data-act="skipCert">不加证书，直接生成</button>
        <button type="button" class="btn-primary" data-act="go">确认并开始生成</button>
      </div>
    </div>`,
    { persist: false }
  );

  const bubble = el.querySelector('.bubble');
  const fileIn = el.querySelector('#addonCertFiles');
  const noteIn = el.querySelector('#addonCertNote');
  const hintEl = el.querySelector('#addonCertHint');
  const thumbsEl = el.querySelector('#addonCertThumbs');

  fileIn?.addEventListener('change', async (ev) => {
    const files = [...(ev.target.files || [])].slice(0, Math.max(0, 3 - certIds.length));
    ev.target.value = '';
    if (!files.length) return;
    hintEl.textContent = '正在上传营业执照 / 证书…';
    try {
      for (const f of files) {
        if (certIds.length >= 3) break;
        const a = await uploadFile(f, { kind: 'cert' });
        const id = a?.assetId || a?.id || a?.asset?.id || '';
        const url = a?.url || a?.asset?.url || '';
        if (!id) continue;
        certIds.push(id);
        if (url && thumbsEl) {
          const box = document.createElement('span');
          box.style.cssText = 'position:relative;display:inline-block;';
          box.innerHTML = `<img src="${url}" class="thumb" style="width:44px;height:44px;object-fit:cover;"><button type="button" data-cert-rm="${id}" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:999px;border:none;background:#111;color:#fff;font-size:11px;cursor:pointer;">×</button>`;
          thumbsEl.appendChild(box);
        }
      }
      hintEl.textContent = certIds.length ? `已就绪 ${certIds.length} 张营业执照/证书（将嵌入资质背书屏）` : '未上传执照/证书';
    } catch (err) {
      hintEl.textContent = `上传失败：${err.message}`;
    }
  });

  thumbsEl?.addEventListener('click', (ev) => {
    const rm = ev.target.closest('[data-cert-rm]');
    if (!rm) return;
    const idx = certIds.indexOf(rm.dataset.certRm);
    if (idx >= 0) certIds.splice(idx, 1);
    rm.closest('span')?.remove();
    hintEl.textContent = certIds.length ? `当前已附 ${certIds.length} 张执照/证书` : '未附执照/证书';
  });

  return new Promise((resolve) => {
    let settled = false;
    const done = async (mode) => {
      if (settled) return;
      settled = true;
      if (mode === 'cancel') {
        el.remove();
        resolve(null);
        return;
      }
      const finalCount = Math.max(2, Math.min(8, Number(st.count) || 6));
      const finalStyle = st.stylePreset || 'auto';
      if ($('#stylePreset')) $('#stylePreset').value = finalStyle;
      const finalCertIds = mode === 'skipCert' ? [] : [...certIds];
      const finalCertNote = mode === 'skipCert' ? '' : String(noteIn?.value || '').trim().slice(0, 120);
      if (state.current) {
        try {
          const nextBrief = {
            ...(state.current.brief || {}),
            detailCount: finalCount,
            stylePreset: finalStyle,
            certAssetIds: finalCertIds,
            certNote: finalCertNote,
          };
          await api(`/api/products/${state.current.id}`, { method: 'PATCH', body: { brief: nextBrief } });
          state.current = await api(`/api/products/${state.current.id}`);
        } catch { /* ignore */ }
      }
      const styleName = STYLE_OPTIONS.find((x) => x[0] === finalStyle)?.[1] || finalStyle;
      bubble.innerHTML = `<p class="ask-done">已确认详情页配置：共 <b>${finalCount} 屏</b> · 风格【${esc(styleName)}】${finalCertIds.length ? ` · 已嵌入 ${finalCertIds.length} 张营业执照/证书` : finalCertNote ? ` · 资质说明【${esc(finalCertNote)}】` : ' · 不嵌证书'}。</p>`;
      resolve({ count: finalCount, stylePreset: finalStyle, certAssetIds: finalCertIds, certNote: finalCertNote });
    };

    el.addEventListener('click', (ev) => {
      const chip = ev.target.closest('.chip[data-v]');
      if (chip) {
        const k = chip.closest('.opt-row')?.dataset?.k;
        if (k) {
          el.querySelectorAll(`.opt-row[data-k="${k}"] .chip`).forEach((c) => c.classList.toggle('on', c === chip));
          st[k] = chip.dataset.v;
        }
        return;
      }
      const act = ev.target.closest('[data-act]')?.dataset?.act;
      if (act) done(act);
    });
  });
}

async function doDetail(askText, opts = {}) {
  const inner0 = $('#chat .chat-inner');
  if (!(await ensureTarget(askText))) {
    say(inner0, 'ai', '<p>请先上传产品图或从顶栏选择一个商品，再生成详情页套图。</p>');
    return;
  }
  const inner = $('#chat .chat-inner');
  if (!whAssets().base.length) {
    await runPrepare(null, { silent: true });
  }

  const parsedCnt = parseAskedDetailCount(askText);
  const barCnt = Number($('#imgCount')?.value);
  let detailCount = opts.count || parsedCnt || (barCnt >= 3 && barCnt <= 8 ? barCnt : state.current?.brief?.detailCount || 6);
  let stylePreset = opts.stylePreset || $('#stylePreset')?.value || state.current?.brief?.stylePreset || 'auto';
  let certAssetIds = Array.isArray(opts.certAssetIds)
    ? [...opts.certAssetIds]
    : Array.isArray(state.current?.brief?.certAssetIds)
    ? [...state.current.brief.certAssetIds]
    : [];
  let certNote = String(opts.certNote ?? state.current?.brief?.certNote ?? '');

  // 用户选择详情页时（非刚在首次导演卡里填过详情区块），主动询问屏数与是否额外添加营业执照/证书
  if (!opts.skipDetailAsk) {
    const addon = await askDetailAddonCard({
      initialCount: detailCount,
      initialStyle: stylePreset,
      existingCertIds: certAssetIds,
      existingCertNote: certNote,
    });
    if (!addon) return;
    detailCount = addon.count;
    stylePreset = addon.stylePreset;
    certAssetIds = addon.certAssetIds;
    certNote = addon.certNote;
  }

  if (!opts.silent) {
    say(inner, 'user', `<p>${esc(askText || `生成详情页套图（${detailCount}屏）`)}</p><p class="meta-line">详情页套图 · ${detailCount} 屏 · ${esc(pf(state.platform).name)}</p>`);
  }
  const needModel = Boolean(opts.needModel ?? (state.current?.brief?.model === 'yes'));
  const box = progressBubble(`正在并发生成 ${detailCount} 屏详情页套图${certAssetIds.length ? '（含营业执照/证书背书屏）' : ''}…`);
  try {
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: {
        type: 'detail',
        productId: state.current.id,
        params: {
          platform: state.platform,
          lang: state.lang || 'en',
          count: detailCount,
          stylePreset,
          certAssetIds,
          certNote,
          needModel,
          assetId: state.lastUpload,
          assetIds: (state.uploads || []).map((u) => u.id),
        },
      },
    });
    const r = await jobPromise(jobId, (job) => box.update(job.progress || 0, job.stage || job.status));
    box.done();
    state.current = await api(`/api/products/${state.current.id}`);
    const bySeg = new Map((r.segments || []).map((s) => [s.index, s]));
    const shotsHtml = (r.assets || [])
      .map((id) => (state.current.assets || []).find((a) => a.id === id && !a.deletedAt))
      .filter(Boolean)
      .map((a) => {
        const seg = bySeg.get(a.meta?.index) || {};
        return `<figure><img src="${a.url}" alt="" data-open="${a.url}"><figcaption>${a.meta?.index || ''}. ${esc(seg.title || a.meta?.segTitle || '')}</figcaption></figure>`;
      })
      .join('');
    const bubble = say(inner, 'ai', `
      <p>${detailCount} 屏详情页套图已生成${r.errors?.length ? `（${r.errors.length} 屏失败）` : ''}，图已全部存入仓库（支持拖拽调整屏序）。</p>
      <div class="shots many">${shotsHtml}</div>
      <p class="muted-sm">${esc(r.note || '')}</p>`);
    bubble.querySelectorAll('img[data-open]').forEach((img) => {
      img.onclick = () => window.open(img.dataset.open, '_blank');
    });
    refreshMeta();
    renderWarehouse();
    state.lastUpload = null;
    state.lastUploadPreview = null;
    state.uploads = [];
    $('#attachInfo').textContent = '未附图片';
    renderTray();
  } catch (e) {
    box.done();
    say(inner, 'ai', `<p class="err">出详情页失败：${esc(e.message)}</p>`);
  }
}

/* ---------------- 询盘解析 ---------------- */

async function doInquiry(rawText) {
  const text = String(rawText || '').trim();
  const inner0 = $('#chat .chat-inner');
  if (!(await ensureTarget(''))) {
    say(inner0, 'ai', '<p>先选一个商品：顶栏下拉里挑一个，再把询盘贴进来。</p>');
    return;
  }
  const inner = $('#chat .chat-inner');
  say(inner, 'user', `<p>${esc(text.slice(0, 220))}${text.length > 220 ? '…' : ''}</p><p class="meta-line">询盘解析</p>`);
  const box = progressBubble('正在抽要素、标风险…');
  try {
    const { jobId } = await api('/api/jobs', {
      method: 'POST',
      body: { type: 'inquiry', productId: state.current.id, params: { text, langs: ['en', 'zh'] } },
    });
    const r = await jobPromise(jobId, (job) => box.update(job.progress || 0, job.stage || job.status));
    box.done();
    const fields = (r.fields || []).map((f) => `<li>${esc(f.label)}：<b>${esc(f.value)}</b></li>`).join('');
    const risks = (r.risks || []).map((x) => `<li><span class="tag">${x.level === 'warn' ? '注意' : '提示'}</span> ${esc(x.text)}</li>`).join('');
    const tiers = (r.tiers || []).map((t) => `<li>${t.qty} 件 · ${esc(t.unit)}</li>`).join('');
    const replies = Object.entries(r.reply || {}).filter(([, v]) => v).map(([lang, v]) => `<details class="reply"><summary>${esc(langLabel(lang) || lang)} 回信</summary><pre class="wh-text">${esc(v)}</pre></details>`).join('');
    say(inner, 'ai', `
      <h3>要素</h3><ul>${fields}</ul>
      ${tiers ? `<h3>阶梯价骨架</h3><ul>${tiers}</ul>` : ''}
      <h3>风险</h3><ul>${risks}</ul>
      <h3>回信</h3>${replies}
      <p class="muted-sm">${esc(r.note || '')}</p>`);
    state.current = await api(`/api/products/${state.current.id}`);
    refreshMeta();
    renderWarehouse();
    state.lastUpload = null;
    state.lastUploadPreview = null;
    state.uploads = [];
    $('#attachInfo').textContent = '未附图片';
    renderTray();
  } catch (e) {
    box.done();
    say(inner, 'ai', `<p class="err">解析失败：${esc(e.message)}</p>`);
  }
}

/* ---------------- 跨境账本 & 算盘 AI 财务管家 ---------------- */

const TYPES = {
  income: '销售收入',
  cost: '采购成本',
  duty: '海关关税',
  shipping: '国际运费',
  fee: '平台佣金',
  ads: '广告投流',
  refund: '退款售后',
};
const label = (t) => TYPES[t] || t;

const lgState = {
  scope: 'current', // 'current' | 'all'
  view: 'overview', // 'overview' | 'review'
  baseCurrency: 'CNY',
  usdRate: 7.24,
  filterType: '',
  search: '',
  lastData: null,
  aiHistory: [],
  aiInitialized: false,
};

const fmtMoney = (v) =>
  Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatRichParagraphs(raw) {
  return String(raw || '')
    .split(/\n+/)
    .filter(Boolean)
    .map((line) => `<p>${esc(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`)
    .join('');
}

function effectiveLedgerProductId() {
  if (lgState.scope === 'all') return null;
  return state.current?.id || null;
}

function syncLedgerScopeUI() {
  const hasCur = Boolean(state.current?.id);
  const curBtn = $('#lgScopeCur');
  const allBtn = $('#lgScopeAll');
  if (curBtn) {
    curBtn.textContent = hasCur ? `当前商品：${state.current.title.slice(0, 12)}` : '当前商品（未选）';
    curBtn.classList.toggle('active', lgState.scope === 'current' && hasCur);
  }
  if (allBtn) {
    allBtn.classList.toggle('active', lgState.scope === 'all' || !hasCur);
  }
  const hint = $('#lgEntryScopeHint');
  if (hint) {
    hint.textContent =
      lgState.scope === 'current' && hasCur
        ? `归属商品：「${state.current.title}」 · 右侧支持一句话自动拆单`
        : '归属范围：全店公共账目（点顶栏选商品可记入单品）';
  }
}

async function loadLedger() {
  if (!$('#summary')) return;
  syncLedgerScopeUI();

  const pid = effectiveLedgerProductId();
  const qs = new URLSearchParams();
  if (pid) qs.set('productId', pid);
  if (lgState.filterType) qs.set('type', lgState.filterType);
  if (lgState.search) qs.set('q', lgState.search);
  qs.set('baseCurrency', lgState.baseCurrency);
  if (lgState.usdRate > 0) qs.set('fx', `USD:${lgState.usdRate}`);
  qs.set('limit', '200');

  let data;
  try {
    data = await api(`/api/ledger?${qs.toString()}`, { silentAuth: true });
  } catch (err) {
    if (err.status === 401) {
      const demoQs = new URLSearchParams({ baseCurrency: lgState.baseCurrency });
      if (lgState.usdRate > 0) demoQs.set('fx', `USD:${lgState.usdRate}`);
      const demo = await fetch(`/api/demo/showcase?${demoQs.toString()}`).then((r) => r.json()).catch(() => null);
      data = demo?.ledger || { items: [], summary: {} };
      data._readOnlyDemo = true;
    } else {
      throw err;
    }
  }
  lgState.lastData = data;
  const s = data.summary || {};
  const conv = s.converted || {
    baseCurrency: lgState.baseCurrency,
    grossIncome: 0,
    refund: 0,
    income: 0,
    landedCost: 0,
    cost: 0,
    profit: 0,
    margin: 0,
    roi: 0,
    breakdown: { cost: 0, shipping: 0, duty: 0, fee: 0, ads: 0, refund: 0 },
    ratios: { cost: 0, shipping: 0, duty: 0, fee: 0, ads: 0, landedCost: 0 },
  };
  const cur = conv.baseCurrency || lgState.baseCurrency;
  const b = conv.breakdown || {};
  const r = conv.ratios || {};
  const channelCost = (b.fee || 0) + (b.ads || 0);
  const channelRatio = ((r.fee || 0) + (r.ads || 0)).toFixed(1).replace(/\.0$/, '');
  const isLoss = conv.profit < 0;

  // 1. 4 张核心财务指标卡（Midday 极简黑白微边框风）
  $('#summary').innerHTML = `
    <div class="stat">
      <div class="stat-label"><span>净营收 · Net Revenue</span><span class="lg-badge">${conv.count || 0} 笔</span></div>
      <div class="stat-value">${fmtMoney(conv.income)}<span class="stat-unit">${esc(cur)}</span></div>
      <div class="lg-kpi-sub">毛收 ${fmtMoney(conv.grossIncome)} · 退款 ${fmtMoney(conv.refund)}</div>
    </div>
    <div class="stat">
      <div class="stat-label"><span>到岸硬成本 · Landed</span><span class="lg-badge ${r.landedCost > 65 ? 'warn' : ''}">占 ${r.landedCost || 0}%</span></div>
      <div class="stat-value">${fmtMoney(conv.landedCost)}<span class="stat-unit">${esc(cur)}</span></div>
      <div class="lg-kpi-sub">采购 ${fmtMoney(b.cost)} · 运费 ${fmtMoney(b.shipping)} · 关税 ${fmtMoney(b.duty)}</div>
    </div>
    <div class="stat">
      <div class="stat-label"><span>渠道与投流 · Channel</span><span class="lg-badge">占 ${channelRatio}%</span></div>
      <div class="stat-value">${fmtMoney(channelCost)}<span class="stat-unit">${esc(cur)}</span></div>
      <div class="lg-kpi-sub">佣金 ${fmtMoney(b.fee)} · 广告 ${fmtMoney(b.ads)}</div>
    </div>
    <div class="stat ${isLoss ? 'is-loss' : ''}">
      <div class="stat-label">
        <span>留存净利 · Net Profit</span>
        <span class="lg-badge ${isLoss ? 'bad' : conv.margin >= 20 ? 'ok' : 'warn'}">${conv.margin || 0}%</span>
      </div>
      <div class="stat-value ${isLoss ? 'cost' : 'profit'}">${conv.profit >= 0 ? '+' : ''}${fmtMoney(conv.profit)}<span class="stat-unit">${esc(cur)}</span></div>
      <div class="lg-kpi-sub">总支出 ${fmtMoney(conv.cost)} · ROI ${conv.roi || 0}%</div>
    </div>`;

  // 2. 成本结构分段条 & 多币种原币胶囊条（修复原先数组遍历显示 0 的 Bug）
  renderLedgerStructure(s, conv);

  // 3. 明细流水表
  renderLedgerList(data.items || [], s);

  // 4. 复盘视图（科目拆解 + 多商品矩阵 + 定价计算器）
  renderReviewPanes(s, conv);

  // 5. 首次进入初始化 AI 欢迎气泡
  if (!lgState.aiInitialized) {
    lgState.aiInitialized = true;
    resetLedgerAiWelcome();
  }
}

function renderLedgerStructure(s, conv) {
  const box = $('#lgStructure');
  if (!box) return;
  const b = conv.breakdown || {};
  const r = conv.ratios || {};
  const cur = conv.baseCurrency || lgState.baseCurrency;
  const denom = Math.max(conv.income || 0, conv.cost || 0, 1);
  const sym = cur === 'USD' ? '$' : '¥';

  const costRows = [
    { key: 'cost', name: '商品采购成本 (COGS)', val: b.cost || 0, pct: r.cost || 0, tone: 'ink' },
    { key: 'shipping', name: '国际物流运费', val: b.shipping || 0, pct: r.shipping || 0, tone: (r.shipping || 0) >= 22 ? 'warn' : 'ink-soft' },
    { key: 'duty', name: '目的国海关关税', val: b.duty || 0, pct: r.duty || 0, tone: (r.duty || 0) >= 15 ? 'warn' : 'amber' },
    { key: 'channel', name: '平台佣金与广告投流', val: (b.fee || 0) + (b.ads || 0), pct: round1((r.fee || 0) + (r.ads || 0)), tone: 'muted' },
  ].sort((a, b2) => b2.val - a.val);

  const byCurArr = Array.isArray(s.byCurrency) ? s.byCurrency : [];
  const curPills = byCurArr.length
    ? `<div class="lg-cur-strip">
        <span class="lg-muted">原币结算账户</span>
        <div class="lg-cur-pills">
          ${byCurArr
            .map(
              (c) =>
                `<span class="lg-cur-pill">
                  <strong>${esc(c.currency)}</strong>
                  <span class="lg-cur-io">收 ${fmtMoney(c.income)} / 支 ${fmtMoney(c.cost)}</span>
                  <span class="${c.profit >= 0 ? 'amt plus' : 'amt minus'}">${c.profit >= 0 ? '+' : ''}${fmtMoney(c.profit)}</span>
                </span>`,
            )
            .join('')}
        </div>
      </div>`
    : '';

  const barWidth = (val) => Math.max(val > 0 ? 3 : 0, Math.min(100, ((Number(val) || 0) / denom) * 100)).toFixed(1);
  const profitWidth = conv.profit > 0 ? barWidth(conv.profit) : 0;

  box.innerHTML = `
    <div class="lg-card-head lg-struct-head">
      <div>
        <span class="lg-card-title">成本与税费拆解</span>
        <span class="lg-sub-inline">按占净营收权重排序</span>
      </div>
      <span class="lg-mono-meta">总营收 ${sym}${fmtMoney(conv.income)} ${esc(cur)}</span>
    </div>
    <div class="lg-meter-list">
      ${costRows
        .map(
          (it) => `
        <div class="lg-meter-row">
          <div class="lg-meter-name">
            <i class="lg-status-dot tone-${it.tone}"></i>
            <span>${esc(it.name)}</span>
          </div>
          <div class="lg-meter-track">
            <div class="lg-meter-fill tone-${it.tone}" style="width:${barWidth(it.val)}%"></div>
          </div>
          <div class="lg-meter-val">
            <span class="lg-m-amt">${sym}${fmtMoney(it.val)}</span>
            <span class="lg-m-pct">(${it.pct}%)</span>
          </div>
        </div>`,
        )
        .join('')}
      <div class="lg-meter-row lg-meter-profit">
        <div class="lg-meter-name">
          <i class="lg-status-dot ${conv.profit >= 0 ? 'tone-ok' : 'tone-bad'}"></i>
          <strong>${conv.profit >= 0 ? '留存净利润' : '当期净亏损'}</strong>
        </div>
        <div class="lg-meter-track">
          <div class="lg-meter-fill ${conv.profit >= 0 ? 'tone-ok' : 'tone-bad'}" style="width:${conv.profit >= 0 ? profitWidth : barWidth(Math.abs(conv.profit))}%"></div>
        </div>
        <div class="lg-meter-val ${conv.profit >= 0 ? 'amt plus' : 'amt minus'}">
          <span class="lg-m-amt">${conv.profit >= 0 ? '+' : '-'}${sym}${fmtMoney(Math.abs(conv.profit))}</span>
          <span class="lg-m-pct">(${conv.margin || 0}%)</span>
        </div>
      </div>
    </div>
    ${curPills}`;
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function convertClientAmount(amt, fromCur, toCur, rates = {}) {
  const f = String(fromCur || 'CNY').toUpperCase();
  const t = String(toCur || 'CNY').toUpperCase();
  if (f === t) return Number(amt) || 0;
  const rf = rates[f] || (f === 'USD' ? lgState.usdRate : 1);
  const rt = rates[t] || (t === 'USD' ? lgState.usdRate : 1);
  return ((Number(amt) || 0) * rf) / rt;
}

function renderLedgerList(items, s) {
  const ul = $('#ledgerList');
  if (!ul) return;
  ul.innerHTML = '';
  if (!items.length) {
    ul.innerHTML =
      '<li class="hint-row">暂无符合条件的账目。可在上方手工记一笔，或在右侧对「算盘 AI」直接说：拿货 2600 元，海运 140 刀，海关税 65 刀。</li>';
    return;
  }

  const prodMap = new Map((state.products || []).map((p) => [p.id, p.title]));
  const baseCur = lgState.baseCurrency;
  const rates = s.rates || {};

  for (const e of items) {
    const li = document.createElement('li');
    const dateStr = e.occurredAt ? String(e.occurredAt).slice(5, 16).replace('T', ' ') : '';
    const isPlus = e.type === 'income';
    const needConv = e.currency && e.currency !== baseCur;
    const convVal = needConv ? convertClientAmount(e.amount, e.currency, baseCur, rates) : null;
    const prodBadge =
      lgState.scope === 'all' && e.productId && prodMap.has(e.productId)
        ? `<span class="lg-prod-tag">${esc(prodMap.get(e.productId).slice(0, 10))}</span>`
        : '';
    const ordBadge = e.orderNo ? `<span class="lg-ord-tag">#${esc(e.orderNo)}</span>` : '';

    li.innerHTML = `
      <span class="lg-date">${esc(dateStr)}</span>
      <span class="lg-type-tag t-${esc(e.type)}">${esc(label(e.type))}</span>
      <span class="lg-note-cell">
        ${prodBadge}${ordBadge}
        <span class="lg-note-main">${esc(e.note || label(e.type))}</span>
      </span>
      <span class="lg-amt-cell">
        <span class="amt ${isPlus ? 'plus' : 'minus'}">${isPlus ? '+' : '-'}${fmtMoney(e.amount)} ${esc(e.currency)}</span>
        ${convVal !== null ? `<span class="lg-amt-conv">≈ ${fmtMoney(convVal)} ${esc(baseCur)}</span>` : ''}
      </span>
      <button class="lg-del-btn" type="button" title="删除此笔（6秒内可撤销）">×</button>`;

    li.querySelector('.lg-del-btn').onclick = async () => {
      await api(`/api/ledger/${e.id}`, { method: 'DELETE' });
      await loadLedger();
      toast(`已删除「${label(e.type)} ${e.amount} ${e.currency}」`, async () => {
        await api(`/api/ledger/${e.id}/restore`, { method: 'POST' });
        await loadLedger();
      });
    };
    ul.appendChild(li);
  }
}

function renderReviewPanes(s, conv) {
  const bCard = $('#lgBreakdownCard');
  const mCard = $('#lgProductMatrix');
  if (!bCard || !mCard) return;

  const cur = conv.baseCurrency || lgState.baseCurrency;
  const b = conv.breakdown || {};
  const r = conv.ratios || {};
  const rows = [
    { key: 'cost', name: '商品采购成本 (COGS)', val: b.cost || 0, pct: r.cost || 0, bench: '参考线 ≤ 35%', warn: (r.cost || 0) > 40 },
    { key: 'shipping', name: '国际头尾程运费', val: b.shipping || 0, pct: r.shipping || 0, bench: '参考线 ≤ 20%', warn: (r.shipping || 0) > 22 },
    { key: 'duty', name: '海关关税与清关费', val: b.duty || 0, pct: r.duty || 0, bench: '参考线 ≤ 15%', warn: (r.duty || 0) > 15 },
    { key: 'fee', name: '电商平台佣金手续费', val: b.fee || 0, pct: r.fee || 0, bench: '通常 8%–15%', warn: (r.fee || 0) > 18 },
    { key: 'ads', name: '站内外广告投流 (Ads)', val: b.ads || 0, pct: r.ads || 0, bench: '参考线 ≤ 20%', warn: (r.ads || 0) > 25 },
    { key: 'refund', name: '退货退款与拒付损耗', val: b.refund || 0, pct: conv.grossIncome > 0 ? Math.round(((b.refund || 0) / conv.grossIncome) * 1000) / 10 : 0, bench: '参考线 ≤ 5%', warn: conv.grossIncome > 0 && (b.refund || 0) / conv.grossIncome > 0.06 },
  ];

  bCard.innerHTML = `
    <div class="lg-card-head">
      <span class="lg-card-title">跨境损益科目诊断表（P&amp;L Breakdown · ${esc(cur)}）</span>
      <span class="lg-muted">自动对比跨境出海行业健康基准线</span>
    </div>
    <div class="lg-matrix-wrap">
      <table class="lg-table">
        <thead>
          <tr><th>费用科目</th><th class="num">折算金额 (${esc(cur)})</th><th>占净营收比例</th><th>行业健康线</th><th>状态</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (x) => `<tr>
                <td><strong>${esc(x.name)}</strong></td>
                <td class="num">${fmtMoney(x.val)}</td>
                <td><span class="lg-bar-mini"><i style="width:${Math.min(100, x.pct)}%;background:${x.warn ? 'var(--bad)' : 'var(--info)'}"></i></span>${x.pct}%</td>
                <td class="lg-muted">${esc(x.bench)}</td>
                <td><span class="lg-badge ${x.val === 0 ? '' : x.warn ? 'warn' : 'ok'}">${x.val === 0 ? '未发生' : x.warn ? '偏高预警' : '健康'}</span></td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;

  const byProd = Array.isArray(s.byProduct) ? s.byProduct : [];
  mCard.innerHTML = `
    <div class="lg-card-head">
      <span class="lg-card-title">全店多商品横向利润复盘（点击行可切换至该商品明细）</span>
      <span class="lg-muted">共 ${byProd.length} 个核算单元 · 统一折算 ${esc(cur)}</span>
    </div>
    <div class="lg-matrix-wrap">
      <table class="lg-table">
        <thead>
          <tr>
            <th>商品 / 单元</th><th>平台</th><th class="num">净营收</th><th class="num">到岸成本</th>
            <th class="num">海关税</th><th class="num">国际运费</th><th class="num">净利润</th><th class="num">净利率</th><th>复盘诊断</th>
          </tr>
        </thead>
        <tbody>
          ${
            byProd.length
              ? byProd
                  .map(
                    (p) => `<tr class="lg-prod-row" data-pid="${esc(p.productId || '')}">
                      <td><strong>${esc(p.title)}</strong> <span class="lg-muted">(${p.count}笔)</span></td>
                      <td>${esc(p.platform === 'all' ? '公共' : pf(p.platform).name)}</td>
                      <td class="num">${fmtMoney(p.income)}</td>
                      <td class="num">${fmtMoney(p.landedCost)}</td>
                      <td class="num">${fmtMoney(p.duty)}</td>
                      <td class="num">${fmtMoney(p.shipping)}</td>
                      <td class="num ${p.profit >= 0 ? 'amt plus' : 'amt minus'}">${p.profit >= 0 ? '+' : ''}${fmtMoney(p.profit)}</td>
                      <td class="num">${p.margin}%</td>
                      <td><span class="lg-badge ${esc(p.tagLevel || '')}">${esc(p.tag)}</span></td>
                    </tr>`,
                  )
                  .join('')
              : '<tr><td colspan="9" class="lg-muted">暂无商品数据</td></tr>'
          }
        </tbody>
      </table>
    </div>`;

  mCard.querySelectorAll('.lg-prod-row').forEach((tr) => {
    tr.onclick = async () => {
      const pid = tr.dataset.pid;
      if (pid) {
        lgState.scope = 'current';
        lgState.view = 'overview';
        syncLedgerViewTabs();
        await selectProduct(pid, { keepChat: true });
      } else {
        lgState.scope = 'all';
        lgState.view = 'overview';
        syncLedgerViewTabs();
        await loadLedger();
      }
    };
  });

  runLandedCalculator();
}

function runLandedCalculator() {
  const out = $('#lgCalcResult');
  if (!out) return;
  const cost = Math.max(0, Number($('#cCost')?.value || 0));
  const ship = Math.max(0, Number($('#cShip')?.value || 0));
  const dutyPct = Math.max(0, Number($('#cDuty')?.value || 0)) / 100;
  const feePct = Math.max(0, Number($('#cFee')?.value || 0)) / 100;
  const adsPct = Math.max(0, Number($('#cAds')?.value || 0)) / 100;
  const marginPct = Math.max(0, Number($('#cMargin')?.value || 0)) / 100;
  const usdRate = lgState.usdRate > 0 ? lgState.usdRate : 7.24;

  const hardBase = cost + ship;
  const varRate = dutyPct + feePct + adsPct;
  const totalRate = varRate + marginPct;

  if (totalRate >= 0.95) {
    out.innerHTML = `<div class="lg-calc-box" style="grid-column:1/-1;color:var(--bad)">税率 + 佣金 + 广告 + 目标净利率之和已达 ${Math.round(totalRate * 100)}%，超过 95% 无法反推合理售价，请下调费率或目标利润率。</div>`;
    return;
  }

  const targetPriceCNY = hardBase / (1 - totalRate);
  const targetPriceUSD = targetPriceCNY / usdRate;
  const breakevenCNY = hardBase / Math.max(0.05, 1 - varRate);
  const breakevenUSD = breakevenCNY / usdRate;
  const estDutyCNY = targetPriceCNY * dutyPct;
  const landedCNY = hardBase + estDutyCNY;
  const unitProfitCNY = targetPriceCNY * marginPct;

  out.innerHTML = `
    <div class="lg-calc-box">
      <div class="k">预估单件关税</div>
      <div class="v">¥${fmtMoney(estDutyCNY)}</div>
      <div class="s">约 $${fmtMoney(estDutyCNY / usdRate)} USD</div>
    </div>
    <div class="lg-calc-box">
      <div class="k">单件到岸成本 (含税运)</div>
      <div class="v">¥${fmtMoney(landedCNY)}</div>
      <div class="s">采购+运费+关税</div>
    </div>
    <div class="lg-calc-box">
      <div class="k">盈亏平衡保本底价</div>
      <div class="v">$${fmtMoney(breakevenUSD)}</div>
      <div class="s">折合 ¥${fmtMoney(breakevenCNY)}（0 利润线）</div>
    </div>
    <div class="lg-calc-box highlight">
      <div class="k">建议定价（保 ${Math.round(marginPct * 100)}% 净利）</div>
      <div class="v">$${fmtMoney(targetPriceUSD)}</div>
      <div class="s">¥${fmtMoney(targetPriceCNY)} · 单件赚 ¥${fmtMoney(unitProfitCNY)}</div>
    </div>`;
}

function syncLedgerViewTabs() {
  $('#lgViewOverview')?.classList.toggle('active', lgState.view === 'overview');
  $('#lgViewReview')?.classList.toggle('active', lgState.view === 'review');
  $('#lgPaneOverview')?.classList.toggle('hidden', lgState.view !== 'overview');
  $('#lgPaneReview')?.classList.toggle('hidden', lgState.view !== 'review');
}

function resetLedgerAiWelcome() {
  const log = $('#lgAiLog');
  if (!log) return;
  lgState.aiHistory = [];
  log.innerHTML = '';
  appendLedgerAiMessage('assistant', {
    reply:
      '你好！我是 **算盘 · AI 财务管家**。\n你可以直接用大白话报账（我会自动识别**采购成本、国际运费、海关关税、平台佣金、广告与回款**并拆成多币种凭证），也可以随时点上方胶囊让我帮你做**利润漏点诊断与关税调价测算**。',
    insights: [],
    draftEntries: [],
  });
}

function appendLedgerAiMessage(role, payload) {
  const log = $('#lgAiLog');
  if (!log) return;
  const wrap = document.createElement('div');
  wrap.className = `lg-ai-msg ${role}`;

  if (role === 'user') {
    wrap.innerHTML = `<div class="lg-ai-bubble">${formatRichParagraphs(payload)}</div>`;
    log.appendChild(wrap);
    log.scrollTop = log.scrollHeight;
    return wrap;
  }

  const bubbleHtml = `<div class="lg-ai-bubble">${formatRichParagraphs(payload.reply || '')}</div>`;
  const insights = Array.isArray(payload.insights) ? payload.insights : [];
  const insightsHtml = insights.length
    ? `<div class="lg-insights">${insights
        .map(
          (x) => `<div class="lg-insight ${esc(x.level || 'ok')}">
            <strong>${esc(x.title)}</strong>
            <span>${esc(x.detail || '')}</span>
          </div>`,
        )
        .join('')}</div>`
    : '';

  wrap.innerHTML = bubbleHtml + insightsHtml;

  const drafts = Array.isArray(payload.draftEntries) ? payload.draftEntries.slice() : [];
  if (drafts.length) {
    const card = document.createElement('div');
    card.className = 'lg-draft-card';
    const renderDraftCard = () => {
      if (!drafts.length) {
        card.innerHTML = '<span class="lg-muted">已清空草稿凭证。</span>';
        return;
      }
      card.innerHTML = `
        <div class="lg-draft-head">
          <span>待确认入账凭证（${drafts.length} 笔）</span>
          <span class="lg-muted">${state.current && lgState.scope === 'current' ? esc(state.current.title.slice(0, 10)) : '全店总账'}</span>
        </div>
        <ul class="lg-draft-list">
          ${drafts
            .map(
              (d, idx) => `<li>
                <span class="lg-type-tag t-${esc(d.type)}">${esc(label(d.type))}</span>
                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.note || label(d.type))}</span>
                <strong class="${d.type === 'income' ? 'amt plus' : 'amt minus'}">${d.type === 'income' ? '+' : '-'}${fmtMoney(d.amount)} ${esc(d.currency)}</strong>
                <button class="lg-del-btn" data-didx="${idx}" type="button" title="剔除此条">×</button>
              </li>`,
            )
            .join('')}
        </ul>
        <div class="lg-draft-foot">
          <button class="btn-primary lg-btn-sm" data-action="commit" type="button">确认入账 (${drafts.length} 笔)</button>
        </div>`;

      card.querySelectorAll('[data-didx]').forEach((btn) => {
        btn.onclick = () => {
          drafts.splice(Number(btn.dataset.didx), 1);
          renderDraftCard();
        };
      });

      const commitBtn = card.querySelector('[data-action="commit"]');
      if (commitBtn) {
        commitBtn.onclick = async () => {
          commitBtn.disabled = true;
          commitBtn.textContent = '入账中…';
          try {
            const pid = effectiveLedgerProductId();
            const res = await api('/api/ledger', {
              method: 'POST',
              body: { productId: pid, entries: drafts },
            });
            card.innerHTML = `<div class="lg-muted" style="color:var(--ok);font-weight:700">✓ 已成功写入 ${(res.items || drafts).length} 笔账目，左侧损益看板已实时更新。</div>`;
            await loadLedger();
          } catch (err) {
            commitBtn.disabled = false;
            commitBtn.textContent = `重试入账 (${drafts.length} 笔)`;
            toast(`入账失败：${err.message}`);
          }
        };
      }
    };
    renderDraftCard();
    wrap.appendChild(card);
  }

  log.appendChild(wrap);
  log.scrollTop = log.scrollHeight;
  return wrap;
}

async function sendLedgerAi(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  const input = $('#lgAiInput');
  const sendBtn = $('#btnLgAiSend');
  if (input) input.value = '';
  appendLedgerAiMessage('user', clean);

  const loadingEl = appendLedgerAiMessage('assistant', { reply: '算盘正在核算账目与汇率…' });
  if (sendBtn) sendBtn.disabled = true;

  try {
    const pid = effectiveLedgerProductId();
    const res = await api('/api/ledger/ai', {
      method: 'POST',
      body: {
        productId: pid,
        message: clean,
        baseCurrency: lgState.baseCurrency,
        fx: lgState.usdRate > 0 ? `USD:${lgState.usdRate}` : undefined,
        history: lgState.aiHistory.slice(-6),
      },
    });
    loadingEl?.remove();
    appendLedgerAiMessage('assistant', res);
    lgState.aiHistory.push({ role: 'user', content: clean }, { role: 'assistant', content: res.reply || '' });

    const badge = $('#lgAiBadge');
    if (badge) {
      badge.className = res.mode === 'live' ? 'chip-state on' : 'chip-state off';
      badge.textContent = res.mode === 'live' ? `DeepSeek · ${res.model || '在线'}` : '智能规则引擎';
    }
  } catch (err) {
    loadingEl?.remove();
    appendLedgerAiMessage('assistant', { reply: `核算请求出错：${err.message}` });
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

function exportLedgerCSV() {
  const items = lgState.lastData?.items || [];
  if (!items.length) {
    toast('当前没有可导出的账目流水');
    return;
  }
  const prodMap = new Map((state.products || []).map((p) => [p.id, p.title]));
  const header = ['时间', '账目ID', '归属商品', '科目类型', '收支方向', '原币金额', '币种', '单号/批次', '备注'];
  const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    header.map(csvEsc).join(','),
    ...items.map((e) =>
      [
        e.occurredAt || '',
        e.id,
        e.productId ? prodMap.get(e.productId) || e.productId : '全店公共',
        label(e.type),
        e.type === 'income' ? '收入' : '支出',
        e.amount,
        e.currency,
        e.orderNo || '',
        e.note || '',
      ]
        .map(csvEsc)
        .join(','),
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `渡口跨境账本_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(`已导出 ${items.length} 条跨境账目 CSV`);
}

function bindLedgerEvents() {
  $('#lgScopeCur')?.addEventListener('click', () => {
    if (!state.current) {
      toast('请先在顶栏选择一个商品，或新建商品后再查看单品账本');
      return;
    }
    lgState.scope = 'current';
    loadLedger();
  });
  $('#lgScopeAll')?.addEventListener('click', () => {
    lgState.scope = 'all';
    loadLedger();
  });
  $('#lgViewOverview')?.addEventListener('click', () => {
    lgState.view = 'overview';
    syncLedgerViewTabs();
  });
  $('#lgViewReview')?.addEventListener('click', () => {
    lgState.view = 'review';
    syncLedgerViewTabs();
    runLandedCalculator();
  });
  $('#lgBaseCur')?.addEventListener('change', (e) => {
    lgState.baseCurrency = e.target.value;
    loadLedger();
  });
  $('#lgUsdRate')?.addEventListener('change', (e) => {
    const val = Number(e.target.value);
    if (val > 0) {
      lgState.usdRate = val;
      loadLedger();
    }
  });
  $('#btnLedgerExport')?.addEventListener('click', exportLedgerCSV);

  $('#lgFilterRow')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-ltype]');
    if (!btn) return;
    lgState.filterType = btn.dataset.ltype || '';
    $$('#lgFilterRow .chip').forEach((c) => c.classList.toggle('on', c === btn));
    loadLedger();
  });

  let searchTimer = null;
  $('#lgSearch')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      lgState.search = e.target.value.trim();
      loadLedger();
    }, 220);
  });

  ['#cCost', '#cShip', '#cDuty', '#cFee', '#cAds', '#cMargin'].forEach((sel) => {
    $(sel)?.addEventListener('input', runLandedCalculator);
  });

  $('#btnCalcAskAi')?.addEventListener('click', () => {
    const msg = `请评估这组单品定价模型：单件采购 ${$('#cCost').value} CNY，国际运费 ${$('#cShip').value} CNY，海关关税率 ${$('#cDuty').value}%，平台佣金 ${$('#cFee').value}%，广告费率 ${$('#cAds').value}%，目标净利率 ${$('#cMargin').value}%。有什么降本或防亏损建议？`;
    sendLedgerAi(msg);
  });

  document.querySelector('.lg-ai-quick')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.lg-qchip');
    if (!btn) return;
    if (btn.dataset.fill) {
      const inp = $('#lgAiInput');
      if (inp) {
        inp.value = btn.dataset.fill;
        inp.focus();
      }
      return;
    }
    if (btn.dataset.q) sendLedgerAi(btn.dataset.q);
  });

  $('#btnLgAiSend')?.addEventListener('click', () => sendLedgerAi($('#lgAiInput')?.value));
  $('#lgAiInput')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      sendLedgerAi($('#lgAiInput')?.value);
    }
  });
  $('#lgAiClear')?.addEventListener('click', resetLedgerAiWelcome);
}
bindLedgerEvents();

/* ---------------- 接口面板 ---------------- */

const ENDPOINTS = [
  ['GET', '/api/health', '健康检查'],
  ['POST', '/api/products', '建商品'],
  ['GET', '/api/products', '商品列表（分页）'],
  ['GET', '/api/products/:id', '商品详情（assets 展开）'],
  ['PATCH', '/api/products/:id', '更新商品'],
  ['POST', '/api/uploads', '上传素材（原图/多视角实拍）'],
  ['POST', '/api/jobs', '建任务 analyze/visual/image/detail/copy/video'],
  ['GET', '/api/jobs/:id', '查任务进度'],
  ['POST', '/api/ledger', '记一笔 / 批量入账（含海关税 duty）'],
  ['GET', '/api/ledger', '跨境损益汇总 + 本位币折算 + 多品复盘'],
  ['DELETE', '/api/ledger/:id', '软删账目（可撤销）'],
  ['POST', '/api/ledger/ai', '算盘 AI 财务管家（DeepSeek 拆单与复盘）'],
];

function renderEndpoints() {
  $('#endpoints').innerHTML = ENDPOINTS.map(([m, p, d]) => `
    <div class="ep">
      <span class="m ${m}">${m}</span>
      <span class="p">${p}</span>
      <span class="d">${d}</span>
      <span class="r">卓</span>
    </div>`).join('');
}

async function pingAll() {
  const out = $('#pingResult');
  out.textContent = '检测中…';
  const results = [];
  for (const path of ['/api/health', '/api/products?limit=5', '/api/ledger']) {
    const t0 = performance.now();
    try {
      const res = await fetch(path);
      results.push(`${path} → ${res.status}（${Math.round(performance.now() - t0)}ms）`);
    } catch {
      results.push(`${path} → 失败`);
    }
  }
  out.textContent = results.join(' ');
}

/* ---------------- 事件与两阶段核心调度 ---------------- */

function switchTab(name) {
  const btn = $$('.tab').find((t) => t.dataset.tab === name);
  if (!btn) return;
  state.tab = name;
  $$('.tab').forEach((t) => t.classList.toggle('active', t === btn));
  $$('.panel').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== name));
  history.replaceState(null, '', `#${name}`);
}

$('#tabs').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.tab');
  if (btn) switchTab(btn.dataset.tab);
});

$('#prodSel').addEventListener('change', (ev) => { if (ev.target.value) selectProduct(ev.target.value); });

// 上传图片时只把文件稳妥入库并展示预览，绝不偷跑乱生图，等用户补充一句话并确认后再进入两阶段流程
$('#file').onchange = async (ev) => {
  const files = [...(ev.target.files || [])].slice(0, 6);
  if (!files.length) return;
  try {
    // 如果当前已有商品且已经有过产物，默认提示或由用户决定；未选商品时自动以文件名建立新商品
    await ensureProduct('', files[0].name);
    const done = [];
    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      const kind = idx === 0 && !whAssets().uploads.length ? 'upload' : 'angle_real';
      const { assetId, url: fileUrl } = await uploadFile(file, { kind });
      done.push({
        id: assetId,
        name: file.name,
        url: fileUrl || `/files/${assetId}.png`,
        preview: URL.createObjectURL(file),
        size: file.size,
      });
    }
    state.uploads = [...(state.uploads || []), ...done].slice(0, 6);
    const first = state.uploads[0];
    state.lastUpload = first?.id || null;
    state.lastUploadName = first?.name || null;
    state.lastUploadUrl = first?.url || null;
    state.lastUploadPreview = first?.preview || null;
    state.lastUploadPreviews = state.uploads.map((u) => u.preview || u.url);
    $('#attachInfo').textContent =
      state.uploads.length > 1
        ? `已附 ${state.uploads.length} 张（首图+多视角实拍）：${state.uploads.map((u) => u.name).join('、')}`
        : `已附参考图：${done[0].name}（${(done[0].size / 1024).toFixed(0)}KB）—— 输入一句话需求后点击发送`;
    state.current = await api(`/api/products/${state.current.id}`);
    renderWarehouse();
    renderTray();
  } catch (e) {
    alert(e.message);
  }
  ev.target.value = '';
};

$('#chat').addEventListener('click', (ev) => {
  const quick = ev.target.closest('[data-quick-mode]');
  if (quick) {
    const qm = quick.dataset.quickMode;
    if (qm === 'marketing_mobile') {
      doImage('手机版竖屏营销海报', { template: 'marketing', count: 1, width: 1080, height: 1920 });
    } else if (qm === 'mockup') {
      doImage('品牌线下与移动端商业样机展示', { template: 'mockup', count: 2 });
    }
    return;
  }
  const chip = ev.target.closest('.starter, .tile');
  if (!chip) return;
  if (chip.dataset.starter) { selectStarter(chip); return; }
  if (chip.dataset.tab) {
    switchTab(chip.dataset.tab);
    return;
  }
  $('#ask').value = chip.dataset.fill || chip.textContent;
  $('#btnSend').click();
});

const CLIP_WORDS = /视频|短片|短视频|运镜|动起来|片头/;
const IMAGE_ONLY = /主图|详情图|白底图|海报|套图|精修|展示图/;
const GEO_WORDS = /会问什么|买家问题|买家会问|关键词|锚点|内容资产|GEO|AI 可见度|ai 可见度/i;
const INQUIRY_WORDS = /询盘|回信|报价|买家来信|客户问|inquiry/i;
const looksLikeInquiry = (t) =>
  t.length > 120 &&
  !/^[\u4e00-\u9fa5]/.test(t) &&
  /(price|quote|quotation|pcs|moq|lead time|fob|cif|deposit|sample)/i.test(t);

/** 缺少商品原图时主动询问并支持卡片内直接补传 */
function askMissingPhotoCard(askText) {
  const inner = $('#chat .chat-inner');
  document.querySelectorAll('#chat .msg.ai .director-card').forEach((card) => card.closest('.msg')?.remove());
  const el = say(
    inner,
    'ai',
    `<div class="director-card">
      <p class="ask-q">收到你的消息啦！不过当前还没有上传<b>商品实拍原图</b>，请先补充至少 1 张产品照片，我再为你做商业定调与确认细节：</p>
      <div class="opt">
        <div class="opt-row" style="align-items:center;gap:10px;">
          <label class="chip on" style="cursor:pointer;">
            + 选择产品实拍图（可多选视角）
            <input type="file" id="inlineMissingPhoto" accept="image/*" multiple style="display:none;">
          </label>
          <span class="opt-hint" id="inlinePhotoHint">支持 JPG / PNG / WebP</span>
        </div>
        <div id="inlinePhotoThumbs" style="display:flex;gap:6px;margin-top:8px;"></div>
      </div>
      <div class="ask-foot">
        <button type="button" class="link" data-act="cancel">先取消</button>
        <button type="button" class="btn-primary" id="inlinePhotoGo" data-act="go" disabled>上传后继续确认细节</button>
      </div>
    </div>`,
    { persist: false }
  );
  const fileIn = el.querySelector('#inlineMissingPhoto');
  const hint = el.querySelector('#inlinePhotoHint');
  const thumbs = el.querySelector('#inlinePhotoThumbs');
  const goBtn = el.querySelector('#inlinePhotoGo');
  const bubble = el.querySelector('.bubble');

  fileIn?.addEventListener('change', async (ev) => {
    const files = [...(ev.target.files || [])].slice(0, 6);
    ev.target.value = '';
    if (!files.length) return;
    hint.textContent = '正在上传原图…';
    try {
      await ensureProduct(askText, files[0].name);
      const done = [];
      for (let idx = 0; idx < files.length; idx++) {
        const f = files[idx];
        const kind = idx === 0 && !whAssets().uploads.length ? 'upload' : 'angle_real';
        const { assetId, url: fileUrl } = await uploadFile(f, { kind });
        done.push({
          id: assetId,
          name: f.name,
          url: fileUrl || `/files/${assetId}.png`,
          preview: URL.createObjectURL(f),
          size: f.size,
        });
      }
      state.uploads = [...(state.uploads || []), ...done].slice(0, 6);
      const first = state.uploads[0];
      state.lastUpload = first?.id || null;
      state.lastUploadName = first?.name || null;
      state.lastUploadUrl = first?.url || null;
      state.lastUploadPreview = first?.preview || null;
      state.current = await api(`/api/products/${state.current.id}`);
      renderWarehouse();
      renderTray();
      thumbs.innerHTML = state.uploads.map((u) => `<img src="${u.preview || u.url}" class="thumb" style="width:48px;height:48px;object-fit:cover;">`).join('');
      hint.textContent = `已上传 ${state.uploads.length} 张产品实拍图`;
      if (goBtn) goBtn.disabled = false;
    } catch (err) {
      hint.textContent = `上传失败：${err.message}`;
    }
  });

  return new Promise((resolve) => {
    let settled = false;
    el.addEventListener('click', (ev) => {
      const act = ev.target.closest('[data-act]')?.dataset?.act;
      if (!act || settled) return;
      if (act === 'go' && !state.lastUpload && !whAssets().uploads.length) return;
      settled = true;
      if (act === 'cancel') {
        el.remove();
        resolve(false);
        return;
      }
      bubble.innerHTML = `<p class="ask-done">已补充产品原图（${state.uploads.length} 张），正在进入细节确认…</p>`;
      resolve(true);
    });
  });
}

/** 每轮消息有不明确项时的轻量主动追问卡（确保每次发消息不盲猜） */
function askTurnClarificationCard({ askText, initialMode, missing = [], styleInText = '' }) {
  const inner = $('#chat .chat-inner');
  document.querySelectorAll('#chat .msg.ai .director-card').forEach((card) => card.closest('.msg')?.remove());

  const brief = state.current?.brief || {};
  const barStyle = $('#stylePreset')?.value || 'auto';
  const initStyle = styleInText || (barStyle !== 'auto' ? barStyle : brief.stylePreset || 'auto');
  const askedDetailCnt = parseAskedDetailCount(askText);
  const askedNormCnt = parseAskedNormalCount(askText);
  const barCnt = Number($('#imgCount')?.value) || 2;

  const st = {
    mode: initialMode || 'main',
    stylePreset: initStyle,
    normalCount: String(askedNormCnt || (barCnt >= 1 && barCnt <= 4 ? barCnt : 2)),
    detailCount: String(askedDetailCnt || (barCnt >= 3 && barCnt <= 8 ? barCnt : brief.detailCount || 6)),
    model: brief.model === 'yes' ? 'yes' : 'no',
  };

  const certIds = Array.isArray(brief.certAssetIds) ? [...brief.certAssetIds] : [];
  const existingCertNote = String(brief.certNote || '');
  const allAssets = state.current?.assets || [];
  const existingThumbsHtml = certIds
    .map((id) => {
      const a = allAssets.find((x) => x.id === id && !x.deletedAt);
      return a
        ? `<span style="position:relative;display:inline-block;"><img src="${a.url}" class="thumb" style="width:44px;height:44px;object-fit:cover;"><button type="button" data-cert-rm="${esc(id)}" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:999px;border:none;background:#111;color:#fff;font-size:11px;cursor:pointer;">×</button></span>`
        : '';
    })
    .join('');

  const defaultSelling = String(brief.selling || (state.current?.sellingPoints || []).join('、') || '');

  const el = say(
    inner,
    'ai',
    `<div class="director-card">
      <p class="ask-q">刚才这条指令里还有几项细节不够明确（<b>${esc(missing.join('、'))}</b>），再向你确认一下，确认后立即出图：</p>

      <div class="opt">
        <div class="opt-label">1. 本次要生成的图类</div>
        <div class="opt-row" data-k="mode">
          ${DELIVERABLE_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.mode === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt">
        <div class="opt-label">2. 选择视觉风格<span class="opt-hint">全平台通用（Amazon / Shopee / TikTok / 独立站 / 淘宝）</span></div>
        <div class="opt-row" data-k="stylePreset">
          ${STYLE_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.stylePreset === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt" id="turnNormCntBlock" style="${st.mode === 'detail' || st.mode === 'refine' ? 'display:none;' : ''}">
        <div class="opt-label">3. 生成张数</div>
        <div class="opt-row" data-k="normalCount">
          ${NORMAL_COUNT_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.normalCount === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
      </div>

      <div class="opt" id="turnDetailBlock" style="${st.mode === 'detail' ? '' : 'display:none;'}">
        <div class="opt-label">3. 详情页屏数 & 营业执照/资质证书<span class="opt-hint">自由选屏数，可额外添加执照或质检证书</span></div>
        <div class="opt-row" data-k="detailCount" style="margin-bottom:8px;">
          ${DETAIL_COUNT_OPTIONS.map(([v, t]) => `<button type="button" class="chip${st.detailCount === v ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}
        </div>
        <div class="opt-row" style="margin-bottom:6px;">
          <input class="in" id="turnCertNote" value="${esc(existingCertNote)}" style="flex:1 1 100%" placeholder="营业执照 / 食品许可证 / 认证文字说明（选填）">
        </div>
        <div class="opt-row" style="align-items:center;gap:10px;">
          <label class="chip" style="cursor:pointer;border-style:dashed;">
            + 额外上传营业执照 / 证书（最多 3 张）
            <input type="file" id="turnCertFiles" accept="image/*" multiple style="display:none;">
          </label>
          <span class="opt-hint" id="turnCertHint">${certIds.length ? `当前已附 ${certIds.length} 张执照/证书` : '不上传则直接跳过，绝不伪造红章'}</span>
        </div>
        <div id="turnCertThumbs" style="display:flex;gap:6px;margin-top:6px;">${existingThumbsHtml}</div>
      </div>

      <div class="opt">
        <div class="opt-label">4. 真人模特 & 本轮主打卖点/标题文案<span class="opt-hint">可修改本轮想突出的重点</span></div>
        <div class="opt-row" data-k="model" style="margin-bottom:8px;">
          <button type="button" class="chip${st.model === 'no' ? ' on' : ''}" data-v="no">不用模特（纯产品）</button>
          <button type="button" class="chip${st.model === 'yes' ? ' on' : ''}" data-v="yes">需要真人模特</button>
        </div>
        <div class="opt-row">
          <input class="in wide" id="turnSellingInput" value="${esc(defaultSelling)}" placeholder="补充本轮核心卖点或海报短标题（选填）">
        </div>
      </div>

      <div class="ask-foot" style="gap:8px;flex-wrap:wrap;">
        <button type="button" class="link" data-act="cancel">暂不生成</button>
        <button type="button" class="btn-primary" data-act="go">确认细节，立即生成</button>
      </div>
    </div>`,
    { persist: false }
  );

  const bubble = el.querySelector('.bubble');
  const normBlock = el.querySelector('#turnNormCntBlock');
  const detailBlock = el.querySelector('#turnDetailBlock');
  const sellingIn = el.querySelector('#turnSellingInput');
  const certNoteIn = el.querySelector('#turnCertNote');
  const certFileIn = el.querySelector('#turnCertFiles');
  const certHintEl = el.querySelector('#turnCertHint');
  const certThumbsEl = el.querySelector('#turnCertThumbs');

  certFileIn?.addEventListener('change', async (ev) => {
    const files = [...(ev.target.files || [])].slice(0, Math.max(0, 3 - certIds.length));
    ev.target.value = '';
    if (!files.length) return;
    certHintEl.textContent = '正在上传营业执照 / 证书…';
    try {
      for (const f of files) {
        if (certIds.length >= 3) break;
        const a = await uploadFile(f, { kind: 'cert' });
        const id = a?.assetId || a?.id || a?.asset?.id || '';
        const url = a?.url || a?.asset?.url || '';
        if (!id) continue;
        certIds.push(id);
        if (url && certThumbsEl) {
          const box = document.createElement('span');
          box.style.cssText = 'position:relative;display:inline-block;';
          box.innerHTML = `<img src="${url}" class="thumb" style="width:44px;height:44px;object-fit:cover;"><button type="button" data-cert-rm="${id}" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:999px;border:none;background:#111;color:#fff;font-size:11px;cursor:pointer;">×</button>`;
          certThumbsEl.appendChild(box);
        }
      }
      certHintEl.textContent = certIds.length ? `已就绪 ${certIds.length} 张营业执照/证书` : '未上传执照/证书';
    } catch (err) {
      certHintEl.textContent = `上传失败：${err.message}`;
    }
  });

  certThumbsEl?.addEventListener('click', (ev) => {
    const rm = ev.target.closest('[data-cert-rm]');
    if (!rm) return;
    const idx = certIds.indexOf(rm.dataset.certRm);
    if (idx >= 0) certIds.splice(idx, 1);
    rm.closest('span')?.remove();
    certHintEl.textContent = certIds.length ? `当前已附 ${certIds.length} 张执照/证书` : '未上传执照/证书';
  });

  return new Promise((resolve) => {
    let settled = false;
    const finish = async (ok) => {
      if (settled) return;
      settled = true;
      if (!ok) {
        el.remove();
        resolve(null);
        return;
      }
      const mode = st.mode || 'main';
      const stylePreset = st.stylePreset || 'auto';
      const count = mode === 'detail'
        ? Math.max(2, Math.min(8, Number(st.detailCount) || 6))
        : Math.max(1, Math.min(6, Number(st.normalCount) || 2));
      const sellingStr = String(sellingIn?.value || '').trim().slice(0, 120);
      const sellingList = sellingStr.split(/[、,，;；\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 3);
      const certNote = String(certNoteIn?.value || '').trim().slice(0, 120);

      if ($('#template') && ['main', 'marketing', 'detail'].includes(mode)) $('#template').value = mode;
      if ($('#stylePreset')) $('#stylePreset').value = stylePreset;
      if ($('#imgCount')) $('#imgCount').value = String(count);

      if (state.current) {
        try {
          const nextBrief = {
            ...(state.current.brief || {}),
            usage: mode,
            model: st.model,
            stylePreset,
            ...(sellingList.length ? { selling: sellingList.join('、'), sellingPoints: sellingList } : {}),
            ...(mode === 'detail'
              ? { detailCount: count, certAssetIds: [...certIds], certNote }
              : {}),
          };
          await api(`/api/products/${state.current.id}`, {
            method: 'PATCH',
            body: {
              brief: nextBrief,
              ...(sellingList.length ? { sellingPoints: sellingList } : {}),
            },
          });
          state.current = await api(`/api/products/${state.current.id}`);
        } catch { /* ignore */ }
      }

      const modeName = DELIVERABLE_OPTIONS.find((x) => x[0] === mode)?.[1] || mode;
      const styleName = STYLE_OPTIONS.find((x) => x[0] === stylePreset)?.[1] || stylePreset;
      bubble.innerHTML = `<p class="ask-done">已确认：交付【${esc(modeName)}】 · ${mode === 'detail' ? `${count} 屏` : mode === 'refine' ? '基底精修' : `${count} 张`} · 风格【${esc(styleName)}】 · 模特【${st.model === 'yes' ? '需要' : '不用'}】${mode === 'detail' && certIds.length ? ` · 含 ${certIds.length} 张执照/证书` : ''}。</p>`;
      patchHistory(bubble.innerHTML);
      resolve({
        mode,
        stylePreset,
        count,
        needModel: st.model === 'yes',
        sellingStr,
        certAssetIds: [...certIds],
        certNote,
      });
    };

    el.addEventListener('click', (ev) => {
      const chip = ev.target.closest('.chip[data-v]');
      if (chip) {
        const k = chip.closest('.opt-row')?.dataset?.k;
        if (k) {
          el.querySelectorAll(`.opt-row[data-k="${k}"] .chip`).forEach((c) => c.classList.toggle('on', c === chip));
          st[k] = chip.dataset.v;
          if (k === 'mode') {
            if (normBlock) normBlock.style.display = st.mode === 'detail' || st.mode === 'refine' ? 'none' : '';
            if (detailBlock) detailBlock.style.display = st.mode === 'detail' ? '' : 'none';
          }
        }
        return;
      }
      const act = ev.target.closest('[data-act]')?.dataset?.act;
      if (act) finish(act === 'go');
    });
  });
}

/**
 * 两阶段视觉导演总入口：
 * - 缺少产品原图时先提示补传原图；
 * - 首次新商品执行阶段一（8维商业分析 + 纯文本主视觉定调 + 完整导演确认卡）；
 * - 已锁定基底的后续每条消息，自动检测是否有不明确项（图类/风格/张数/本轮卖点/详情页执照证书），只要有任一不明确项就主动再问一遍，绝不盲猜出图。
 */
async function runDirectorWorkflow(askText) {
  const text = String(askText || '').trim();
  const inner0 = $('#chat .chat-inner');
  if (!state.current && !text && !state.lastUpload && !(state.uploads || []).length) {
    say(inner0, 'ai', '<p>请先在顶栏选定平台与语言，上传 1 张产品实拍图并输入一句话需求～</p>');
    return;
  }

  const detectedMode = detectDeliverableMode(text);
  const thumb = uploadThumbsHtml();

  // 先确保有商品（新建商品会重置对话区，所以必须在任何气泡/追问卡之前完成）
  await ensureProduct(text, state.lastUploadName);
  say(
    $('#chat .chat-inner'),
    'user',
    `${text ? `<p>${esc(text)}</p>` : ''}${thumb}<p class="meta-line">${esc(pf(state.platform).name)} · ${esc(langName(state.lang || 'en'))} · 意向：${esc(tplLabel(detectedMode))}</p>`
  );

  // 连 1 张产品原图都还没有：主动弹出补传原图追问卡，不盲猜生成
  const hasPhotoNow = Boolean(
    state.lastUpload ||
    (state.uploads || []).length ||
    whAssets().uploads.length ||
    whAssets().base.length
  );
  if (!hasPhotoNow) {
    const uploadedOk = await askMissingPhotoCard(text);
    if (!uploadedOk) return;
  }

  const inner = $('#chat .chat-inner');
  const p = state.current;
  const hasBaseAssets = whAssets().base.length > 0 || (Boolean(window.__dukouCostSaver?.skipPrepare) && whAssets().uploads.length > 0);
  const alreadyConfirmed = Boolean(p?.brief?.askedAt);

  // 同产品已确认且基底素材已锁定：每次发消息都检查是否有不明确项，有则再问一遍
  if (alreadyConfirmed && hasBaseAssets) {
    const { missing, styleInText } = inspectTurnAmbiguity(text, detectedMode);
    if (missing.length > 0) {
      const turnConfirmed = await askTurnClarificationCard({
        askText: text,
        initialMode: detectedMode,
        missing,
        styleInText,
      });
      if (!turnConfirmed) return;
      const mergedPrompt = [text, turnConfirmed.sellingStr ? `重点突出：${turnConfirmed.sellingStr}` : '']
        .filter(Boolean)
        .join('；');
      await doImage(mergedPrompt, {
        template: turnConfirmed.mode,
        count: turnConfirmed.count,
        stylePreset: turnConfirmed.stylePreset,
        needModel: turnConfirmed.needModel,
        skipDetailAsk: turnConfirmed.mode === 'detail',
        silent: true,
      });
      return;
    }
    await doImage(text, {
      template: detectedMode,
      stylePreset: styleInText || undefined,
      count: detectedMode === 'detail' ? parseAskedDetailCount(text) : parseAskedNormalCount(text),
      silent: true,
    });
    return;
  }

  // 阶段一：8 维商业分析 + 纯文本主视觉定调（不生图）→ 前置收口提问卡片
  let analyzeRes;
  try {
    analyzeRes = await runStageOneAnalyze(text);
  } catch (e) {
    say(inner, 'ai', `<p class="err">商业分析阶段出错：${esc(e.message)}</p>`);
    return;
  }

  const confirmed = await askDirectorBrief({
    title: state.current.title,
    thumb: state.lastUploadPreview,
    analysis: analyzeRes.analysis,
    spec: analyzeRes.spec,
    initialMode: detectedMode,
  });

  if (!confirmed) return;

  // 阶段二：锁定「精修底图 + 一致性视角」双素材库 → 按确认的模式精准交付
  const prep = await runPrepare(confirmed.brief, { silent: confirmed.mode !== 'refine' });
  if (!prep) return;

  if (confirmed.mode === 'refine') {
    // 用户要的就是精修图，runPrepare 已直接展示精修成图
    state.lastUpload = null;
    state.lastUploadPreview = null;
    state.uploads = [];
    $('#attachInfo').textContent = '未附图片';
    return;
  }

  await doImage(text, {
    template: confirmed.mode,
    needModel: confirmed.needModel,
    brief: confirmed.brief,
    count: confirmed.mode === 'detail' ? confirmed.detailCount : parseAskedNormalCount(text) || undefined,
    stylePreset: confirmed.stylePreset,
    certAssetIds: confirmed.brief?.certAssetIds,
    certNote: confirmed.brief?.certNote,
    skipDetailAsk: confirmed.mode === 'detail',
    silent: true,
  });
}

$('#btnSend').onclick = async () => {
  const ask = $('#ask').value.trim();
  $('#ask').value = '';

  if (looksLikeInquiry(ask) || (INQUIRY_WORDS.test(ask) && ask.length > 60)) {
    doInquiry(ask);
    return;
  }
  if (GEO_WORDS.test(ask)) {
    doGeo(ask);
    return;
  }
  if (CLIP_WORDS.test(ask) && !IMAGE_ONLY.test(ask)) {
    doClip(ask);
    return;
  }

  await runDirectorWorkflow(ask);
};

$('#ask').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); $('#btnSend').click(); }
});

$('#btnCopy').onclick = doCopy;

$('#vfile').onchange = (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  state.video = file;
  state.videoUrl = null;
  $('#vMeta').textContent = `${file.name} · ${(file.size / 1048576).toFixed(1)}MB`;
  if (file.size > 80 * 1024 * 1024) $('#vMeta').textContent += ' · 超过 80MB，先裁短';
  ev.target.value = '';

  const el = document.createElement('video');
  el.preload = 'metadata';
  el.src = URL.createObjectURL(file);
  el.onloadedmetadata = () => {
    state.videoDuration = Math.round(el.duration || 0);
    URL.revokeObjectURL(el.src);
  };
};

function toVtt(segments) {
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const ts = (s) => {
    const ms = Math.max(0, Math.round(Number(s) * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const sec = Math.floor((ms % 60_000) / 1000);
    return `${pad(h)}:${pad(m)}:${pad(sec)}.${pad(ms % 1000, 3)}`;
  };
  const body = (segments || [])
    .filter((s) => String(s.text || '').trim())
    .map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${String(s.text).trim()}`)
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

function subtitleTrackHtml(subtitles, lang) {
  if (!Array.isArray(subtitles) || !subtitles.length) return '';
  const vtt = toVtt(subtitles);
  const src = `data:text/vtt;charset=utf-8,${encodeURIComponent(vtt)}`;
  return `<track kind="subtitles" srclang="${esc(lang || 'und')}" label="字幕" src="${src}" default>`;
}

$('#btnVideo').onclick = async () => {
  await ensureProduct(state.video ? state.video.name.replace(/\.[^.]+$/, '') : '');
  const out = $('#videoOut');
  out.innerHTML = '<p class="muted">上传视频…</p>';
  try {
    if (state.video && !state.videoUrl) {
      const res = await fetch(`/api/uploads?productId=${encodeURIComponent(state.current.id)}`, {
        method: 'POST',
        headers: { 'content-type': state.video.type || 'video/mp4' },
        body: state.video,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(formatHttpError(res, data, '上传失败'));
      state.videoUrl = data.url;
    }
    out.innerHTML = '<p class="muted">转写、翻译并配音中…（1 分钟视频约 40–90 秒出字幕）</p>';
    const hint = ($('#vHint')?.value || '').trim();
    const params = { targetLang: $('#vLang').value, fileUrl: state.videoUrl || null, duration: state.videoDuration || null, filename: state.video?.name || null };
    if (hint) params.hint = hint;
    const { jobId } = await api('/api/jobs', { method: 'POST', body: { type: 'video', productId: state.current.id, params } });
    const result = await jobPromise(jobId);
    state.lastVideoResult = result;
    const rows = (result.subtitles || []).map((s) => `<tr><td class="ts">${s.start}–${s.end}s</td><td>${esc(s.text)}</td></tr>`).join('');
    const lang = result.lang || $('#vLang').value || 'en';
    // 已烧入硬字幕时不再叠挂外挂 <track> 避免双层重影；未烧硬字幕或原片预览时挂 WebVTT 轨
    // 注意：同源 /files/* 绝不加 crossorigin 属性（crossorigin="anonymous" 会丢 Cookie 401；use-credentials 撞 ACAO:* 会被 Chrome 拦成 0:00 黑屏）
    const needOverlayTrack = !(result.videoUrl && result.hardsub);
    const track = needOverlayTrack
      ? (result.vttUrl
          ? `<track kind="subtitles" srclang="${esc(lang)}" label="字幕 (${esc(lang.toUpperCase())})" src="${esc(result.vttUrl)}" default>`
          : subtitleTrackHtml(result.subtitles, lang))
      : '';
    const playSrc = result.videoUrl || state.videoUrl;
    let player;
    if (playSrc) {
      const previewNote = !result.videoUrl && state.videoUrl
        ? '<p class="muted">成片未生成，预览为原视频 + 字幕轨</p>'
        : '';
      player = `${previewNote}<video class="dub-player" src="${esc(playSrc)}" controls playsinline preload="metadata">${track}</video>`;
    } else {
      player = '<p class="muted">成片未生成</p>';
    }
    const srt = result.srtUrl
      ? `<a class="link" href="${esc(result.srtUrl)}" download="subtitles-${esc(lang)}.srt">下载字幕 .srt</a>`
      : '';
    const vttLink = result.vttUrl
      ? ` <span class="sep">·</span> <a class="link" href="${esc(result.vttUrl)}" download="subtitles-${esc(lang)}.vtt">下载 .vtt</a>`
      : '';
    const vidDl = result.videoUrl
      ? `<a class="link" href="${esc(result.videoUrl)}" download="dukou-${esc(lang)}.mp4">下载成片 .mp4</a>`
      : '';
    const note = result.note ? `<div class="muted">${esc(result.note)}</div>` : '';
    const caption = result.caption || '';
    const attachTip = result.videoUrl
      ? '<p class="muted">跳转到 X 后请自己把成片附上，链接无法直接带上视频。</p>'
      : '';
    const share = `<h3>发帖文案</h3>
      <div class="x-share">
        <textarea id="vCaption" class="ctl v-caption" maxlength="280" rows="3" placeholder="可在此编辑发帖文案">${esc(caption)}</textarea>
        <div class="x-share-row">
          <a id="btnShareX" class="btn-x" href="https://x.com/intent/tweet?text=${encodeURIComponent(caption)}" target="_blank" rel="noopener noreferrer">发布到 X</a>
          ${vidDl}
        </div>
        ${attachTip}
      </div>`;
    out.innerHTML = `<h3>成片（带画面字幕）</h3>${player}<div style="margin:6px 0 8px;">${srt}${vttLink}</div>${note}${share}<h3>字幕时间轴</h3><table>${rows || '<tr><td class="muted">没有字幕</td></tr>'}</table>`;
    const vidEl = out.querySelector('video.dub-player');
    if (vidEl && needOverlayTrack) {
      const enableTrack = () => {
        try {
          if (vidEl.textTracks && vidEl.textTracks.length) {
            vidEl.textTracks[0].mode = 'showing';
          }
        } catch {}
      };
      enableTrack();
      vidEl.addEventListener('loadedmetadata', enableTrack);
    }
    const ta = $('#vCaption');
    const btn = $('#btnShareX');
    if (ta && btn) {
      const syncX = () => { btn.href = `https://x.com/intent/tweet?text=${encodeURIComponent(ta.value)}`; };
      ta.addEventListener('input', syncX);
    }
  } catch (e) {
    out.innerHTML = `<p class="err">失败：${esc(e.message)}</p>`;
  }
};

$('#btnLedger').onclick = async () => {
  const amount = Number($('#lAmount').value);
  if (!amount || amount <= 0) {
    toast('请输入大于 0 的有效金额');
    return;
  }
  if (lgState.scope === 'current' && !state.current) {
    await ensureProduct('');
  }
  const pid = effectiveLedgerProductId();
  const currency = $('#lCurrency')?.value || 'CNY';
  const orderNo = $('#lOrderNo')?.value.trim() || '';
  await api('/api/ledger', {
    method: 'POST',
    body: {
      productId: pid,
      type: $('#lType').value,
      amount,
      currency,
      orderNo,
      note: $('#lNote').value.trim(),
    },
  });
  $('#lAmount').value = '';
  $('#lNote').value = '';
  if ($('#lOrderNo')) $('#lOrderNo').value = '';
  await loadLedger();
  toast(`已记入：${label($('#lType').value)} ${amount} ${currency}`);
};

$('#btnPing').onclick = pingAll;

/* 平台下拉 */
$('#btnPlatform').onclick = (ev) => {
  ev.stopPropagation();
  $('#pfMenu').classList.toggle('hidden');
};
$('#pfMenu').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.pf-item');
  if (!btn) return;
  setPlatform(btn.dataset.pf);
  $('#pfMenu').classList.add('hidden');
});
document.addEventListener('click', (ev) => {
  if (!ev.target.closest('.pf-wrap')) $('#pfMenu').classList.add('hidden');
});
buildLangMenu();
wireMenuSearch();
setLang(state.lang || 'en');
$('#btnLang')?.addEventListener('click', (ev) => { ev.stopPropagation(); toggleMenu('#lgMenu', '#btnLang'); });
$('#btnMarket')?.addEventListener('click', (ev) => { ev.stopPropagation(); toggleMenu('#mkMenu', '#btnMarket'); });
document.addEventListener('click', () => closeMenus());
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeMenus(); });

/* 商品抽屉 */
$('#btnProducts').onclick = () => pdOpen($('#pd').classList.contains('hidden'));
$('#pdClose').onclick = () => pdOpen(false);
$('#pdMask').onclick = () => pdOpen(false);
$('#pdSearch').addEventListener('input', renderProductList);
$('#pdList').addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-pick]');
  if (!btn) return;
  pdOpen(false);
  $('#prodSel').value = btn.dataset.pick;
  await selectProduct(btn.dataset.pick);
});

/* 仓库 */
$('#btnWarehouse').onclick = () => whOpen($('#wh').classList.contains('hidden'));
$('#whClose').onclick = () => whOpen(false);
$('#whMask').onclick = () => whOpen(false);
$('#whSel').onclick = () => whSetSel(!whSel.on);
$('#whDel').onclick = () => whDeletePicked();
$('#whSelAll').onclick = () => {
  const { base, images } = whAssets();
  [...base, ...images].forEach((a) => whSel.picked.add(a.id));
  renderWhBar();
  renderWarehouse();
};
$('#whSelNone').onclick = () => {
  whSel.picked.clear();
  renderWhBar();
  renderWarehouse();
};
$('.wh-tabs').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.wh-tab');
  if (!btn) return;
  state.whTab = btn.dataset.wh;
  whSel.picked.clear();
  renderWhBar();
  renderWarehouse();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    whOpen(false);
    pdOpen(false);
    $('#pfMenu').classList.add('hidden');
  }
});

function rippleAt(host, ev) {
  if (!host) return;
  const box = host.getBoundingClientRect();
  const size = Math.max(box.width, box.height) * 1.15;
  const span = document.createElement('span');
  span.className = 'ripple';
  span.style.width = `${size}px`;
  span.style.height = `${size}px`;
  const cx = Number.isFinite(ev.clientX) && ev.clientX > 0 ? ev.clientX : box.left + box.width / 2;
  const cy = Number.isFinite(ev.clientY) && ev.clientY > 0 ? ev.clientY : box.top + box.height / 2;
  span.style.left = `${cx - box.left - size / 2}px`;
  span.style.top = `${cy - box.top - size / 2}px`;
  host.appendChild(span);
  setTimeout(() => span.remove(), 560);
}
document.addEventListener('pointerdown', (ev) => {
  const host = ev.target.closest('.tab, .chip, .pf-item, .tile, .btn.primary, .btn-danger, .pd-item, .market-sel');
  if (host) rippleAt(host, ev);
});

function esc(s) {
  return String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
}

/* ---------------- 模型接入状态 ---------------- */

const CAP_LABEL = { text: '文案', image: '出图', asr: '语音识别', video: '商品短视频' };

async function loadMeta() {
  const box = $('#providers');
  if (!box) return;
  try {
    const { providers, markets } = await api('/api/meta');
    fillMarkets(markets);
    const textCap = (providers.caps || []).find((c) => c.name === 'text');
    const aiBadge = $('#lgAiBadge');
    if (aiBadge) {
      const isLive = !providers.mock && textCap?.configured;
      aiBadge.className = isLive ? 'chip-state on' : 'chip-state off';
      aiBadge.textContent = isLive ? `DeepSeek · ${textCap.model || '已接'}` : '智能规则引擎';
      aiBadge.title = isLive
        ? `当前直连 ${textCap.baseUrl} (${textCap.model})`
        : '在 .env 中设置 AI_MOCK=0 并填入 TEXT_API_KEY 即可直连 DeepSeek';
    }
    box.innerHTML = providers.caps
      .map((c) => {
        const state = providers.mock
          ? '<span class="chip-state off">mock</span>'
          : c.configured
            ? '<span class="chip-state on">已接</span>'
            : '<span class="chip-state off">未配置</span>';
        const detail = c.configured
          ? `${esc(c.model || '（没写模型名）')} · ${esc(c.baseUrl)}`
          : `缺 ${esc((c.missing || []).join(' / '))}`;
        return `<li class="pv" data-cap="${c.name}">
          <div class="pv-main">
            <strong>${CAP_LABEL[c.name] || c.name}</strong>${state}
            <div class="pv-detail">${detail}</div>
          </div>
          <button class="ctl pv-check" type="button" data-cap="${c.name}">自检</button>
          <span class="pv-out note"></span>
        </li>`;
      })
      .join('');
    box.querySelectorAll('.pv-check').forEach((btn) => {
      btn.onclick = async () => {
        const out = btn.parentElement.querySelector('.pv-out');
        out.textContent = '测试中…';
        const cap = btn.dataset.cap.toUpperCase();
        const r = await api('/api/meta/check', { method: 'POST', body: { cap } });
        out.textContent = r.ok ? `通 · ${r.ms}ms · ${r.model || ''}` : `失败：${r.error}`;
      };
    });
  } catch (e) {
    box.innerHTML = `<li class="pv"><div class="pv-main">读不到状态：${esc(e.message)}</div></li>`;
  }
}

/* ---------------- 启动 ---------------- */

const THEME_KEY = 'dukou:theme';

function paintTheme(t) {
  document.documentElement.dataset.theme = t;
  desiredTheme = t;
  const b = $('#btnTheme');
  if (b) {
    b.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
    b.setAttribute('aria-label', t === 'dark' ? '切换到浅色模式' : '切换到深色模式');
    const ico = b.querySelector('.th-ico');
    if (ico) ico.textContent = t === 'dark' ? '☀' : '◐';
  }
  try { localStorage.setItem(THEME_KEY, t); } catch {}
}

let theming = false;
let pendingTheme = null;
let desiredTheme = null;
function applyTheme(t, origin) {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (theming) { pendingTheme = { t, origin }; return; }
  if (!document.startViewTransition || reduce) { paintTheme(t); return; }

  const rect = origin?.getBoundingClientRect?.();
  const x = rect ? rect.left + rect.width / 2 : innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : innerHeight / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  theming = true;
  root.style.setProperty('--vt-x', x + 'px');
  root.style.setProperty('--vt-y', y + 'px');
  root.style.setProperty('--vt-r', radius + 'px');
  const vt = document.startViewTransition(() => {
    root.classList.add('vt');
    paintTheme(t);
  });
  vt.finished.finally(() => {
    theming = false;
    root.classList.remove('vt');
    if (pendingTheme) {
      const next = pendingTheme;
      pendingTheme = null;
      applyTheme(next.t, next.origin);
    }
  });
}

function initTheme() {
  let t = null;
  try { t = localStorage.getItem(THEME_KEY); } catch {}
  if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  paintTheme(t);
  $('#btnTheme')?.addEventListener('click', (ev) => {
    const cur = desiredTheme || document.documentElement.dataset.theme || 'light';
    desiredTheme = cur === 'dark' ? 'light' : 'dark';
    applyTheme(desiredTheme, ev.currentTarget);
  });
}

(async function boot() {
  if (/static/.test(location.search)) document.documentElement.classList.add('static');
  initTheme();
  renderEndpoints();
  buildPlatformMenu();
  const hash = location.hash.replace('#', '');
  if (['image', 'video', 'ledger', 'api'].includes(hash)) switchTab(hash);
  try {
    const h = await api('/api/health');
    const el = $('#health');
    el.textContent = `服务正常 · ${h.aiMode}`;
    el.classList.add('ok');
  } catch {
    const el = $('#health');
    el.textContent = '服务未连接';
    el.classList.add('bad');
  }
  await loadProducts();
  loadMeta();
  window.__dukouGetShareContext = () => ({
    product: state.current || null,
    ledger: lgState.lastData || null,
    video: state.lastVideoResult || null,
  });
})();

/* 附件托盘：多图可见、可单张移除 */
function uploadThumbsHtml() {
  const ups = state.uploads || [];
  const list = ups.length
    ? ups.map((u) => u.preview || u.url).filter(Boolean)
    : state.lastUploadPreview
    ? [state.lastUploadPreview]
    : [];
  return list.map((s) => `<img class="thumb" src="${s}" alt="">`).join('');
}

function renderTray() {
  const tray = $('#uploadTray');
  if (!tray) return;
  const ups = state.uploads || [];
  if (!ups.length) {
    tray.classList.add('hidden');
    tray.innerHTML = '';
    return;
  }
  tray.classList.remove('hidden');
  tray.innerHTML = ups
    .map(function (u, i) {
      const label = (i === 0 ? '主参考' : '视角' + i) + ' · ' + (u.name || '');
      const thumb = u.preview || u.url || '';
      return '<span class="upload-pill" data-upload-id="' + u.id + '">' +
        '<img src="' + thumb + '" alt="">' +
        '<span>' + esc(label) + '</span>' +
        '<button class="rm-up" type="button" aria-label="移除这张" data-rm="' + u.id + '">×</button>' +
        '</span>';
    })
    .join('');
}

function dropUpload(id) {
  const ups = (state.uploads || []).filter(function (u) { return u.id !== id; });
  state.uploads = ups;
  const first = ups[0];
  state.lastUpload = first ? first.id : null;
  state.lastUploadName = first ? first.name : null;
  state.lastUploadUrl = first ? first.url : null;
  state.lastUploadPreview = first ? first.preview : null;
  $('#attachInfo').textContent = ups.length
    ? '已附 ' + ups.length + ' 张：' + ups.map(function (u) { return u.name; }).join('、')
    : '未附图片';
  renderTray();
}

$('#uploadTray') && $('#uploadTray').addEventListener('click', function (ev) {
  const rm = ev.target.closest('[data-rm]');
  if (!rm) return;
  dropUpload(rm.dataset.rm);
});

$('#template') && $('#template').addEventListener('change', function () {
  const sel = $('#template');
  const cnt = $('#imgCount');
  if (!sel || !cnt) return;
  cnt.disabled = false;
  if (sel.value === 'detail') {
    if (Number(cnt.value) < 3) cnt.value = '6';
  } else {
    if (Number(cnt.value) > 6 || cnt.value === '5') cnt.value = '2';
  }
});

/* 入口四卡：只联动底栏，绝不发送 */
function injectStarterUI() {
  if (document.getElementById('starterCss')) return;
  const s = document.createElement('style');
  s.id = 'starterCss';
  s.textContent = [
    '.tile.selected { outline: 3px solid currentColor; outline-offset: -3px; }',
    '.btn-attach.pulse { animation: attachPulse .45s steps(2) 3; }',
    '@keyframes attachPulse { 0%,100% { transform: none; } 50% { transform: scale(1.14); } }',
  ].join('');
  document.head.appendChild(s);
}

function selectStarter(chip) {
  injectStarterUI();
  const role = chip.dataset.starter;
  const tplMap = { detail: 'detail', main: 'main', display: 'main', marketing: 'marketing' };
  const sel = $('#template');
  const cnt = $('#imgCount');
  document.querySelectorAll('.tile[data-starter]').forEach(function (el) {
    el.classList.toggle('selected', el === chip);
  });
  if (sel) sel.value = tplMap[role] || 'main';
  if (cnt) {
    cnt.disabled = false;
    cnt.value = role === 'detail' ? (Number(cnt.value) >= 3 ? cnt.value : '6') : '2';
  }
  const ask = $('#ask');
  if (ask) {
    ask.value = chip.dataset.fill || '';
    ask.focus();
    try { ask.setSelectionRange(ask.value.length, ask.value.length); } catch {}
  }
  const hasImg = Boolean((state.uploads || []).length || state.lastUpload);
  if (!hasImg) {
    const label = document.querySelector('.btn-attach');
    if (label) {
      label.classList.remove('pulse');
      void label.offsetWidth;
      label.classList.add('pulse');
    }
  }
}
