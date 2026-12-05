(function () {
  if (window.__dukouModelSelectorMounted) return;
  window.__dukouModelSelectorMounted = true;

  const STORAGE_KEY = "dukou_model_selector_v1";
  const cfg = { imageModel: "", skipPrepare: true };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (typeof saved.imageModel === "string") cfg.imageModel = saved.imageModel;
    if (typeof saved.skipPrepare === "boolean") cfg.skipPrepare = saved.skipPrepare;
  } catch (_) {}

  window.__dukouCostSaver = cfg;
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  // 自动向生图类 POST /api/jobs 注入所选模型与省图开关
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      const url = typeof input === "string" ? input : input?.url || "";
      const method = (init?.method || "GET").toUpperCase();
      if (method === "POST" && /\/api\/jobs(\?|$)/.test(url) && typeof init?.body === "string") {
        const body = JSON.parse(init.body);
        if (body && ["image", "visual", "detail", "prepare"].includes(body.type)) {
          body.params = Object.assign({}, body.params, {
            imageModel: cfg.imageModel || undefined,
            skipPrepare: cfg.skipPrepare
          });
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      }
    } catch (_) {}
    return origFetch(input, init);
  };

  function injectStyles() {
    if (document.getElementById("dukou-model-sel-style")) return;
    const style = document.createElement("style");
    style.id = "dukou-model-sel-style";
    style.textContent = `
      #dukouModelSel {
        height: 32px;
        max-width: 152px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: #1c1917;
        color: #f5f5f4;
        font-size: 12px;
        cursor: pointer;
        outline: none;
        flex-shrink: 0;
      }
      #dukouModelSel:hover, #dukouModelSel:focus {
        border-color: #facc15;
        color: #fef08a;
      }
      #btnSkipPrepare {
        display: inline-flex;
        align-items: center;
        height: 32px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.04);
        color: #a8a29e;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        transition: all 0.15s ease;
      }
      #btnSkipPrepare.is-on {
        background: rgba(34, 197, 94, 0.16);
        border-color: rgba(74, 222, 128, 0.55);
        color: #86efac;
      }
      #btnSkipPrepare:hover { border-color: #facc15; }
    `;
    document.head.appendChild(style);
  }

  async function loadModels(sel) {
    try {
      const res = await origFetch("/api/meta");
      const meta = await res.json().catch(() => ({}));
      const list = Array.isArray(meta.imageModels) && meta.imageModels.length
        ? meta.imageModels
        : [{ id: "", label: "默认出图模型" }];

      sel.innerHTML = list
        .map((m) => `<option value="${String(m.id || "").replace(/"/g, "&quot;")}">${String(m.label || m.id).replace(/</g, "&lt;")}</option>`)
        .join("");

      const exists = list.some((m) => m.id === cfg.imageModel);
      if (exists) {
        sel.value = cfg.imageModel;
      } else {
        cfg.imageModel = list[0].id || "";
        sel.value = cfg.imageModel;
        save();
      }
    } catch (_) {
      sel.innerHTML = `<option value="">默认出图模型</option>`;
    }
  }

  function syncInquiryFold() {
    const hide = !!window.__dukouInquiryMode;
    const sel = document.getElementById("dukouModelSel");
    const btn = document.getElementById("btnSkipPrepare");
    if (sel) sel.style.display = hide ? "none" : "";
    if (btn) btn.style.display = hide ? "none" : "";
  }

  function mount() {
    const ask = document.getElementById("ask");
    if (!ask || !ask.parentElement || document.getElementById("dukouModelSel")) return;

    injectStyles();
    const bar = ask.parentElement;

    const sel = document.createElement("select");
    sel.id = "dukouModelSel";
    sel.title = "选择本次生图使用的出图模型（在 .env 配置 IMAGE_MODEL_PRESETS 可自定义列表）";
    sel.innerHTML = `<option value="">加载模型…</option>`;
    sel.addEventListener("change", () => {
      cfg.imageModel = sel.value;
      save();
    });

    const btnSkip = document.createElement("button");
    btnSkip.id = "btnSkipPrepare";
    btnSkip.type = "button";
    const renderSkip = () => {
      btnSkip.classList.toggle("is-on", cfg.skipPrepare);
      btnSkip.textContent = cfg.skipPrepare ? "⚡ 省图" : "精修";
      btnSkip.title = cfg.skipPrepare
        ? "省图直出已开启：跳过新品 2 张基底精修，直接用原图生图（点击切回完整精修）"
        : "完整精修模式：新品首次先生成 2 张锁形基底图（点击切回省图直出）";
    };
    btnSkip.addEventListener("click", () => {
      cfg.skipPrepare = !cfg.skipPrepare;
      save();
      renderSkip();
    });
    renderSkip();

    const insertBeforeEl = document.getElementById("btnInquiryMode") || ask;
    bar.insertBefore(sel, insertBeforeEl);
    bar.insertBefore(btnSkip, insertBeforeEl);

    loadModels(sel);
    syncInquiryFold();
  }

  // 与询盘模式联动折叠/展开
  document.addEventListener("click", (e) => {
    if (e.target.closest("#btnInquiryMode, .tile, [data-template]")) {
      setTimeout(syncInquiryFold, 20);
    }
  });

  function boot() {
    mount();
    setTimeout(mount, 220);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
