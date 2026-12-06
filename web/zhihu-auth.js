(function () {
  if (window.__dukouZhihuAuthMounted) return;
  window.__dukouZhihuAuthMounted = true;

  let status = { configured: false, loggedIn: false, callbackUrl: '' };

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

  async function onAuthClick() {
    if (status.loggedIn) {
      if (!confirm('当前已通过知乎账号 OAuth 登录。确定要退出登录吗？')) return;
      await fetch('/api/auth/zhihu/logout', { method: 'POST' });
      await refreshStatus();
      showMsg('已退出知乎账号登录');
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
      ? '知乎已登录'
      : status.configured
      ? '知乎登录'
      : '知乎登录';
    const title = status.loggedIn
      ? '已通过知乎 OAuth 登录（计入黑客松使用人数），点击可退出'
      : status.configured
      ? '点击使用知乎账号 OAuth 登录（计入黑客松使用人数）'
      : '知乎 OAuth 尚未配置 ZHIHU_APP_ID / ZHIHU_APP_KEY，点击查看回调地址与配置方法';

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
    renderButtons();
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
      setTimeout(() => showMsg('知乎账号 OAuth 登录成功，欢迎使用渡口！'), 300);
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
