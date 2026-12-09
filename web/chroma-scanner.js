(function () {
  if (window.__dukouChromaScannerMounted) return;
  window.__dukouChromaScannerMounted = true;

  /* ---------- 1. 生成一次性的 CHROMA 纸感微颗粒贴图（零帧耗） ---------- */
  function installPaperGrain() {
    try {
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = 96;
      const g = c.getContext("2d");
      const img = g.createImageData(96, 96);
      const d = img.data;
      let seed = 20261205;
      for (let i = 0; i < d.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const v = (seed >>> 24) & 255;
        const lum = v > 128 ? 255 : 17;
        d[i] = lum;
        d[i + 1] = lum;
        d[i + 2] = lum;
        d[i + 3] = (v & 7) + 4; // 极轻微颗粒 alpha ≈ 0.02–0.043
      }
      g.putImageData(img, 0, 0);
      document.documentElement.style.setProperty("--ch-noise-url", `url(${c.toDataURL("image/png")})`);
    } catch (_) {}
  }

  /* ---------- 2. 五组渡口真实链路对比卡数据 ---------- */
  const CARDS = [
    {
      badgeLeft: "−¥480 外包设计费",
      badgeRight: "SEEDREAM 5.0 · 1242×1739",
      rawStamp: "RAW_IMG · 手机随手拍",
      rawHead: ["IMG_0412.JPG", "UNRETOUCHED"],
      rawImg: "./hero-assets/raw-earbuds.jpg",
      rawPrompt: "「发 Shopee 新加坡站，帮我出英文高定详情页，突出无线佩戴与全球现货」",
      rawLines: [
        "// 光线杂乱 · 木纹桌面反光 · 闭盖单视角",
        "// 缺少英文标题、核心卖点图标与留白版式",
        "platform: shopee_sg  |  target_lang: en"
      ],
      outBadge: "DETAIL · 6 屏成套",
      outImg: "./hero-assets/out-earbuds-detail.jpg",
      outKicker: "01 / COMMERCIAL DETAIL",
      outTitle: "一张桌面照，直出高定英文详情页",
      outPoints: [
        "自动提取卖点并排版无乱码英文标题",
        "100% 锁定原产品珠光蓝材质与 Logo 位置",
        "6 屏叙事（认知→卖点→细节→场景）一次落仓"
      ],
      outChips: ["1242×1739", "¥0.30 / 张", "支持拖拽排屏序"]
    },
    {
      badgeLeft: "56s 三路并发出图",
      badgeRight: "DUAL_ASSET_LOCK · 主体零漂移",
      rawStamp: "SINGLE_REF · 闭盖原图",
      rawHead: ["SOURCE_LOCK", "1 FILE ONLY"],
      rawImg: "./hero-assets/raw-earbuds.jpg",
      rawPrompt: "「做一套纯净白底商业棚拍主图，保持盒体倒角与充电仓光泽一致」",
      rawLines: [
        "// 传统修图需人工钢笔抠图 + 重绘高光阴影",
        "// 普通生图易篡改耳机造型或拼错品牌字母",
        "mode: main_image  |  concurrency: 3x"
      ],
      outBadge: "STUDIO · 影棚主图",
      outImg: "./hero-assets/out-earbuds-studio.jpg",
      outKicker: "02 / ASSET LOCKING",
      outTitle: "双资产锁定，告别 AI 货不对板",
      outPoints: [
        "45° 柔光棚拍质感 + 真实接触面自然投影",
        "多参考图首图锚定，正面指示灯与铰链绝不互换",
        "自动适配淘宝 800² / Shopee / TikTok 规格"
      ],
      outChips: ["白底主图", "多视角复用", "6s 软删可撤销"]
    },
    {
      badgeLeft: "手持随拍 → 详情页",
      badgeRight: "SUBJECT_LOCK · 主体零漂移",
      rawStamp: "RAW_IMG · 手持开盖实拍",
      rawHead: ["SKU_EARBUDS", "NO COPY"],
      rawImg: "./hero-assets/raw-earbuds-hand.jpg",
      rawPrompt: "「新建商品：黑色头戴式蓝牙耳机，40 小时续航、主动降噪、236g 轻量」",
      rawLines: [
        "// 只有工厂样品图，没有美工排字与文化配色",
        "// 多站点铺货需反复裁切不同长宽比",
        "market: us / jp / sa  |  spec: v2_director"
      ],
      outBadge: "DETAIL · 详情首屏",
      outImg: "./hero-assets/out-earbuds-detail-2.jpg",
      outKicker: "03 / TWO-STAGE DIRECTOR",
      outTitle: "两阶段视觉导演，先定调再出图",
      outPoints: [
        "先做商业定位与色板分析，确认后再跑生图",
        "不同目标市场（欧美 / 日本 / 中东）自动切换构图",
        "内置 Mock 秒级合成模式，断网路演照样跑通"
      ],
      outChips: ["主视觉色板", "文化适配", "额度护栏防刷爆"]
    },
    {
      badgeLeft: "5.2s 拆解外贸询盘暗坑",
      badgeRight: "DEEPSEEK V3 · 4 语种报价回信",
      rawStamp: "INQUIRY_RAW · 买家来信",
      rawHead: ["FROM: BUYER_VN", "FOB / NET 60"],
      rawSynth: {
        tag: "RAW EMAIL // HO CHI MINH",
        body: "Hi, we need 500 pcs solid elm dining tables shipped to Ho Chi Minh City. Please quote best FOB price. Can we do Net 60 days after B/L? Need fast delivery.",
        foot: "⚠ 未核验木制品熏蒸认证 · 未明确海运保费口径"
      },
      rawPrompt: "「买家发来越南胡志明 500 张实木餐桌询盘，要求 FOB 与 Net 60 账期，帮我审风险并写回信」",
      rawLines: [
        "// 隐藏实木出口熏蒸证归属争议与 Net 60 坏账隐患",
        "// 人工逐语种翻译报价单耗时易漏条款",
        "mode: inquiry_radar  |  langs: en / th / vi / zh"
      ],
      outBadge: "RADAR · 风控拦截",
      outSynth: {
        tag: "RISK RADAR + 4-LANG REPLY",
        risks: [
          "⚠ 实木出口越南须确认熏蒸/热处理证归属",
          "⚠ FOB 不含海运与保险，回信需并列 CIF 口径",
          "⚠ 首次合作慎接 Net 60，建议 30% T/T 定金"
        ],
        tiers: "200件 $88  |  500件 $84  |  1000件 $80",
        langs: "EN · TH · VI · ZH 四语回信已就绪"
      },
      outKicker: "04 / INQUIRY & GEO",
      outTitle: "贴一封询盘，标出风险并写好四语回信",
      outPoints: [
        "自动抽取目的港、贸易术语、认证要求五大要素",
        "生成阶梯价骨架 + 中/英/泰/越四语得体回信",
        "同步产出买家问题库、事实锚点与 L1–L6 关键词"
      ],
      outChips: ["≈ ¥0.005 / 条", "风控护栏", "GEO 事实锚点"]
    },
    {
      badgeLeft: "8 语种口播配音 + 分币种净利",
      badgeRight: "COSYVOICE TTS · MULTI-CURRENCY",
      rawStamp: "VOICE & LEDGER · 杂项收尾",
      rawHead: ["RAW_AUDIO + COST", "UNSORTED"],
      rawSynth: {
        tag: "CN_VOICEOVER + RAW NOTES",
        body: "口播原声：「这张老榆木桌面厚四厘米，整板直拼无贴皮…」\n记账便签：首单收 $128.50，国际运费 ¥30，投流广告 $12",
        foot: "// 缺外语配音成片 · 多币种混记算不清真实毛利"
      },
      rawPrompt: "「把这段中文实拍口播翻成多国配音成片，再把今天美金首单与人民币运费分开记清利润」",
      rawLines: [
        "// 补充语境 Hint 防止专业工艺词被直译误译",
        "// 自动按币种拆分汇总，不把 USD 与 CNY 混加",
        "mode: video_dub + ledger  |  storage: atomic_json"
      ],
      outBadge: "DUB & LEDGER · 闭环",
      outSynth: {
        tag: "8-LANG DUBBING + PROFIT",
        wave: [32, 68, 92, 54, 84, 40, 96, 62, 76, 44, 88, 52, 70, 36],
        tiers: "SRT 字幕 + AI 配音成片（英/日/韩/泰/越/俄/葡）",
        langs: "USD 净利 +$116.50  ·  CNY 成本 −¥30.00"
      },
      outKicker: "05 / SOLO OPERATING LOOP",
      outTitle: "视频配音与多币种账本，一人成军",
      outPoints: [
        "中文口播转写翻译 + .SRT 下载 + 原画面配音合成",
        "支持补充语境说明（Hint），避免专业词生硬直译",
        "账本按币种独立核算收入、运费、广告与净利润"
      ],
      outChips: ["8 语种配音", ".SRT 导出", "原子落盘零依赖"]
    }
  ];

  function renderRawMedia(c) {
    if (c.rawImg) {
      return `
        <div class="dk-raw-media">
          <img class="dk-media-bg" src="${c.rawImg}" alt="" aria-hidden="true" draggable="false">
          <img class="dk-media-fg" src="${c.rawImg}" alt="" draggable="false">
          <span class="dk-raw-stamp">${c.rawStamp}</span>
        </div>`;
    }
    return `
      <div class="dk-raw-media">
        <div class="dk-synth-box dk-synth-raw">
          <div style="font-weight:600;opacity:0.65">${c.rawSynth.tag}</div>
          <div style="font-family:var(--sh-font-ui);font-size:12.5px;line-height:1.55;white-space:pre-line">${c.rawSynth.body}</div>
          <div style="color:var(--sh-orange-ink);font-size:10.5px">${c.rawSynth.foot}</div>
        </div>
      </div>`;
  }

  function renderOutMedia(c) {
    if (c.outImg) {
      return `
        <div class="dk-out-media">
          <img class="dk-media-bg" src="${c.outImg}" alt="" aria-hidden="true" draggable="false">
          <img class="dk-media-fg" src="${c.outImg}" alt="" draggable="false">
          <span class="dk-out-badge">${c.outBadge}</span>
        </div>`;
    }
    const mid = c.outSynth.wave
      ? `<div class="dk-wave-bars">${c.outSynth.wave.map((h) => `<i style="height:${h}%"></i>`).join("")}</div>`
      : `<div style="display:flex;flex-direction:column;gap:5px;font-family:var(--sh-font-ui);font-size:11.5px;color:#ffb494">${c.outSynth.risks.map((r) => `<div>${r}</div>`).join("")}</div>`;
    return `
      <div class="dk-out-media">
        <div class="dk-synth-box dk-synth-out">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="color:#ff854d;font-weight:600">${c.outSynth.tag}</span>
            <span style="color:#4ade80">● LIVE</span>
          </div>
          ${mid}
          <div style="border-top:1px solid rgba(255,255,255,0.12);padding-top:8px">
            <div style="color:#ffffff;font-weight:600;margin-bottom:3px">${c.outSynth.tiers}</div>
            <div style="color:#9ca3af;font-size:10.5px">${c.outSynth.langs}</div>
          </div>
        </div>
      </div>`;
  }

  /* ---------- 3. 32-bit 确定性整数哈希（卡片局部抖动粒子用） ---------- */
  function hash32(a, b, c) {
    let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  const PARTICLE_COLORS = [
    "#FFF3E6",
    "#FFD9B5",
    "#FFB06A",
    "#FF8A3D",
    "#FF6B2C",
    "#ED5A14",
    "#D9430F"
  ];

  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  /* ---------- 4. 挂载首屏 DOM 与动画循环 ---------- */
  function buildHero() {
    if (document.getElementById("dukouHeroIntro")) return;

    const params = new URLSearchParams(location.search);
    const startHidden = params.get("app") === "1";

    const root = document.createElement("section");
    root.id = "dukouHeroIntro";
    if (startHidden) root.classList.add("is-hidden");
    root.setAttribute("aria-label", "渡口项目动态介绍首屏");

    const rawCardsHtml = CARDS.map(
      (c) => `
      <article class="dk-twin dk-twin-raw">
        ${renderRawMedia(c)}
      </article>`
    ).join("");

    const outCardsHtml = CARDS.map(
      (c) => `
      <article class="dk-twin dk-twin-out">
        ${renderOutMedia(c)}
      </article>`
    ).join("");

    root.innerHTML = `
      <nav class="dk-hero-nav">
        <div class="dk-hero-brand">
          <img class="dk-hero-dot" src="/brand/dukou-icon-192.png" alt="渡口">
          <span>DUKOU · 渡口</span>
          <span class="dk-hero-tag">HACKATHON S3 · AI × 出海</span>
        </div>
        <div class="dk-hero-links">
          <button type="button" data-jump-tab="image"><span>01</span>商品套图</button>
          <button type="button" data-jump-tab="video"><span>02</span>视频配音</button>
          <button type="button" data-jump-tab="inquiry"><span>03</span>询盘风控</button>
          <button type="button" data-jump-tab="ledger"><span>04</span>多币种账本</button>
        </div>
        <div class="dk-hero-actions">
          <button type="button" class="dk-pill-btn dk-pill-dark" data-enter-workbench>进入工作台 →</button>
        </div>
      </nav>

      <div class="dk-hero-head">
        <div>
          <div class="dk-eyebrow">V1.2 ENGINE LIVE · SOLO CROSS-BORDER WORKBENCH</div>
          <h2 class="dk-hero-title">
            拍一张原图，
            <em>剩下的交给渡口。</em>
          </h2>
        </div>
        <div class="dk-hero-right">
          <p class="dk-hero-desc">
            一个人做跨境电商，最缺的不是货，是一支团队。渡口把商业视觉导演、多平台套图、买家询盘风控、口播配音与分币种利润账本收进同一个对话框——零第三方依赖，克隆即跑。
          </p>
          <div class="dk-hero-cta-row">
            <button type="button" class="dk-pill-btn dk-pill-hot" data-enter-workbench>立即开始使用 →</button>
            <a class="dk-pill-btn dk-pill-vote" id="btnHeroVote" href="https://www.zhihu.com/hackathon/project/120208?activity_code=zhihu_hackathon_2026_p3" target="_blank" rel="noopener noreferrer">
              <span class="dk-vote-ic" aria-hidden="true">▲</span>
              <span>为渡口投票点赞 ↗</span>
            </a>
            <span class="dk-drag-hint">↔ 左右拖拽光束传送带对比原图与成品</span>
          </div>
          <div class="dk-telemetry">
            <div>
              <div class="dk-tm-label">RENDER LATENCY</div>
              <div class="dk-tm-val">56<small>s / 3张并发</small></div>
            </div>
            <div>
              <div class="dk-tm-label">UNIT PACK COST</div>
              <div class="dk-tm-val">¥4.5<small>/ 全套图文</small></div>
            </div>
            <div>
              <div class="dk-tm-label">SYSTEM STATUS</div>
              <div class="dk-tm-val is-optimal">Optimal<small>· 0 DEPS</small></div>
            </div>
          </div>
        </div>
      </div>

      <div class="dk-stage-wrap">
        <div class="dk-belt" id="dkScannerBelt">
          <div class="dk-scan-badge">
            <div class="dk-scan-pill">
              <span class="s-left" id="dkBadgeLeft">${CARDS[0].badgeLeft}</span>
              <span class="s-right" id="dkBadgeRight">${CARDS[0].badgeRight}</span>
            </div>
          </div>
          <div class="dk-layer-out" id="dkLayerOut">${outCardsHtml}</div>
          <div class="dk-layer-raw" id="dkLayerRaw">${rawCardsHtml}</div>
          <canvas class="dk-fx" id="dkScannerFx"></canvas>
          <div class="dk-scan" aria-hidden="true"><i></i><b></b></div>
        </div>
      </div>

      <div class="dk-hero-foot">
        <span>DUKOU WORKBENCH // NODE.JS NATIVE · MIT OPEN SOURCE</span>
        <button type="button" data-enter-workbench>↓ 点击或向下滚动进入工作台</button>
      </div>
    `;

    document.body.prepend(root);

    const belt = document.getElementById("dkScannerBelt");
    const rawEls = Array.from(document.querySelectorAll("#dkLayerRaw .dk-twin-raw"));
    const outEls = Array.from(document.querySelectorAll("#dkLayerOut .dk-twin-out"));
    const badgeL = document.getElementById("dkBadgeLeft");
    const badgeR = document.getElementById("dkBadgeRight");
    const fx = document.getElementById("dkScannerFx");
    const ctx = fx.getContext("2d");

    let W = window.innerWidth;
    let beltH = belt.clientHeight || 380;
    let cw = rawEls[0]?.offsetWidth || 520;
    let ch = rawEls[0]?.offsetHeight || 320;
    let gap = 48;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function measure() {
      W = window.innerWidth;
      beltH = belt.clientHeight || 380;
      cw = rawEls[0]?.offsetWidth || Math.min(640, Math.max(340, W * 0.44));
      ch = rawEls[0]?.offsetHeight || 320;
      gap = Math.min(64, Math.max(28, W * 0.042));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      fx.width = Math.max(1, Math.round(W * dpr));
      fx.height = Math.max(1, Math.round(beltH * dpr));
    }

    let off = W * 0.5 - 0.54 * cw;
    let vel = 0;
    let hover = 0;
    let isHovered = false;
    let dragging = false;
    let lastX = 0;
    let lastMoveT = 0;
    let rafId = 0;
    let lastT = 0;
    let activeIdx = -1;
    const sparks = [];

    function isReducedMotion() {
      return (
        document.documentElement.dataset.uiMotion === "reduced" ||
        (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      );
    }

    function drawParticles(nowSec, dt, Lx, activeCuts) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, beltH);

      if (!activeCuts.length) return;
      const cardTop = 48;
      const reduced = isReducedMotion();

      for (const item of activeCuts) {
        const { x, cut } = item;
        const rightRemain = Math.max(0, x + cw - Lx);
        if (rightRemain <= 1) continue;

        // 1. 光束右侧柔光雾
        const hazeW = Math.min(140, rightRemain);
        const grad = ctx.createLinearGradient(Lx, 0, Lx + hazeW, 0);
        grad.addColorStop(0, "rgba(237, 90, 20, 0.36)");
        grad.addColorStop(1, "rgba(237, 90, 20, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(Lx, cardTop, hazeW, ch);

        if (reduced) continue;

        // 2. 卡片局部网格粒子溶解（随卡片移动 + 9Hz 闪烁）
        const R = Math.min(0.28 * cw, rightRemain);
        const gxStart = Math.max(0, Math.floor(cut / 4));
        const gxEnd = Math.min(Math.floor(cw / 4), Math.ceil((cut + R) / 4));
        const rows = Math.floor(ch / 5);
        const tick = Math.floor(nowSec * 9) + 97;

        for (let gx = gxStart; gx < gxEnd; gx++) {
          const px = x + gx * 4;
          const dist = px - Lx;
          if (dist < 0 || dist > R) continue;
          const pBase = Math.pow(1 - dist / R, 1.75);

          for (let row = -3; row < rows + 3; row++) {
            const inside = row >= 0 && row < rows;
            const prob = pBase * (inside ? 0.68 : 0.12);
            const h1 = hash32(gx, row, 17);
            if (h1 > prob) continue;
            if (hash32(gx, row, tick) < 0.22) continue;

            const h2 = hash32(gx, row, 53);
            const sz = 1.1 + h2 * 1.8;
            const py = cardTop + row * 5 + (h2 - 0.5) * 1.4;
            const colorIdx =
              dist < 10
                ? Math.floor(h2 * 3)
                : Math.min(PARTICLE_COLORS.length - 1, 2 + Math.floor(h2 * 5));
            ctx.fillStyle = PARTICLE_COLORS[colorIdx];
            ctx.fillRect(px, py, sz, sz);
          }
        }

        // 3. 自由飞散火星
        for (let s = 0; s < 2; s++) {
          if (Math.random() < 0.62 && sparks.length < 70) {
            sparks.push({
              x: Lx + Math.random() * 24,
              y: cardTop + Math.random() * ch,
              vx: -36 + Math.random() * 58 + vel * 0.35,
              vy: (Math.random() - 0.5) * 44,
              size: 1 + Math.random() * 2.1,
              life: 0.35 + Math.random() * 0.65,
              color: PARTICLE_COLORS[Math.floor(Math.random() * 5)]
            });
          }
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life -= dt;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        ctx.globalAlpha = Math.min(1, sp.life * 2.2);
        ctx.fillStyle = sp.color;
        ctx.fillRect(sp.x, sp.y, sp.size, sp.size);
      }
      ctx.globalAlpha = 1;
    }

    function frame(ts) {
      if (root.classList.contains("is-hidden")) {
        rafId = 0;
        return;
      }
      const nowSec = ts * 0.001;
      const dt = lastT ? Math.min(0.05, (ts - lastT) * 0.001) : 0.016;
      lastT = ts;

      const targetHover = isHovered ? 1 : 0;
      hover += (targetHover - hover) * Math.min(1, dt * 4.5);

      if (!dragging) {
        const baseAuto = isReducedMotion() ? 0 : -0.062 * W;
        const targetVel = baseAuto * (1 - 0.65 * hover);
        vel += (targetVel - vel) * (1 - Math.exp(-2.4 * dt));
        off += vel * dt;
      }

      const span = cw + gap;
      const period = span * CARDS.length;
      const Lx = W * 0.5;
      const activeCuts = [];
      let crossingIdx = -1;

      for (let i = 0; i < CARDS.length; i++) {
        const x = mod(off + i * span + span, period) - span;
        const cut = Math.max(0, Math.min(cw, Lx - x));
        const tx = `translate3d(${x.toFixed(1)}px, 0, 0)`;

        const rawEl = rawEls[i];
        const outEl = outEls[i];

        rawEl.style.transform = tx;
        outEl.style.transform = tx;

        if (cut <= 0.5) {
          // 完全在光束右侧：只显示原始输入卡
          rawEl.style.visibility = "visible";
          rawEl.style.clipPath = "none";
          rawEl.style.webkitMaskImage = "none";
          rawEl.style.maskImage = "none";
          outEl.style.visibility = "hidden";
        } else if (cut >= cw - 0.5) {
          // 完全穿过光束到左侧：只显示渡口成品卡
          rawEl.style.visibility = "hidden";
          outEl.style.visibility = "visible";
          outEl.style.clipPath = "none";
        } else {
          // 正在穿过光束：左右实时裁切 + 26px 边缘柔化溶解
          crossingIdx = i;
          activeCuts.push({ x, cut });
          const cPx = cut.toFixed(1);
          const remPx = (cw - cut).toFixed(1);

          rawEl.style.visibility = "visible";
          rawEl.style.clipPath = `inset(0 0 0 ${cPx}px round 0 20px 20px 0)`;
          const fadeMask = `linear-gradient(90deg, transparent ${cPx}px, #000 ${(cut + 26).toFixed(1)}px)`;
          rawEl.style.webkitMaskImage = fadeMask;
          rawEl.style.maskImage = fadeMask;

          outEl.style.visibility = "visible";
          outEl.style.clipPath = `inset(0 ${remPx}px 0 0 round 20px 0 0 20px)`;
        }
      }

      if (crossingIdx !== -1 && crossingIdx !== activeIdx) {
        activeIdx = crossingIdx;
        badgeL.textContent = CARDS[crossingIdx].badgeLeft;
        badgeR.textContent = CARDS[crossingIdx].badgeRight;
      }

      drawParticles(nowSec, dt, Lx, activeCuts);
      rafId = requestAnimationFrame(frame);
    }

    function startLoop() {
      if (!rafId && !root.classList.contains("is-hidden")) {
        measure();
        lastT = 0;
        rafId = requestAnimationFrame(frame);
      }
    }

    function enterWorkbench(targetTab) {
      if (root.classList.contains("is-hidden") || root.classList.contains("is-leaving")) return;
      root.classList.add("is-leaving");
      if (targetTab === "inquiry") {
        document.querySelector('.tab[data-tab="image"]')?.click();
        const inqBtn = document.getElementById("btnInquiryMode");
        if (inqBtn && !inqBtn.classList.contains("is-active")) inqBtn.click();
      } else if (targetTab) {
        document.querySelector(`.tab[data-tab="${targetTab}"]`)?.click();
      }
      setTimeout(() => {
        root.classList.add("is-hidden");
        root.classList.remove("is-leaving");
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }, 240);
    }

    function openHero() {
      root.classList.remove("is-hidden", "is-leaving");
      startLoop();
    }

    window.__dukouShowHero = openHero;
    window.__dukouEnterWorkbench = enterWorkbench;

    /* 交互绑定：悬停减速、指针拖拽、滚轮搓动/下滑进入工作台 */
    belt.addEventListener("pointerenter", () => { isHovered = true; });
    belt.addEventListener("pointerleave", () => { isHovered = false; });

    belt.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastMoveT = performance.now();
      vel = 0;
      belt.classList.add("is-dragging");
      try { belt.setPointerCapture(e.pointerId); } catch (_) {}
    });

    belt.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - lastX;
      const dtMs = Math.max(8, now - lastMoveT);
      off += dx;
      vel = (dx / dtMs) * 1000 * 0.75 + vel * 0.25;
      lastX = e.clientX;
      lastMoveT = now;
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      belt.classList.remove("is-dragging");
    };
    belt.addEventListener("pointerup", endDrag);
    belt.addEventListener("pointercancel", endDrag);

    root.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          e.preventDefault();
          vel -= e.deltaX * 5.5;
        } else if (e.deltaY > 58 && !dragging) {
          enterWorkbench();
        }
      },
      { passive: false }
    );

    root.querySelectorAll("[data-enter-workbench]").forEach((btn) => {
      btn.addEventListener("click", () => enterWorkbench());
    });
    root.querySelectorAll("[data-jump-tab]").forEach((btn) => {
      btn.addEventListener("click", () => enterWorkbench(btn.dataset.jumpTab));
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !root.classList.contains("is-hidden")) {
        enterWorkbench();
      }
    });

    window.addEventListener("resize", () => {
      if (!root.classList.contains("is-hidden")) measure();
    });

    if (!startHidden) {
      requestAnimationFrame(() => {
        measure();
        off = W * 0.5 - 0.54 * cw;
        startLoop();
      });
    }
  }

  function mountTopbarTrigger() {
    if (document.getElementById("btnShowHero")) return;
    const right =
      document.querySelector(".topbar-right") ||
      document.getElementById("btnWarehouse")?.parentElement;
    if (!right) return;

    const btn = document.createElement("button");
    btn.id = "btnShowHero";
    btn.type = "button";
    btn.className = "btn-warehouse";
    btn.title = "打开渡口动态介绍首屏";
    btn.innerHTML = "<span>✦</span><span>首屏</span>";
    btn.addEventListener("click", () => {
      if (window.__dukouShowHero) window.__dukouShowHero();
    });
    right.insertBefore(btn, right.firstChild);

    const brand = document.querySelector(".topbar .brand");
    if (brand && !brand.__heroBound) {
      brand.__heroBound = true;
      brand.style.cursor = "pointer";
      brand.title = "返回渡口动态介绍首屏";
      brand.addEventListener("click", () => {
        if (window.__dukouShowHero) window.__dukouShowHero();
      });
    }
  }

  function boot() {
    installPaperGrain();
    buildHero();
    mountTopbarTrigger();
    setTimeout(mountTopbarTrigger, 200);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
