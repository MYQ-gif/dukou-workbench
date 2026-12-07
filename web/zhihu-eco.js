/* 渡口 × 知乎生态增强模块（独立挂载，不破坏 inquiry-entry.js / data-starter / 5 模式路由与鉴权守卫）
 * 包含 4 项核心能力：
 *   1. 「一键生成知乎出海复盘帖 / 想法」双向闭环（记账 / 生图 / 视频三处入口）
 *   2. 「免登录只读示范屋」（零 API 消耗，让评委先看满血效果，写操作与大模型调用仍强制知乎登录）
 *   3. 「知乎出海避坑洞察」按市场切换卡片（附真实知乎搜索与知乎直答核验入口）
 *   4. 「看山领航员」轻量化视觉呼应 + 顶栏黑客松作品页入口 + 规范版权页脚
 */
(function () {
  if (window.__dukouZhihuEcoMounted) return;
  window.__dukouZhihuEcoMounted = true;

  const HACKATHON_URL = 'https://www.zhihu.com/hackathon/project/120208?activity_code=zhihu_hackathon_2026_p3';
  const ZHIHU_PIN_URL = 'https://www.zhihu.com/pin';
  const ZHIHU_WRITE_URL = 'https://zhuanlan.zhihu.com/write';

  let demoCache = null;
  let insightsCache = null;
  let guestDemoActive = false;
  let activeInsightMarket = 'all';

  // 原创极简北极狐轮廓 SVG 徽章（致敬知乎看山领航员，克制线性风格）
  const FOX_SVG = `<svg class="dk-fox-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11.5 6.5 4l4 4.2h3l4-4.2 2 7.5c.3 3.8-2.8 7.5-7.5 8.5-4.7-1-7.8-4.7-7.5-8.5Z"/><circle cx="9.2" cy="12.6" r="1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="12.6" r="1" fill="currentColor" stroke="none"/><path d="M10.8 15.6 12 16.8l1.2-1.2"/></svg>`;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    const txt = document.getElementById('toastText');
    const undo = document.getElementById('toastUndo');
    if (toast && txt) {
      txt.textContent = msg;
      if (undo) undo.classList.add('hidden');
      toast.classList.remove('hidden');
      clearTimeout(window.__zhihuEcoToastTimer);
      window.__zhihuEcoToastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
      return;
    }
    alert(msg);
  }

  function injectStyle() {
    if (document.getElementById('dukouZhihuEcoCss')) return;
    const s = document.createElement('style');
    s.id = 'dukouZhihuEcoCss';
    s.textContent = `
      /* 顶栏 / 首屏黑客松互评胶囊 */
      .dk-hack-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 32px;
        padding: 0 11px;
        border-radius: 9999px;
        border: 1px solid rgba(0, 102, 255, 0.28);
        background: rgba(0, 102, 255, 0.06);
        color: #0057d9;
        font-size: 12px;
        font-weight: 600;
        text-decoration: none;
        white-space: nowrap;
        transition: background-color 140ms ease, border-color 140ms ease, transform 140ms ease;
      }
      .dk-hack-pill:hover { background: rgba(0, 102, 255, 0.14); border-color: #0066ff; }
      .dk-hack-pill:active { transform: scale(0.97); }
      html[data-ui-mode="dark"] .dk-hack-pill,
      html[data-theme="dark"] .dk-hack-pill {
        border-color: rgba(96, 165, 250, 0.38);
        background: rgba(0, 102, 255, 0.15);
        color: #93c5fd;
      }

      /* 知乎蓝行动按钮 */
      .dk-zhihu-action {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 13px;
        border-radius: 9999px !important;
        border: 1px solid rgba(0, 102, 255, 0.35);
        background: linear-gradient(135deg, #0066ff 0%, #1772f6 100%);
        color: #ffffff !important;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        text-decoration: none;
        white-space: nowrap;
        transition: transform 140ms ease, filter 140ms ease;
      }
      .dk-zhihu-action:hover { filter: brightness(1.07); }
      .dk-zhihu-action:active { transform: scale(0.97); }
      .dk-zhihu-action.ghost {
        background: rgba(0, 102, 255, 0.08);
        color: #0057d9 !important;
      }
      html[data-ui-mode="dark"] .dk-zhihu-action.ghost,
      html[data-theme="dark"] .dk-zhihu-action.ghost {
        background: rgba(0, 102, 255, 0.18);
        color: #93c5fd !important;
      }

      /* 只读示范屋顶部横幅 */
      #dkDemoBanner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin: 0 0 14px;
        padding: 10px 14px;
        border-radius: 14px;
        background: linear-gradient(90deg, rgba(0, 102, 255, 0.09) 0%, rgba(237, 90, 20, 0.06) 100%);
        border: 1px solid rgba(0, 102, 255, 0.24);
        font-size: 12.5px;
        line-height: 1.5;
      }
      html[data-ui-mode="dark"] #dkDemoBanner,
      html[data-theme="dark"] #dkDemoBanner {
        background: linear-gradient(90deg, rgba(0, 102, 255, 0.18) 0%, rgba(237, 90, 20, 0.10) 100%);
        border-color: rgba(96, 165, 250, 0.34);
      }
      #dkDemoBanner.hidden { display: none !important; }
      .dk-demo-left { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
      .dk-demo-tag {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 2px 8px; border-radius: 999px;
        background: #0066ff; color: #fff; font-size: 11px; font-weight: 700;
      }
      .dk-demo-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

      /* 生图区示范样板间卡片 */
      #dkDemoShowcaseCard {
        margin: 0 0 14px;
        padding: 16px;
        border-radius: 16px;
        border: 1px solid rgba(0, 102, 255, 0.20);
        background: rgba(255, 255, 255, 0.72);
      }
      html[data-ui-mode="dark"] #dkDemoShowcaseCard,
      html[data-theme="dark"] #dkDemoShowcaseCard {
        background: rgba(24, 28, 36, 0.72);
        border-color: rgba(96, 165, 250, 0.26);
      }
      .dk-sc-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .dk-sc-title { font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
      .dk-sc-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 10px;
      }
      .dk-sc-item {
        border-radius: 12px;
        overflow: hidden;
        border: 1px solid rgba(17, 17, 17, 0.10);
        background: rgba(17, 17, 17, 0.03);
        cursor: pointer;
        transition: transform 160ms ease, border-color 160ms ease;
      }
      html[data-ui-mode="dark"] .dk-sc-item,
      html[data-theme="dark"] .dk-sc-item {
        border-color: rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.04);
      }
      .dk-sc-item:hover { transform: translateY(-2px); border-color: #0066ff; }
      .dk-sc-item img {
        display: block; width: 100%; height: 150px; object-fit: cover;
      }
      .dk-sc-cap {
        padding: 7px 9px; font-size: 11.5px; font-weight: 600;
        display: flex; align-items: center; justify-content: space-between;
      }
      .dk-sc-inq {
        margin-top: 12px; padding: 10px 12px; border-radius: 10px;
        background: rgba(237, 90, 20, 0.06);
        border: 1px dashed rgba(237, 90, 20, 0.28);
        font-size: 12px; line-height: 1.6;
      }

      /* 知乎出海避坑洞察面板 */
      .dk-zhihu-deck {
        margin: 14px 0 6px;
        padding: 14px 16px;
        border-radius: 16px;
        border: 1px solid rgba(0, 102, 255, 0.18);
        background: rgba(0, 102, 255, 0.03);
      }
      html[data-ui-mode="dark"] .dk-zhihu-deck,
      html[data-theme="dark"] .dk-zhihu-deck {
        background: rgba(0, 102, 255, 0.07);
        border-color: rgba(96, 165, 250, 0.24);
      }
      .dk-deck-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .dk-deck-brand {
        display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 700;
      }
      .dk-nav-badge {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 3px 9px; border-radius: 999px;
        background: rgba(0, 102, 255, 0.12); color: #0057d9;
        font-size: 11px; font-weight: 700;
      }
      html[data-ui-mode="dark"] .dk-nav-badge,
      html[data-theme="dark"] .dk-nav-badge {
        background: rgba(0, 102, 255, 0.25); color: #93c5fd;
      }
      .dk-deck-tabs {
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 10px;
      }
      .dk-deck-tab {
        padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
        border: 1px solid rgba(17, 17, 17, 0.14); background: transparent; color: inherit; cursor: pointer;
      }
      html[data-ui-mode="dark"] .dk-deck-tab,
      html[data-theme="dark"] .dk-deck-tab { border-color: rgba(255, 255, 255, 0.16); }
      .dk-deck-tab.on {
        background: #0066ff; border-color: #0066ff; color: #fff;
      }
      .dk-deck-cards {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
        gap: 10px;
      }
      .dk-insight-card {
        padding: 12px 13px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.85);
        border: 1px solid rgba(17, 17, 17, 0.09);
        display: flex; flex-direction: column; gap: 6px;
      }
      html[data-ui-mode="dark"] .dk-insight-card,
      html[data-theme="dark"] .dk-insight-card {
        background: rgba(20, 24, 32, 0.88);
        border-color: rgba(255, 255, 255, 0.10);
      }
      .dk-ic-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11px; }
      .dk-ic-tag { padding: 2px 7px; border-radius: 6px; background: rgba(0, 102, 255, 0.10); color: #0057d9; font-weight: 600; }
      html[data-ui-mode="dark"] .dk-ic-tag,
      html[data-theme="dark"] .dk-ic-tag { background: rgba(0, 102, 255, 0.24); color: #93c5fd; }
      .dk-ic-title { font-size: 13px; font-weight: 700; line-height: 1.4; }
      .dk-ic-body { font-size: 12px; line-height: 1.55; opacity: 0.84; flex: 1; }
      .dk-ic-links {
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        padding-top: 6px; border-top: 1px dashed rgba(128, 128, 128, 0.22);
        font-size: 11.5px;
      }
      .dk-ic-links a, .dk-ic-links button {
        color: #0066ff; background: none; border: none; padding: 0; font-size: 11.5px; font-weight: 600;
        cursor: pointer; text-decoration: none;
      }
      html[data-ui-mode="dark"] .dk-ic-links a,
      html[data-ui-mode="dark"] .dk-ic-links button,
      html[data-theme="dark"] .dk-ic-links a,
      html[data-theme="dark"] .dk-ic-links button { color: #7db4ff; }
      .dk-ic-links a:hover, .dk-ic-links button:hover { text-decoration: underline; }

      /* 知乎复盘生成器弹窗 */
      #dkZhihuRecapModal {
        position: fixed; inset: 0; z-index: 9100;
        display: flex; align-items: center; justify-content: center;
        padding: 20px;
        background: rgba(12, 15, 22, 0.62);
        backdrop-filter: blur(10px);
      }
      #dkZhihuRecapModal.hidden { display: none !important; }
      .dk-recap-box {
        width: min(680px, 100%);
        max-height: 88vh;
        overflow: auto;
        border-radius: 20px;
        padding: 22px 24px;
        background: #ffffff;
        color: #141414;
        border: 1px solid rgba(17, 17, 17, 0.14);
        box-shadow: 0 28px 70px rgba(0, 0, 0, 0.28);
      }
      html[data-ui-mode="dark"] .dk-recap-box,
      html[data-theme="dark"] .dk-recap-box {
        background: #161920;
        color: #f4f1eb;
        border-color: rgba(255, 255, 255, 0.14);
      }
      .dk-recap-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        margin-bottom: 12px;
      }
      .dk-recap-modes {
        display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap;
      }
      .dk-recap-ta {
        width: 100%; min-height: 290px; padding: 12px 14px; box-sizing: border-box;
        border-radius: 12px; border: 1px solid rgba(128, 128, 128, 0.28);
        background: rgba(128, 128, 128, 0.05); color: inherit;
        font: 13.5px/1.65 "Inter", "Microsoft YaHei", sans-serif;
        resize: vertical;
      }
      .dk-recap-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        margin-top: 14px;
      }

      /* 示范视频预览卡 */
      #dkDemoVideoCard {
        margin-top: 14px;
        padding: 14px 16px;
        border-radius: 14px;
        border: 1px solid rgba(0, 102, 255, 0.22);
        background: rgba(0, 102, 255, 0.04);
      }

      /* 底部版权与黑客松声明页脚 */
      .dk-eco-footer {
        max-width: 1240px;
        margin: 18px auto 26px;
        padding: 10px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 11.5px;
        color: #777268;
      }
      .dk-eco-footer a { color: #0066ff; text-decoration: none; font-weight: 600; }
      html[data-ui-mode="dark"] .dk-eco-footer a,
      html[data-theme="dark"] .dk-eco-footer a { color: #8ab8ff; }
    `;
    document.head.appendChild(s);
  }

  async function fetchDemo() {
    if (demoCache) return demoCache;
    try {
      const r = await fetch('/api/demo/showcase');
      if (r.ok) demoCache = await r.json();
    } catch {}
    return demoCache;
  }

  async function fetchInsights(market = 'all') {
    try {
      const r = await fetch(`/api/zhihu/insights?market=${encodeURIComponent(market)}`);
      if (r.ok) {
        const d = await r.json();
        if (market === 'all') insightsCache = d;
        return d;
      }
    } catch {}
    return insightsCache || { items: [], markets: [] };
  }

  /* ---------- 1. 顶栏 & 首屏「黑客松作品页」胶囊 + 算盘看山领航徽章 + 页脚 ---------- */
  function mountBrandingAndLinks() {
    const topbarRight = document.querySelector('.topbar-right');
    if (topbarRight && !document.getElementById('dkTopHackathonLink')) {
      const a = document.createElement('a');
      a.id = 'dkTopHackathonLink';
      a.className = 'dk-hack-pill';
      a.href = HACKATHON_URL;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.title = '前往知乎黑客松 S3「渡口」作品页点赞与留言反馈';
      a.innerHTML = `${FOX_SVG}<span>黑客松作品页 ↗</span>`;
      const authBtn = document.getElementById('btnZhihuAuth');
      if (authBtn && authBtn.nextSibling) topbarRight.insertBefore(a, authBtn.nextSibling);
      else topbarRight.prepend(a);
    }

    const heroActions = document.querySelector('.dk-hero-actions');
    if (heroActions && !document.getElementById('dkHeroHackathonLink')) {
      const a = document.createElement('a');
      a.id = 'dkHeroHackathonLink';
      a.className = 'dk-hack-pill';
      a.href = HACKATHON_URL;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.innerHTML = `${FOX_SVG}<span>黑客松 S3 作品页 ↗</span>`;
      heroActions.prepend(a);
    }

    // 记账工具栏挂「生成知乎复盘」知乎蓝按钮
    const ledgerExport = document.getElementById('btnLedgerExport');
    if (ledgerExport && !document.getElementById('btnLedgerZhihuRecap')) {
      const btn = document.createElement('button');
      btn.id = 'btnLedgerZhihuRecap';
      btn.type = 'button';
      btn.className = 'dk-zhihu-action';
      btn.innerHTML = `${FOX_SVG}<span>生成知乎复盘</span>`;
      btn.addEventListener('click', () => openRecapModal('article'));
      ledgerExport.parentNode.insertBefore(btn, ledgerExport);
    }

    // 生图底栏挂「生成知乎复盘」轻按钮
    const btnCopy = document.getElementById('btnCopy');
    if (btnCopy && !document.getElementById('btnImageZhihuRecap')) {
      const sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = '·';
      const btn = document.createElement('button');
      btn.id = 'btnImageZhihuRecap';
      btn.type = 'button';
      btn.className = 'link';
      btn.style.color = '#0066ff';
      btn.style.fontWeight = '600';
      btn.textContent = '生成知乎出海复盘';
      btn.addEventListener('click', () => openRecapModal('pin'));
      btnCopy.after(sep, btn);
    }

    // 算盘 AI 财务管家头部加「看山领航」知乎蓝小徽章
    const aiHead = document.querySelector('.lg-ai-brand');
    if (aiHead && !document.getElementById('dkLedgerNavTag')) {
      const tag = document.createElement('span');
      tag.id = 'dkLedgerNavTag';
      tag.className = 'dk-nav-badge';
      tag.style.marginLeft = '6px';
      tag.innerHTML = `${FOX_SVG}<span>看山领航</span>`;
      aiHead.appendChild(tag);
    }

    // 规范页脚声明
    const main = document.querySelector('main.sheet');
    if (main && !document.getElementById('dkEcoFooter')) {
      const foot = document.createElement('footer');
      foot.id = 'dkEcoFooter';
      foot.className = 'dk-eco-footer';
      foot.innerHTML = `
        <span>渡口 · DUKOU · 知乎黑客松 S3 参赛作品 · MIT 开源 · 知乎品牌及刘看山相关形象版权归知乎所有</span>
        <span style="display:flex;gap:14px;flex-wrap:wrap;">
          <a href="${HACKATHON_URL}" target="_blank" rel="noopener noreferrer">前往知乎黑客松作品页点评 ↗</a>
          <a href="https://zhida.zhihu.com/" target="_blank" rel="noopener noreferrer">知乎直答 ↗</a>
        </span>
      `;
      main.after(foot);
    }
  }

  /* ---------- 2. 视频翻译结果区自动并排挂「发布到知乎想法」 ---------- */
  function watchVideoShareArea() {
    const out = document.getElementById('videoOut');
    if (!out) return;
    const attach = () => {
      const row = out.querySelector('.x-share-row');
      if (!row || row.querySelector('#btnShareZhihuPin')) return;
      const btn = document.createElement('button');
      btn.id = 'btnShareZhihuPin';
      btn.type = 'button';
      btn.className = 'dk-zhihu-action';
      btn.innerHTML = `${FOX_SVG}<span>生成知乎想法</span>`;
      btn.addEventListener('click', () => openRecapModal('pin'));
      row.appendChild(btn);
    };
    attach();
    const obs = new MutationObserver(attach);
    obs.observe(out, { childList: true, subtree: true });
  }

  /* ---------- 3. 知乎出海避坑洞察卡片面板（生图可折叠 + 记账复盘直接呈现） ---------- */
  function renderInsightCardsHtml(items) {
    if (!items || !items.length) {
      return '<div style="font-size:12.5px;opacity:.7;padding:8px 0;">暂无匹配该市场的避坑条目。</div>';
    }
    return items
      .map(
        (it) => `
        <article class="dk-insight-card">
          <div class="dk-ic-top">
            <span class="dk-ic-tag">${esc(it.tag)}</span>
            <span style="opacity:.65;">${esc(it.marketLabel)}</span>
          </div>
          <div class="dk-ic-title">${esc(it.title)}</div>
          <div class="dk-ic-body">${esc(it.takeaway)}</div>
          <div class="dk-ic-links">
            <a href="${esc(it.zhihuSearchUrl)}" target="_blank" rel="noopener noreferrer">知乎原帖核对 ↗</a>
            <a href="${esc(it.zhidaUrl)}" target="_blank" rel="noopener noreferrer">知乎直答核验 ↗</a>
            <button type="button" data-ask-suanpan="${esc(it.promptForLedger)}">发给算盘测算</button>
          </div>
        </article>`
      )
      .join('');
  }

  async function mountInsightsDeck(hostEl, deckId, { collapsible = false } = {}) {
    if (!hostEl || document.getElementById(deckId)) return;
    const initial = await fetchInsights('all');
    const wrap = document.createElement('section');
    wrap.id = deckId;
    wrap.className = 'dk-zhihu-deck';

    const tabsHtml = (initial.markets || [])
      .map((m) => `<button type="button" class="dk-deck-tab ${m.id === activeInsightMarket ? 'on' : ''}" data-mk="${esc(m.id)}">${esc(m.label)}</button>`)
      .join('');

    wrap.innerHTML = `
      <div class="dk-deck-head">
        <div class="dk-deck-brand">
          <span class="dk-nav-badge">${FOX_SVG}<span>看山领航 · 知乎出海避坑洞察</span></span>
          <span style="font-size:12px;font-weight:500;opacity:.72;">真实市场雷区对照 · 支持跳转知乎搜索与知乎直答核验</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          ${collapsible ? `<button type="button" class="dk-deck-tab" data-toggle-deck="1">展开 ▾</button>` : ''}
        </div>
      </div>
      <div class="dk-deck-body ${collapsible ? 'hidden' : ''}">
        <div class="dk-deck-tabs">${tabsHtml}</div>
        <div class="dk-deck-cards">${renderInsightCardsHtml((initial.items || []).slice(0, 4))}</div>
      </div>
    `;
    hostEl.appendChild(wrap);

    const bodyEl = wrap.querySelector('.dk-deck-body');
    const toggleBtn = wrap.querySelector('[data-toggle-deck]');
    if (toggleBtn && bodyEl) {
      toggleBtn.addEventListener('click', () => {
        const isHidden = bodyEl.classList.toggle('hidden');
        toggleBtn.textContent = isHidden ? '展开 ▾' : '收起 ▴';
      });
    }

    wrap.addEventListener('click', async (ev) => {
      const tab = ev.target.closest('.dk-deck-tab[data-mk]');
      if (tab) {
        const mk = tab.dataset.mk || 'all';
        activeInsightMarket = mk;
        wrap.querySelectorAll('.dk-deck-tab[data-mk]').forEach((b) => b.classList.toggle('on', b === tab));
        const res = await fetchInsights(mk);
        const cardsBox = wrap.querySelector('.dk-deck-cards');
        if (cardsBox) cardsBox.innerHTML = renderInsightCardsHtml((res.items || []).slice(0, 4));
        return;
      }
      const askBtn = ev.target.closest('[data-ask-suanpan]');
      if (askBtn) {
        const q = askBtn.dataset.askSuanpan || '';
        const ledgerTab = document.querySelector('#tabs [data-tab="ledger"]');
        if (ledgerTab) ledgerTab.click();
        setTimeout(() => {
          const inp = document.getElementById('lgAiInput');
          if (inp) {
            inp.value = q;
            inp.focus();
            showToast('已把知乎避坑测算题填入右侧「算盘 · AI 财务管家」，点发送即可分析');
          }
        }, 120);
      }
    });
  }

  /* ---------- 4. 「一键生成知乎复盘帖 / 想法」双向闭环弹窗 ---------- */
  function buildRecapText(mode) {
    const ctx = typeof window.__dukouGetShareContext === 'function' ? window.__dukouGetShareContext() : {};
    const prod = ctx.product || demoCache?.product || { title: '跨境出海单品', platform: 'Shopee / Amazon', market: '海外市场' };
    const ledgerData = ctx.ledger || demoCache?.ledger || null;
    const conv = ledgerData?.summary?.converted || null;
    const cur = conv?.baseCurrency || 'CNY';
    const hasLedger = Boolean(conv && conv.count > 0);
    const isDemo = Boolean(!ctx.product || ledgerData?._readOnlyDemo);
    const videoCaption = (document.getElementById('vCaption')?.value || ctx.video?.caption || demoCache?.video?.caption || '').trim();

    const financeLines = hasLedger
      ? [
          `- **净营收**：${Number(conv.income || 0).toFixed(2)} ${cur}（共 ${conv.count} 笔账目${isDemo ? '，示范样板数据' : ''}）`,
          `- **到岸硬成本（Landed Cost）**：${Number(conv.landedCost || 0).toFixed(2)} ${cur}（采购 ${Number(conv.breakdown?.cost || 0).toFixed(2)} + 国际运费 ${Number(conv.breakdown?.shipping || 0).toFixed(2)} + 海关关税 ${Number(conv.breakdown?.duty || 0).toFixed(2)}）`,
          `- **渠道与投流**：平台佣金 ${Number(conv.breakdown?.fee || 0).toFixed(2)} ${cur} + 广告投流 ${Number(conv.breakdown?.ads || 0).toFixed(2)} ${cur}`,
          `- **留存净利润**：${Number(conv.profit || 0).toFixed(2)} ${cur}（净利率 **${conv.margin}%**，ROI **${conv.roi}%**）`,
        ].join('\n')
      : '- 本品暂未录入实盘流水（可在渡口「记账 · 算盘」用一句话输入采购、头程运费与目的国海关税自动核算到岸毛利）。';

    if (mode === 'pin') {
      return [
        `用开源一人出海工作台「渡口 · DUKOU」跑完了一整套「${prod.title}」的出海冷启动复盘：`,
        '',
        `1️⃣ 视觉出图：随手拍原图先锁定精修与多视角基底，直接出高点击电商主图与工艺引线详情页，避免主体漂移和假包装。`,
        videoCaption ? `2️⃣ 短视频出海：自动切分口播时间轴并生成多语种字幕，发帖勾子：「${videoCaption}」` : `2️⃣ 短视频出海：中文口播自动切句翻译、烧录硬字幕并生成外媒发帖文案。`,
        hasLedger
          ? `3️⃣ 跨境算账（算盘 AI）：净营收 ${Number(conv.income || 0).toFixed(0)} ${cur}，到岸硬成本（含海关税 ${Number(conv.breakdown?.duty || 0).toFixed(0)}）${Number(conv.landedCost || 0).toFixed(0)} ${cur}，实盘净利率 ${conv.margin}%。`
          : `3️⃣ 跨境算账：采购 / 运费 / 目的国海关税分科目折算，保本定价一眼看清。`,
        '',
        `在线体验：https://dukou-workbench.onrender.com/`,
        `#知乎黑客松 #一人公司 #跨境电商 #AI出海 #渡口DUKOU`,
      ].join('\n');
    }

    return [
      `# 一人出海实操复盘：用「渡口 DUKOU」跑通「${prod.title}」从视觉到关税算账的全链路`,
      '',
      `> 本文由 **渡口 · DUKOU（知乎黑客松 S3 开源工作台）** 一键汇总生成，分享给正在做独立出海 / 跨境选品的知友参考。`,
      '',
      `## 一、产品与视觉落地（随手拍 → 商业主图/详情页）`,
      `- **目标商品**：${prod.title}`,
      `- **避坑要点**：先通过「精修底图 + 多视角锁定」固定产品本体外观，再派生主图与详情页工艺解剖图，杜绝 AI 常见的主体变形、凭空加纸盒和密集小字乱码。`,
      '',
      `## 二、到岸硬成本与利润结构复盘（含海关税）`,
      financeLines,
      '',
      `## 三、外贸询盘与短视频出海提醒`,
      `- **收款与合规红线**：首次合作外贸询盘慎接 Net 60 账期，优先 30% T/T 定金 + 见提单副本尾款；美区/欧洲/日本带电或木制品务必提前核验目标国合规认证与 HS 关税。`,
      videoCaption ? `- **短视频海外发帖参考**：${videoCaption}` : `- **短视频本地化**：口播按意群自动切分逐句烧录硬字幕，并同步导出 .srt / .vtt。`,
      '',
      `---`,
      `如果这份实操复盘对你有帮助，欢迎到知乎黑客松作品页交流反馈：${HACKATHON_URL}`,
      `开源公网体验：https://dukou-workbench.onrender.com/`,
    ].join('\n');
  }

  function ensureRecapModal() {
    let modal = document.getElementById('dkZhihuRecapModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'dkZhihuRecapModal';
    modal.className = 'hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '生成知乎出海复盘');
    modal.innerHTML = `
      <div class="dk-recap-box">
        <div class="dk-recap-head">
          <div style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;">
            <span class="dk-nav-badge">${FOX_SVG}<span>知乎生态双向闭环</span></span>
            <span>一键生成知乎出海复盘</span>
          </div>
          <button type="button" class="link" id="dkRecapClose">关闭</button>
        </div>
        <p style="margin:0 0 10px;font-size:12.5px;opacity:.78;">
          把当前商品的视觉成果、到岸成本（含海关税）与出海避坑心得整理成知乎草稿，反哺知乎社区。
        </p>
        <div class="dk-recap-modes">
          <button type="button" class="dk-deck-tab on" data-rmode="article">知乎长文复盘（回答 / 专栏）</button>
          <button type="button" class="dk-deck-tab" data-rmode="pin">知乎想法（精炼短动态）</button>
        </div>
        <textarea id="dkRecapText" class="dk-recap-ta"></textarea>
        <div class="dk-recap-foot">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="dk-zhihu-action" id="dkRecapCopy">一键复制全文</button>
            <a class="dk-zhihu-action ghost" href="${ZHIHU_PIN_URL}" target="_blank" rel="noopener noreferrer">去知乎发想法 ↗</a>
            <a class="dk-zhihu-action ghost" href="${ZHIHU_WRITE_URL}" target="_blank" rel="noopener noreferrer">去知乎写专栏 ↗</a>
          </div>
          <a href="${HACKATHON_URL}" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:#0066ff;text-decoration:none;font-weight:600;">去黑客松作品页评论 ↗</a>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#dkRecapClose')?.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) modal.classList.add('hidden');
    });
    modal.querySelectorAll('[data-rmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('[data-rmode]').forEach((b) => b.classList.toggle('on', b === btn));
        const ta = modal.querySelector('#dkRecapText');
        if (ta) ta.value = buildRecapText(btn.dataset.rmode);
      });
    });
    modal.querySelector('#dkRecapCopy')?.addEventListener('click', async () => {
      const ta = modal.querySelector('#dkRecapText');
      if (!ta) return;
      try {
        await navigator.clipboard.writeText(ta.value);
        showToast('知乎复盘草稿已复制，直接粘贴到知乎想法或专栏即可发布！');
      } catch {
        ta.select();
        document.execCommand('copy');
        showToast('已全选并复制知乎复盘草稿！');
      }
    });
    return modal;
  }

  async function openRecapModal(defaultMode = 'article') {
    if (!demoCache) await fetchDemo();
    const modal = ensureRecapModal();
    modal.querySelectorAll('[data-rmode]').forEach((b) => b.classList.toggle('on', b.dataset.rmode === defaultMode));
    const ta = modal.querySelector('#dkRecapText');
    if (ta) ta.value = buildRecapText(defaultMode);
    modal.classList.remove('hidden');
  }

  /* ---------- 5. 免登录只读示范屋（零 API 消耗，写操作仍走 401 登录门禁） ---------- */
  async function renderGuestDemoMode() {
    if (guestDemoActive) return;
    guestDemoActive = true;
    const demo = await fetchDemo();
    if (!demo) return;

    // 顶部温和知乎蓝示范屋导览条
    const sheet = document.querySelector('main.sheet');
    const tabs = document.getElementById('tabs');
    if (sheet && tabs && !document.getElementById('dkDemoBanner')) {
      const bar = document.createElement('div');
      bar.id = 'dkDemoBanner';
      bar.innerHTML = `
        <div class="dk-demo-left">
          <span class="dk-demo-tag">${FOX_SVG}<span>免登录只读示范屋</span></span>
          <span>当前展示 <b>${esc(demo.product.title)}</b>（零 API 消耗 · 可畅逛视觉成果、多语字幕与多币种账本）；执行生图、翻译或记账时再登录知乎即可。</span>
        </div>
        <div class="dk-demo-actions">
          <button type="button" class="dk-zhihu-action ghost" id="dkBannerRecap">体验生成知乎复盘</button>
          <button type="button" class="dk-zhihu-action" id="dkBannerLogin">使用知乎账号登录 →</button>
        </div>
      `;
      sheet.insertBefore(bar, tabs);
      bar.querySelector('#dkBannerRecap')?.addEventListener('click', () => openRecapModal('article'));
      bar.querySelector('#dkBannerLogin')?.addEventListener('click', () => {
        window.__dukouShowAuthGate?.('使用知乎账号登录后，即可开启您自己的独立商品库、实时 AI 生图与私密账本。');
      });
    }

    // 同步头部标题给访客明确预期（不改动已有商品数据）
    const hTitle = document.getElementById('hTitle');
    const pMeta = document.getElementById('pMeta');
    const pdName = document.getElementById('pdName');
    if (hTitle && (!hTitle.textContent || /渡口|还没有选择商品/.test(hTitle.textContent))) {
      hTitle.textContent = demo.product.title;
    }
    if (pMeta) pMeta.textContent = 'Shopee · 新加坡 · 英语 · 只读示范屋（免登录预览）';
    if (pdName && /选择商品/.test(pdName.textContent || '')) pdName.textContent = '示范屋：华为耳机';

    // 生图区上方插入精致只读样板间画廊（不动原有 4 张快捷卡片！）
    const imagePanel = document.querySelector('section[data-panel="image"]');
    const chatBox = document.getElementById('chat');
    if (imagePanel && chatBox && !document.getElementById('dkDemoShowcaseCard')) {
      const card = document.createElement('div');
      card.id = 'dkDemoShowcaseCard';
      const imgsHtml = (demo.product.assets || [])
        .map(
          (a) => `
          <div class="dk-sc-item" data-preview-src="${esc(a.url)}">
            <img src="${esc(a.url)}" alt="${esc(a.label)}" loading="lazy">
            <div class="dk-sc-cap"><span>${esc(a.label)}</span><span style="opacity:.55;font-size:10.5px;">点击放大</span></div>
          </div>`
        )
        .join('');
      const risksHtml = (demo.inquiry?.risks || []).map((r) => `<div>• ${esc(r)}</div>`).join('');
      card.innerHTML = `
        <div class="dk-sc-head">
          <div class="dk-sc-title">
            <span class="dk-nav-badge">${FOX_SVG}<span>示范样板间 · 视觉与询盘成果一览</span></span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="dk-deck-tab" id="dkJumpDemoLedger">查看示范多币种账本 →</button>
            <button type="button" class="dk-deck-tab" id="dkJumpDemoVideo">查看示范字幕 →</button>
          </div>
        </div>
        <div class="dk-sc-grid">${imgsHtml}</div>
        <div class="dk-sc-inq">
          <div style="font-weight:700;margin-bottom:4px;">外贸询盘防坑雷达（示范来信：越南胡志明 500pcs FOB + Net 60）</div>
          ${risksHtml}
        </div>
      `;
      imagePanel.insertBefore(card, chatBox);
      card.querySelector('#dkJumpDemoLedger')?.addEventListener('click', () => document.querySelector('#tabs [data-tab="ledger"]')?.click());
      card.querySelector('#dkJumpDemoVideo')?.addEventListener('click', () => document.querySelector('#tabs [data-tab="video"]')?.click());
      card.querySelectorAll('.dk-sc-item').forEach((el) => {
        el.addEventListener('click', () => {
          const src = el.dataset.previewSrc;
          if (!src) return;
          if (typeof window.__dukouOpenPreview === 'function') window.__dukouOpenPreview(src);
          else window.open(src, '_blank', 'noopener');
        });
      });
    }

    // 视频翻译面板追加只读示范字幕预览（不覆盖说明）
    const videoOut = document.getElementById('videoOut');
    if (videoOut && !document.getElementById('dkDemoVideoCard') && demo.video) {
      const vc = document.createElement('div');
      vc.id = 'dkDemoVideoCard';
      const rows = (demo.video.subtitles || [])
        .map((s) => `<tr><td class="ts">${s.start}–${s.end}s</td><td>${esc(s.text)}</td></tr>`)
        .join('');
      vc.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <span class="dk-nav-badge">${FOX_SVG}<span>只读示范 · 意群逐句切分字幕与发帖文案</span></span>
          <button type="button" class="dk-zhihu-action ghost" id="dkDemoVidRecap">转为知乎想法</button>
        </div>
        <p style="margin:0 0 8px;font-size:12.5px;opacity:.82;">${esc(demo.video.note)}</p>
        <div style="font-size:12.5px;margin-bottom:8px;"><b>示范发帖勾子：</b>${esc(demo.video.caption)}</div>
        <table>${rows}</table>
      `;
      videoOut.appendChild(vc);
      vc.querySelector('#dkDemoVidRecap')?.addEventListener('click', () => openRecapModal('pin'));
    }
  }

  function clearGuestDemoMode() {
    guestDemoActive = false;
    document.getElementById('dkDemoBanner')?.remove();
    document.getElementById('dkDemoShowcaseCard')?.remove();
    document.getElementById('dkDemoVideoCard')?.remove();
  }

  window.__dukouOnGuestReadOnly = () => {
    renderGuestDemoMode();
  };
  window.__dukouOnAuthLoggedIn = () => {
    clearGuestDemoMode();
  };

  async function boot() {
    injectStyle();
    mountBrandingAndLinks();
    setTimeout(mountBrandingAndLinks, 350);
    watchVideoShareArea();

    // 在生图面板底部挂载可折叠「知乎出海避坑洞察」；在记账复盘视图直接挂载展开版
    const imagePanel = document.querySelector('section[data-panel="image"]');
    if (imagePanel) mountInsightsDeck(imagePanel, 'dkInsightsImage', { collapsible: true });
    const ledgerReview = document.getElementById('lgPaneReview');
    if (ledgerReview) mountInsightsDeck(ledgerReview, 'dkInsightsLedger', { collapsible: false });

    // 检查当前登录状态，若需登录且未登录则立即渲染只读示范屋
    const st = typeof window.__dukouAuthState === 'function' ? window.__dukouAuthState() : null;
    if (st && st.authRequired && !st.loggedIn) {
      renderGuestDemoMode();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
