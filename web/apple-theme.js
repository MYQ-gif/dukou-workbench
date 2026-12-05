(function () {
  if (window.__dukouAppleThemeV4Mounted) return;
  window.__dukouAppleThemeV4Mounted = true;

  const STORAGE_KEY = "dukou_appearance_v4";
  const LEGACY_THEME_KEY = "dukou-theme";
  const VALID_STYLES = ["chroma", "apple", "classic"];
  const defaults = {
    style: "chroma",  // "chroma" (CHROMA 抽象秩序) | "apple" (液态玻璃) | "classic" (经典渡口)
    mode: "light",    // "light" | "dark" | "auto"
    motion: "fluid"   // "fluid" | "reduced"
  };

  let prefs = Object.assign({}, defaults);
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (VALID_STYLES.includes(saved.style)) prefs.style = saved.style;
    if (["dark", "light", "auto"].includes(saved.mode)) prefs.mode = saved.mode;
    if (["fluid", "reduced"].includes(saved.motion)) prefs.motion = saved.motion;
  } catch (_) {}

  const mediaDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let applyingPrefs = false;

  function resolveEffectiveMode() {
    if (prefs.mode === "auto") {
      return mediaDark && mediaDark.matches ? "dark" : "light";
    }
    return prefs.mode;
  }

  function applyPrefs() {
    applyingPrefs = true;
    const root = document.documentElement;
    const effectiveMode = resolveEffectiveMode();
    root.dataset.uiStyle = prefs.style;
    root.dataset.uiMode = effectiveMode;
    root.dataset.uiMotion = prefs.motion;
    if (prefs.style !== "classic") {
      root.dataset.theme = effectiveMode;
      try { localStorage.setItem(LEGACY_THEME_KEY, effectiveMode); } catch (_) {}
    }

    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch (_) {}
    syncPopoverUI();
    applyingPrefs = false;
  }

  applyPrefs();

  if (mediaDark) {
    const onSysChange = () => { if (prefs.mode === "auto") applyPrefs(); };
    if (mediaDark.addEventListener) mediaDark.addEventListener("change", onSysChange);
    else if (mediaDark.addListener) mediaDark.addListener(onSysChange);
  }

  // 监听 app.js 的 data-theme 变更（含 View Transition 异步回调），保证顶栏按钮与 uiMode 永不脱节
  const themeObserver = new MutationObserver(() => {
    if (applyingPrefs || prefs.style === "classic") return;
    const t = document.documentElement.dataset.theme;
    if ((t === "dark" || t === "light") && t !== resolveEffectiveMode()) {
      prefs.mode = t;
      applyPrefs();
    }
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });

  function syncPopoverUI() {
    const pop = document.getElementById("apSettingsPopover");
    if (!pop) return;
    const activeModern = prefs.style === "chroma" || prefs.style === "apple";
    pop.querySelectorAll("[data-ap-key]").forEach((btn) => {
      btn.classList.toggle("is-active", prefs[btn.dataset.apKey] === btn.dataset.apVal);
    });
    pop.querySelectorAll(".ap-only-group").forEach((g) => {
      g.style.opacity = activeModern ? "1" : "0.4";
      g.style.pointerEvents = activeModern ? "auto" : "none";
    });
  }

  function mountAmbient() {
    if (!document.body || document.getElementById("lgAmbient")) return;
    const amb = document.createElement("div");
    amb.id = "lgAmbient";
    amb.setAttribute("aria-hidden", "true");
    const activeTab = document.querySelector("#tabs .tab.active")?.dataset?.tab || "image";
    amb.dataset.tab = activeTab;
    document.body.prepend(amb);

    const tabs = document.getElementById("tabs");
    if (tabs && !tabs.__lgBound) {
      tabs.__lgBound = true;
      tabs.addEventListener("click", (e) => {
        const btn = e.target.closest(".tab[data-tab]");
        if (btn) amb.dataset.tab = btn.dataset.tab;
      });
    }
  }

  function buildPopover() {
    let pop = document.getElementById("apSettingsPopover");
    if (pop) return pop;
    pop = document.createElement("div");
    pop.id = "apSettingsPopover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "外观设置");
    pop.innerHTML = `
      <div class="ap-set-head">
        <span class="ap-set-title">外观与动效</span>
        <button type="button" class="ap-set-close" id="apSetClose" aria-label="关闭">✕</button>
      </div>
      <div class="ap-set-group">
        <div class="ap-set-label">界面风格</div>
        <div class="ap-seg">
          <button type="button" data-ap-key="style" data-ap-val="chroma">CHROMA</button>
          <button type="button" data-ap-key="style" data-ap-val="apple">液态玻璃</button>
          <button type="button" data-ap-key="style" data-ap-val="classic">经典渡口</button>
        </div>
      </div>
      <div class="ap-set-group ap-only-group">
        <div class="ap-set-label">明暗模式</div>
        <div class="ap-seg">
          <button type="button" data-ap-key="mode" data-ap-val="light">浅色</button>
          <button type="button" data-ap-key="mode" data-ap-val="dark">深色</button>
          <button type="button" data-ap-key="mode" data-ap-val="auto">跟随系统</button>
        </div>
      </div>
      <div class="ap-set-group ap-only-group">
        <div class="ap-set-label">交互动效</div>
        <div class="ap-seg">
          <button type="button" data-ap-key="motion" data-ap-val="fluid">丝滑微动效</button>
          <button type="button" data-ap-key="motion" data-ap-val="reduced">减弱动态</button>
        </div>
      </div>
    `;
    document.body.appendChild(pop);

    pop.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("[data-ap-key]");
      if (btn) {
        prefs[btn.dataset.apKey] = btn.dataset.apVal;
        applyPrefs();
        return;
      }
      if (e.target.closest("#apSetClose")) pop.classList.remove("is-open");
    });

    syncPopoverUI();
    return pop;
  }

  function mountTrigger() {
    if (document.getElementById("btnAppearanceSettings")) return;
    const header = document.querySelector("header, .topbar");
    const targetParent =
      document.querySelector(".topbar-right, .header-right, header .right") ||
      document.getElementById("btnWarehouse")?.parentElement ||
      header;
    if (!targetParent) return;

    const btn = document.createElement("button");
    btn.id = "btnAppearanceSettings";
    btn.type = "button";
    btn.title = "切换 CHROMA / 液态玻璃 / 经典渡口与明暗模式";
    btn.innerHTML = "<span>⚙</span><span>外观</span>";

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pop = buildPopover();
      const rect = btn.getBoundingClientRect();
      pop.style.top = `${Math.round(rect.bottom + 8)}px`;
      pop.style.right = `${Math.max(12, Math.round(window.innerWidth - rect.right))}px`;
      pop.classList.toggle("is-open");
    });

    targetParent.appendChild(btn);

    document.addEventListener("click", (e) => {
      const pop = document.getElementById("apSettingsPopover");
      if (pop && pop.classList.contains("is-open") && !pop.contains(e.target) && e.target !== btn) {
        pop.classList.remove("is-open");
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") document.getElementById("apSettingsPopover")?.classList.remove("is-open");
    });
  }

  function boot() {
    mountAmbient();
    mountTrigger();
    setTimeout(() => {
      mountAmbient();
      mountTrigger();
    }, 180);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
