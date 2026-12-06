(function () {
  if (window.__dukouGalleryPreviewV2Mounted) return;
  window.__dukouGalleryPreviewV2Mounted = true;

  function esc(s) {
    return String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  }

  function injectStyles() {
    if (document.getElementById("dukou-gallery-preview-style")) return;
    const style = document.createElement("style");
    style.id = "dukou-gallery-preview-style";
    style.textContent = `
      .dukou-user-stack {
        position: relative;
        display: inline-flex;
        align-items: center;
        margin-top: 8px;
        padding: 4px 10px 4px 4px;
        border-radius: 8px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid rgba(255, 255, 255, 0.16);
        cursor: pointer;
        user-select: none;
        transition: transform 0.16s ease, border-color 0.16s ease;
      }
      .dukou-user-stack:hover { border-color: #facc15; transform: translateY(-1px); }
      .dukou-user-stack .stack-thumbs { display: flex; align-items: center; }
      .dukou-user-stack .stack-thumbs img {
        width: 48px; height: 48px; object-fit: cover; border-radius: 6px;
        border: 2px solid #292524; box-shadow: 0 2px 8px rgba(0,0,0,0.35);
        margin-left: -18px; transition: transform 0.18s ease; background: #1c1917;
      }
      .dukou-user-stack .stack-thumbs img:first-child { margin-left: 0; z-index: 3; }
      .dukou-user-stack .stack-thumbs img:nth-child(2) { z-index: 2; transform: rotate(3deg); }
      .dukou-user-stack .stack-thumbs img:nth-child(3) { z-index: 1; transform: rotate(-3deg); }
      .dukou-user-stack:hover .stack-thumbs img:nth-child(2) { transform: translateX(4px) rotate(4deg); }
      .dukou-user-stack:hover .stack-thumbs img:nth-child(3) { transform: translateX(8px) rotate(-4deg); }
      .dukou-user-stack .stack-badge { margin-left: 10px; font-size: 12px; font-weight: 600; color: #fef08a; white-space: nowrap; }

      .shots.dukou-folded-shots {
        position: relative; display: inline-block; width: 220px; height: 220px;
        margin: 12px 14px 10px 4px; cursor: pointer; vertical-align: top;
      }
      .shots.dukou-folded-shots figure {
        position: absolute !important; inset: 0; width: 100% !important; height: 100% !important;
        margin: 0 !important; border-radius: 8px; overflow: hidden;
        border: 2px solid rgba(255,255,255,0.22); background: #1c1917;
        box-shadow: 0 6px 18px rgba(0,0,0,0.42); transition: transform 0.2s ease, border-color 0.2s ease;
      }
      .shots.dukou-folded-shots figure img { width: 100% !important; height: 100% !important; object-fit: cover !important; }
      .shots.dukou-folded-shots figure figcaption {
        position: absolute; left: 0; right: 0; bottom: 0; padding: 4px 8px; font-size: 11px;
        background: linear-gradient(transparent, rgba(0,0,0,0.82)); color: #f5f5f4;
      }
      .shots.dukou-folded-shots figure:nth-child(1) { z-index: 4; transform: rotate(0deg); }
      .shots.dukou-folded-shots figure:nth-child(2) { z-index: 3; transform: translate(8px, 6px) rotate(3.5deg); opacity: 0.92; }
      .shots.dukou-folded-shots figure:nth-child(3) { z-index: 2; transform: translate(14px, 11px) rotate(-3deg); opacity: 0.82; }
      .shots.dukou-folded-shots figure:nth-child(n+4) { z-index: 1; opacity: 0; pointer-events: none; }
      .shots.dukou-folded-shots:hover figure:nth-child(1) { border-color: #facc15; transform: translateY(-2px); }
      .shots.dukou-folded-shots:hover figure:nth-child(2) { transform: translate(14px, 4px) rotate(5deg); }
      .shots.dukou-folded-shots:hover figure:nth-child(3) { transform: translate(20px, 10px) rotate(-4.5deg); }
      .shots.dukou-folded-shots .dukou-shots-pill {
        position: absolute; top: 8px; right: 8px; z-index: 10; padding: 3px 9px; border-radius: 999px;
        background: rgba(12,10,9,0.84); border: 1px solid #facc15; color: #fde047;
        font-size: 12px; font-weight: 600; pointer-events: none; box-shadow: 0 2px 8px rgba(0,0,0,0.45);
      }

      #dukouLightbox {
        position: fixed; inset: 0; z-index: 99999; display: none; flex-direction: column;
        align-items: center; justify-content: center; background: rgba(10,10,10,0.92);
        backdrop-filter: blur(6px); padding: 20px;
      }
      #dukouLightbox.is-open { display: flex; }
      .dukou-lb-top {
        position: absolute; top: 16px; left: 20px; right: 20px;
        display: flex; align-items: center; justify-content: space-between;
        color: #fafaf9; font-size: 14px; z-index: 4;
      }
      .dukou-lb-counter {
        padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,0.1);
        border: 1px solid rgba(255,255,255,0.18); font-weight: 600; color: #fde047;
      }
      .dukou-lb-actions { display: flex; align-items: center; gap: 8px; }
      .dukou-lb-btn {
        height: 34px; padding: 0 12px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.22);
        background: rgba(255,255,255,0.08); color: #fafaf9; font-size: 13px; cursor: pointer;
        text-decoration: none; display: inline-flex; align-items: center; justify-content: center;
        transition: all 0.15s ease;
      }
      .dukou-lb-btn:hover { border-color: #facc15; color: #fde047; background: rgba(250,204,21,0.16); }
      .dukou-lb-btn.is-primary { background: rgba(250,204,21,0.22); border-color: #facc15; color: #fef08a; font-weight: 600; }
      .dukou-lb-stage {
        position: relative; display: flex; align-items: center; justify-content: center;
        width: 100%; max-width: 92vw; height: 68vh;
      }
      .dukou-lb-stage img {
        max-width: 82vw; max-height: 66vh; object-fit: contain; border-radius: 8px;
        box-shadow: 0 12px 40px rgba(0,0,0,0.65); background: #18181b;
      }
      .dukou-lb-nav {
        position: absolute; top: 50%; transform: translateY(-50%); width: 46px; height: 46px;
        border-radius: 999px; border: 1px solid rgba(255,255,255,0.26); background: rgba(24,24,27,0.82);
        color: #fafaf9; font-size: 22px; font-weight: bold; cursor: pointer;
        display: flex; align-items: center; justify-content: center; transition: all 0.16s ease; z-index: 3;
      }
      .dukou-lb-nav:hover { border-color: #facc15; background: #facc15; color: #18181b; transform: translateY(-50%) scale(1.06); }
      .dukou-lb-prev { left: 10px; }
      .dukou-lb-next { right: 10px; }
      .dukou-lb-caption { margin-top: 6px; font-size: 13px; color: #d6d3d1; text-align: center; }
      .dukou-lb-tweak-bar {
        display: none; align-items: center; gap: 8px; margin-top: 10px;
        width: min(680px, 90vw); padding: 8px 10px; border-radius: 8px;
        background: rgba(28,25,23,0.95); border: 1px solid rgba(250,204,21,0.45);
      }
      .dukou-lb-tweak-bar.is-open { display: flex; }
      .dukou-lb-tweak-bar input {
        flex: 1; height: 34px; padding: 0 10px; border-radius: 6px;
        border: 1px solid rgba(255,255,255,0.18); background: rgba(0,0,0,0.35);
        color: #fafaf9; font-size: 13px; outline: none;
      }
      .dukou-lb-tweak-bar input:focus { border-color: #facc15; }
      .dukou-lb-thumbs {
        display: flex; align-items: center; gap: 8px; margin-top: 10px;
        max-width: 88vw; overflow-x: auto; padding: 4px;
      }
      .dukou-lb-thumbs img {
        width: 48px; height: 48px; object-fit: cover; border-radius: 6px;
        border: 2px solid transparent; opacity: 0.55; cursor: pointer; flex-shrink: 0; transition: all 0.15s ease;
      }
      .dukou-lb-thumbs img.is-current { border-color: #facc15; opacity: 1; transform: scale(1.06); }
    `;
    document.head.appendChild(style);
  }

  let lbItems = [];
  let lbIndex = 0;

  async function resolveCurrentProductId() {
    const prodSel = document.getElementById("prodSel");
    if (prodSel && prodSel.value) return prodSel.value;
    const res = await fetch("/api/products?limit=1");
    const data = await res.json().catch(() => ({}));
    return data?.items?.[0]?.id || "";
  }

  function toRelativeFileUrl(src) {
    try {
      const u = new URL(src, window.location.origin);
      return u.pathname;
    } catch {
      return src;
    }
  }

  async function runImageTweak(baseSrc, tweakPrompt) {
    const prompt = String(tweakPrompt || "").trim();
    if (!prompt) return;
    const chatInner = document.querySelector("#chat .chat-inner") || document.getElementById("chat");
    const scroller = document.getElementById("chat");
    closeLightbox();

    if (chatInner) {
      const userEl = document.createElement("div");
      userEl.className = "msg user";
      userEl.innerHTML = `<div class="bubble"><p style="margin:0 0 6px;">✨ [微调成图] ${esc(prompt)}</p><img class="thumb" src="${esc(baseSrc)}" alt="待微调原图"></div>`;
      chatInner.appendChild(userEl);
    }

    let statusEl = null;
    if (chatInner) {
      const aiEl = document.createElement("div");
      aiEl.className = "msg ai fresh";
      aiEl.innerHTML = `<div class="avatar">渡</div><div class="bubble"><div class="dukou-tweak-status">正在基于当前成图执行局部微调（锁定原产品结构）…</div></div>`;
      chatInner.appendChild(aiEl);
      statusEl = aiEl.querySelector(".dukou-tweak-status");
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }

    try {
      const productId = await resolveCurrentProductId();
      if (!productId) throw new Error("未找到当前商品，请先选择或创建商品");

      const baseImageUrl = toRelativeFileUrl(baseSrc);
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "image",
          productId,
          params: {
            mode: "tweak",
            template: "tweak",
            baseImageUrl,
            prompt,
            count: 1
          }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data?.error?.code === "AUTH_REQUIRED") {
        window.__dukouShowAuthGate?.();
      }
      if (!res.ok || !data.jobId) throw new Error(data?.error?.message || `微调任务创建失败 (${res.status})`);

      for (let i = 0; i < 180; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const jRes = await fetch(`/api/jobs/${data.jobId}`);
        const job = await jRes.json().catch(() => ({}));
        if (!jRes.ok) throw new Error(job?.error?.message || "查询微调进度失败");
        if (statusEl && job.stage) statusEl.textContent = `微调中：${job.stage} (${job.progress || 0}%)`;
        if (job.status === "done") {
          const pRes = await fetch(`/api/products/${productId}`);
          const prod = await pRes.json().catch(() => ({}));
          const ids = job.result?.assets || (job.result?.assetId ? [job.result.assetId] : []);
          const assets = (prod.assets || []).filter((a) => !a.deletedAt && ids.includes(a.id));
          if (!assets.length) throw new Error("微调完成，但未读取到新生成的图片");
          if (statusEl) {
            statusEl.innerHTML = `
              <p style="margin:0 0 8px;">已完成微调（点击图片可继续预览或二次微调）：</p>
              <div class="shots">${assets.map((a) => `<figure><img src="${esc(a.url)}" alt=""><figcaption>微调结果</figcaption></figure>`).join("")}</div>
            `;
          }
          const whCnt = document.getElementById("whCount");
          if (whCnt && Array.isArray(prod.assets)) {
            const imgCount = prod.assets.filter((a) => !a.deletedAt && ["main", "display", "marketing", "mockup", "detail", "sub", "tweak"].includes(a.kind)).length;
            whCnt.textContent = String(imgCount);
          }
          if (scroller) scroller.scrollTop = scroller.scrollHeight;
          return;
        }
        if (job.status === "failed" || job.status === "cancelled") {
          throw new Error(job?.error?.message || "微调任务失败");
        }
      }
      throw new Error("微调任务超时，请稍后在仓库查看");
    } catch (err) {
      if (statusEl) statusEl.innerHTML = `<p class="err" style="margin:0;">微调失败：${esc(err.message || err)}</p>`;
    }
  }

  function ensureLightbox() {
    let lb = document.getElementById("dukouLightbox");
    if (lb) return lb;
    injectStyles();
    lb = document.createElement("div");
    lb.id = "dukouLightbox";
    lb.innerHTML = `
      <div class="dukou-lb-top">
        <span class="dukou-lb-counter" id="dukouLbCounter">1 / 1</span>
        <div class="dukou-lb-actions">
          <button type="button" class="dukou-lb-btn is-primary" id="dukouLbTweakToggle">✨ 微调此图</button>
          <a class="dukou-lb-btn" id="dukouLbOpenRaw" href="#" target="_blank" rel="noopener">新窗口看原图</a>
          <button type="button" class="dukou-lb-btn" id="dukouLbClose">关闭 (ESC)</button>
        </div>
      </div>
      <div class="dukou-lb-stage">
        <button type="button" class="dukou-lb-nav dukou-lb-prev" id="dukouLbPrev" aria-label="上一张">‹</button>
        <img id="dukouLbImg" src="" alt="">
        <button type="button" class="dukou-lb-nav dukou-lb-next" id="dukouLbNext" aria-label="下一张">›</button>
      </div>
      <div class="dukou-lb-caption" id="dukouLbCaption"></div>
      <div class="dukou-lb-tweak-bar" id="dukouLbTweakBar">
        <input id="dukouLbTweakInput" type="text" placeholder="输入微调想法（如：把标题改成华为 FreeBuds、背景换暖色调、去掉右上角小图）…" />
        <button type="button" class="dukou-lb-btn is-primary" id="dukouLbTweakSubmit">立即微调</button>
      </div>
      <div class="dukou-lb-thumbs" id="dukouLbThumbs"></div>
    `;
    document.body.appendChild(lb);

    const prevBtn = lb.querySelector("#dukouLbPrev");
    const nextBtn = lb.querySelector("#dukouLbNext");
    const closeBtn = lb.querySelector("#dukouLbClose");
    const tweakToggle = lb.querySelector("#dukouLbTweakToggle");
    const tweakBar = lb.querySelector("#dukouLbTweakBar");
    const tweakInput = lb.querySelector("#dukouLbTweakInput");
    const tweakSubmit = lb.querySelector("#dukouLbTweakSubmit");

    prevBtn.addEventListener("click", (e) => { e.stopPropagation(); stepLightbox(-1); });
    nextBtn.addEventListener("click", (e) => { e.stopPropagation(); stepLightbox(1); });
    closeBtn.addEventListener("click", closeLightbox);
    tweakToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      tweakBar.classList.toggle("is-open");
      if (tweakBar.classList.contains("is-open")) tweakInput.focus();
    });
    const submitHandler = (e) => {
      e.stopPropagation();
      const cur = lbItems[lbIndex];
      if (!cur) return;
      runImageTweak(cur.src, tweakInput.value);
      tweakInput.value = "";
    };
    tweakSubmit.addEventListener("click", submitHandler);
    tweakInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") submitHandler(e);
      if (e.key === "Escape") closeLightbox();
    });
    lb.addEventListener("click", (e) => {
      if (e.target === lb || e.target.classList.contains("dukou-lb-stage")) closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      if (!lb.classList.contains("is-open")) return;
      if (document.activeElement === tweakInput) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") stepLightbox(-1);
      else if (e.key === "ArrowRight") stepLightbox(1);
    });

    return lb;
  }

  function renderLightbox() {
    const lb = ensureLightbox();
    if (!lbItems.length) return;
    lbIndex = ((lbIndex % lbItems.length) + lbItems.length) % lbItems.length;
    const cur = lbItems[lbIndex];

    lb.querySelector("#dukouLbImg").src = cur.src;
    lb.querySelector("#dukouLbCaption").textContent = cur.caption || "";
    lb.querySelector("#dukouLbCounter").textContent = `${lbIndex + 1} / ${lbItems.length}`;
    lb.querySelector("#dukouLbOpenRaw").href = cur.src;

    const single = lbItems.length <= 1;
    lb.querySelector("#dukouLbPrev").style.display = single ? "none" : "flex";
    lb.querySelector("#dukouLbNext").style.display = single ? "none" : "flex";

    const thumbsBox = lb.querySelector("#dukouLbThumbs");
    thumbsBox.style.display = single ? "none" : "flex";
    thumbsBox.innerHTML = lbItems
      .map((item, idx) => `<img src="${esc(item.src)}" class="${idx === lbIndex ? "is-current" : ""}" data-lb-idx="${idx}" alt="">`)
      .join("");
    thumbsBox.querySelectorAll("img").forEach((img) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        lbIndex = Number(img.dataset.lbIdx) || 0;
        renderLightbox();
      });
    });
  }

  function openLightbox(items, startIndex = 0) {
    if (!items || !items.length) return;
    lbItems = items;
    lbIndex = startIndex;
    const lb = ensureLightbox();
    lb.querySelector("#dukouLbTweakBar")?.classList.remove("is-open");
    lb.classList.add("is-open");
    renderLightbox();
  }

  function stepLightbox(delta) {
    if (lbItems.length <= 1) return;
    lbIndex += delta;
    renderLightbox();
  }

  function closeLightbox() {
    const lb = document.getElementById("dukouLightbox");
    if (lb) lb.classList.remove("is-open");
  }

  function foldChatGalleries() {
    injectStyles();

    document.querySelectorAll("#chat .msg.user .bubble").forEach((bubble) => {
      if (bubble.dataset.dukouFolded) return;
      const thumbs = Array.from(bubble.querySelectorAll("img.thumb"));
      if (thumbs.length <= 1) return;
      bubble.dataset.dukouFolded = "1";

      const items = thumbs.map((img, i) => ({ src: img.src, caption: `参考图 ${i + 1} / ${thumbs.length}` }));
      const stack = document.createElement("div");
      stack.className = "dukou-user-stack";
      stack.title = "点击预览全部参考图（支持左右切换）";
      stack.innerHTML = `
        <div class="stack-thumbs">${items.slice(0, 3).map((it) => `<img src="${esc(it.src)}" alt="">`).join("")}</div>
        <span class="stack-badge">共 ${items.length} 张 · 点击预览</span>
      `;
      stack.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation();
        openLightbox(items, 0);
      });

      const metaLine = bubble.querySelector(".meta-line");
      thumbs.forEach((img) => img.remove());
      if (metaLine) bubble.insertBefore(stack, metaLine);
      else bubble.appendChild(stack);
    });

    document.querySelectorAll("#chat .shots").forEach((shotsEl) => {
      if (shotsEl.dataset.dukouFolded) return;
      const imgs = Array.from(shotsEl.querySelectorAll("img"));
      if (imgs.length <= 1) return;
      shotsEl.dataset.dukouFolded = "1";

      const items = imgs.map((img, i) => ({
        src: img.src,
        caption: img.closest("figure")?.querySelector("figcaption")?.textContent?.trim() || `成图 ${i + 1} / ${imgs.length}`
      }));

      shotsEl.classList.add("dukou-folded-shots");
      const pill = document.createElement("span");
      pill.className = "dukou-shots-pill";
      pill.textContent = `叠放 ${items.length} 张 · 点击预览/微调`;
      shotsEl.appendChild(pill);

      shotsEl.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        openLightbox(items, 0);
      }, true);
    });
  }

  document.addEventListener("click", (e) => {
    const whItem = e.target.closest(".wh-item");
    if (whItem && !document.querySelector("#whBody.picking")) {
      const grid = whItem.closest(".wh-grid");
      const allFigs = grid ? Array.from(grid.querySelectorAll(".wh-item")) : [whItem];
      const items = allFigs.map((fig) => {
        const img = fig.querySelector("img");
        return img ? { src: img.src, caption: fig.querySelector("figcaption")?.textContent?.trim() || "" } : null;
      }).filter(Boolean);
      const startIdx = Math.max(0, allFigs.indexOf(whItem));
      if (items.length) {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        openLightbox(items, startIdx);
        return;
      }
    }

    const chatImg = e.target.closest("#chat .bubble img.thumb, #chat .shots:not(.dukou-folded-shots) img");
    if (chatImg) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      openLightbox([{ src: chatImg.src, caption: chatImg.alt || "点击右上角「✨ 微调此图」可局部修改" }], 0);
    }
  }, true);

  function boot() {
    foldChatGalleries();
    const chat = document.getElementById("chat");
    if (chat) new MutationObserver(() => foldChatGalleries()).observe(chat, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
