(function () {
  if (window.__dukouZhihuAuthMounted) return;
  window.__dukouZhihuAuthMounted = true;

  let status = { configured: false, authRequired: false, loggedIn: false, userId: null, displayName: '', callbackUrl: '' };

  function injectStyle() {
    if (document.getElementById('dukouZhihuAuthCss')) return;
    const s = document.createElement('style');
    s.id = 'dukouZhihuAuthCss';
    s.textContent = `
      .dk-zhihu-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 9999px !important;
        border: 1px solid rgba(0, 102, 255, 0.35);
        background: rgba(0, 102, 255, 0.08);
        color: #0057d9;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: transform 140ms ease, background-color 150ms ease, border-color 150ms ease;
      }
      .dk-zhihu-btn:hover { background: rgba(0, 102, 255, 0.14); border-color: #0066ff; }
      .dk-zhihu-btn:active { transform: scale(0.97); }
      .dk-zhihu-btn.is-on {
        border-color: rgba(35, 92, 52, 0.4);
        background: rgba(35, 92, 52, 0.1);
        color: #1d5b30;
      }
      html[data-ui-mode="dark"] .dk-zhihu-btn,
      html[data-theme="dark"] .dk-zhihu-btn {
        border-color: rgba(77, 148, 255, 0.45);
        background: rgba(0, 102, 255, 0.16);
        color: #8ab8ff;
      }
      html[data-ui-mode="dark"] .dk-zhihu-btn.is-on,
      html[data-theme="dark"] .dk-zhihu-btn.is-on {
        border-color: rgba(74, 222, 128, 0.45);
        background: rgba(74, 222, 128, 0.14);
        color: #6ee79d;
      }
      .dk-zhihu-dot {
        width: 7px; height: 7px; border-radius: 50%;
        background: #0066ff; flex: none;
      }
      .dk-zhihu-btn.is-on .dk-zhihu-dot { background: #22c55e; }

      /* 强制登录门禁遮罩（层级低于动态首屏 9200，游客仍可欣赏首屏，进入工作台前必须登录） */
      #dukouAuthGate {
        position: fixed;
        inset: 0;
        z-index: 8800;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: rgba(244, 241, 235, 0.86);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
      }
      html[data-ui-mode="dark"] #dukouAuthGate,
      html[data-theme="dark"] #dukouAuthGate {
        background: rgba(12, 13, 15, 0.88);
      }
      #dukouAuthGate.hidden { display: none !important; }
      .dk-gate-card {
        width: min(440px, 100%);
        border-radius: 22px;
        padding: 32px 28px 26px;
        background: #ffffff;
        color: #111111;
        border: 1px solid rgba(17, 17, 17, 0.14);
        box-shadow: 0 24px 60px rgba(17, 17, 17, 0.14);
        text-align: center;
      }
      html[data-ui-mode="dark"] .dk-gate-card,
      html[data-theme="dark"] .dk-gate-card {
        background: #16181c;
        color: #f4f1eb;
        border-color: rgba(244, 241, 235, 0.16);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      }
      .dk-gate-icon {
        width: 68px;
        height: 68px;
        border-radius: 16px;
        margin: 0 auto 16px;
        display: block;
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.24);
      }
      .dk-gate-kicker {
        font-family: "JetBrains Mono", ui-monospace, monospace;
        font-size: 11px;
        letter-spacing: 0.08em;
        color: #ed5a14;
        text-transform: uppercase;
        margin-bottom: 6px;
      }
      .dk-gate-title {
        margin: 0 0 10px;
        font-size: 22px;
        font-weight: 700;
        letter-spacing: -0.02em;
      }
      .dk-gate-desc {
        margin: 0 0 20px;
        font-size: 13.5px;
        line-height: 1.6;
        color: #5f5a51;
      }
      html[data-ui-mode="dark"] .dk-gate-desc,
      html[data-theme="dark"] .dk-gate-desc {
        color: #a8a299;
      }
      .dk-gate-perks {
        text-align: left;
        margin: 0 0 22px;
        padding: 12px 14px;
        border-radius: 12px;
        background: rgba(17, 17, 17, 0.04);
        border: 1px dashed rgba(17, 17, 17, 0.14);
        font-size: 12.5px;
        line-height: 1.7;
        color: inherit;
      }
      html[data-ui-mode="dark"] .dk-gate-perks,
      html[data-theme="dark"] .dk-gate-perks {
        background: rgba(255, 255, 255, 0.04);
        border-color: rgba(244, 241, 235, 0.16);
      }
      .dk-gate-cta {
        width: 100%;
        height: 44px;
        border: none;
        border-radius: 9999px !important;
        background: #0066ff;
        color: #ffffff;
        font-size: 14.5px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        transition: transform 140ms ease, background-color 150ms ease;
      }
      .dk-gate-cta:hover { background: #0052cc; }
      .dk-gate-cta:active { transform: scale(0.98); }
      .dk-gate-sub {
        margin-top: 12px;
        background: transparent;
        border: none;
        color: #777268;
        font-size: 12.5px;
        cursor: pointer;
        padding: 4px 10px;
      }
      .dk-gate-sub:hover { color: #ed5a14; }
    `;
    document.head.appendChild(s);
  }

  function showMsg(text) {
    const toast = document.getElementById('toast');
    const txt = document.getElementById('toastText');
    const undo = document.getElementById('toastUndo');
    if (toast && txt) {
      txt.textContent = text;
      if (undo) undo.classList.add('hidden');
      toast.classList.remove('hidden');
      clearTimeout(window.__zhihuToastTimer);
      window.__zhihuToastTimer = setTimeout(() => toast.classList.add('hidden'), 5200);
      return;
    }
    alert(text);
  }

  function clearLocalChatCache() {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('dukou:chat:')) localStorage.removeItem(k);
      }
    } catch {}
  }

  function syncUserCacheIsolation() {
    if (!status.loggedIn || !status.userId) return;
    try {
      const prev = localStorage.getItem('dukou:last_uid');
      if (prev && prev !== status.userId) clearLocalChatCache();
      localStorage.setItem('dukou:last_uid', status.userId);
    } catch {}
  }

  function ensureGateEl() {
    let gate = document.getElementById('dukouAuthGate');
    if (gate) return gate;
    gate = document.createElement('div');
    gate.id = 'dukouAuthGate';
    gate.className = 'hidden';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-label', '知乎账号登录门禁');
    gate.innerHTML = `
      <div class="dk-gate-card">
        <img class="dk-gate-icon" src="/brand/dukou-icon.png" alt="渡口">
        <div class="dk-gate-kicker">DUKOU · PRIVATE WORKSPACE</div>
        <h2 class="dk-gate-title">请先使用知乎账号登录</h2>
        <p class="dk-gate-desc">登录后即可解锁全套 AI 生图、详情页套图、询盘防坑与多币种账本功能。</p>
        <div class="dk-gate-perks">
          <div>✓ <b>独立私密空间</b>：每位登录用户的商品库、素材仓库与账本完全隔离</div>
          <div>✓ <b>免填密码</b>：通过知乎官方 OAuth 2.0 授权一键进入（需已绑手机号实名号）</div>
        </div>
        <button type="button" class="dk-gate-cta" id="btnGateZhihuLogin">使用知乎账号登录 →</button>
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;margin-top:10px;">
          <button type="button" class="dk-gate-sub" id="btnGateGuestDemo">先继续浏览只读示范屋</button>
          <button type="button" class="dk-gate-sub" id="btnGateBackHero">← 返回动态首屏</button>
        </div>
      </div>
    `;
    document.body.appendChild(gate);
    gate.querySelector('#btnGateZhihuLogin')?.addEventListener('click', () => {
      location.href = '/auth/zhihu/login';
    });
    gate.querySelector('#btnGateGuestDemo')?.addEventListener('click', () => {
      gate.classList.add('hidden');
      window.__dukouOnGuestReadOnly?.();
    });
    gate.querySelector('#btnGateBackHero')?.addEventListener('click', () => {
      gate.classList.add('hidden');
      if (typeof window.__dukouShowHero === 'function') window.__dukouShowHero();
    });
    gate.addEventListener('click', (ev) => {
      if (ev.target === gate) gate.classList.add('hidden');
    });
    return gate;
  }

  function updateGateVisibility(forceShow = false) {
    const gate = ensureGateEl();
    const shouldLock = Boolean(forceShow && status.authRequired && !status.loggedIn);
    gate.classList.toggle('hidden', !shouldLock);
    if (status.authRequired && !status.loggedIn) {
      window.__dukouOnGuestReadOnly?.();
    } else if (status.loggedIn) {
      window.__dukouOnAuthLoggedIn?.(status);
    }
  }

  window.__dukouAuthState = () => ({ ...status });

  window.__dukouShowAuthGate = (reason) => {
    status.authRequired = true;
    status.loggedIn = false;
    const gate = ensureGateEl();
    const desc = gate.querySelector('.dk-gate-desc');
    if (desc && reason) {
      desc.textContent = reason;
    } else if (desc) {
      desc.textContent = '当前为只读示范预览，登录知乎账号即可解锁 AI 生图、视频翻译与您的独立私密账本。';
    }
    updateGateVisibility(true);
  };

  async function onAuthClick() {
    if (status.loggedIn) {
      if (!confirm('当前已通过知乎账号登录（拥有独立商品库）。确定要退出登录吗？')) return;
      await fetch('/api/auth/zhihu/logout', { method: 'POST' });
      clearLocalChatCache();
      try { localStorage.removeItem('dukou:last_uid'); } catch {}
      await refreshStatus();
      showMsg('已退出知乎账号登录');
      location.reload();
      return;
    }
    if (!status.configured) {
      alert(
        '知乎 OAuth 尚未配置环境变量（ZHIHU_APP_ID / ZHIHU_APP_KEY）。\n\n' +
          '获取方式：\n' +
          '1. 在知乎黑客松页面点击「发布」→「编辑项目」→「查看分配的三方应用的App id和key」\n' +
          '2. 在知乎后台填写「知乎登录回调地址」为：\n' +
          (status.callbackUrl || location.origin + '/auth/zhihu/callback') +
          '\n3. 将 ZHIHU_APP_ID 与 ZHIHU_APP_KEY 填入服务器环境变量后重启即可。'
      );
      return;
    }
    location.href = '/auth/zhihu/login';
  }

  function renderButtons() {
    const label = status.loggedIn
      ? (status.displayName ? `${status.displayName}` : '知乎已登录')
      : '知乎登录';
    const title = status.loggedIn
      ? '已通过知乎 OAuth 登录（当前为您的独立私密商品空间），点击可退出'
      : status.configured
      ? '点击使用知乎账号 OAuth 登录（登录后开启独立商品空间）'
      : '知乎 OAuth 尚未配置 ZHIHU_APP_ID / ZHIHU_APP_KEY';

    document.querySelectorAll('[data-zhihu-auth-btn]').forEach((btn) => {
      btn.classList.toggle('is-on', Boolean(status.loggedIn));
      btn.title = title;
      const span = btn.querySelector('.dk-zhihu-label');
      if (span) span.textContent = label;
    });
  }

  function mountButtons() {
    const topbarRight = document.querySelector('.topbar-right');
    if (topbarRight && !document.getElementById('btnZhihuAuth')) {
      const btn = document.createElement('button');
      btn.id = 'btnZhihuAuth';
      btn.type = 'button';
      btn.className = 'dk-zhihu-btn';
      btn.setAttribute('data-zhihu-auth-btn', '1');
      btn.innerHTML = '<i class="dk-zhihu-dot" aria-hidden="true"></i><span class="dk-zhihu-label">知乎登录</span>';
      btn.addEventListener('click', onAuthClick);
      topbarRight.prepend(btn);
    }

    const heroActions = document.querySelector('.dk-hero-actions');
    if (heroActions && !document.getElementById('btnHeroZhihuAuth')) {
      const btn = document.createElement('button');
      btn.id = 'btnHeroZhihuAuth';
      btn.type = 'button';
      btn.className = 'dk-zhihu-btn';
      btn.setAttribute('data-zhihu-auth-btn', '1');
      btn.innerHTML = '<i class="dk-zhihu-dot" aria-hidden="true"></i><span class="dk-zhihu-label">知乎登录</span>';
      btn.addEventListener('click', onAuthClick);
      heroActions.prepend(btn);
    }
    renderButtons();
  }

  async function refreshStatus() {
    try {
      const res = await fetch('/api/auth/zhihu/status');
      if (res.ok) status = await res.json();
    } catch { /* ignore */ }
    syncUserCacheIsolation();
    renderButtons();
    updateGateVisibility(false);
  }

  function handleRedirectResult() {
    const u = new URL(location.href);
    const authRes = u.searchParams.get('zhihu_auth');
    if (!authRes) return;
    const msg = u.searchParams.get('msg') || '';
    u.searchParams.delete('zhihu_auth');
    u.searchParams.delete('msg');
    history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));

    if (authRes === 'ok') {
      if (typeof window.__dukouEnterWorkbench === 'function') {
        window.__dukouEnterWorkbench('image');
      }
      setTimeout(() => showMsg('知乎账号登录成功，已进入你的独立商品工作台！'), 300);
    } else if (authRes === 'unconfigured') {
      setTimeout(() => showMsg('知乎 OAuth 尚未配置 App ID / App Key，请先在环境变量填入'), 300);
    } else if (authRes === 'err') {
      setTimeout(() => showMsg('知乎登录失败：' + (msg || '请检查回调地址与实名认证状态')), 300);
    }
  }

  function boot() {
    injectStyle();
    mountButtons();
    setTimeout(mountButtons, 250);
    refreshStatus();
    handleRedirectResult();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
