// 跨境电商账本与 AI 财务管家（v2.4）
// 规矩：零第三方依赖；保留全部 v2 顶层与 byCurrency 字段，向后 100% 兼容。
import { newId, nowISO } from './jobs.mjs';
import * as providers from './providers.mjs';

export const TYPES = ['income', 'cost', 'duty', 'fee', 'shipping', 'ads', 'refund'];

export const TYPE_LABELS = {
  income: '销售收入',
  cost: '采购成本',
  duty: '海关关税',
  shipping: '国际运费',
  fee: '平台佣金',
  ads: '广告投流',
  refund: '退款售后',
};

// 常见跨境结算币种 → CNY 参考汇率（可通过 ?fx=USD:7.25,EUR:7.9 动态覆盖）
export const DEFAULT_FX_TO_CNY = {
  CNY: 1,
  RMB: 1,
  USD: 7.24,
  EUR: 7.85,
  GBP: 9.15,
  SGD: 5.38,
  THB: 0.21,
  VND: 0.00029,
  JPY: 0.048,
  KRW: 0.0052,
  MYR: 1.62,
  PHP: 0.125,
  IDR: 0.00046,
  BRL: 1.25,
  RUB: 0.075,
  HKD: 0.93,
  AUD: 4.72,
  CAD: 5.18,
};

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

function badRequest(message) {
  const err = new Error(message);
  err.code = 'BAD_REQUEST';
  return err;
}

export function parseFxOverrides(fxParam) {
  const rates = { ...DEFAULT_FX_TO_CNY };
  if (!fxParam) return rates;
  if (typeof fxParam === 'object') {
    for (const [k, v] of Object.entries(fxParam)) {
      const num = Number(v);
      if (k && Number.isFinite(num) && num > 0) rates[String(k).trim().toUpperCase()] = num;
    }
    return rates;
  }
  for (const part of String(fxParam).split(',')) {
    const [k, v] = part.split(':').map((s) => s.trim());
    const num = Number(v);
    if (k && Number.isFinite(num) && num > 0) {
      rates[k.toUpperCase()] = num;
    }
  }
  return rates;
}

export function convertAmount(amount, fromCur, toCur = 'CNY', rates = DEFAULT_FX_TO_CNY) {
  const from = String(fromCur || 'CNY').toUpperCase();
  const to = String(toCur || 'CNY').toUpperCase();
  if (from === to) return Number(amount) || 0;
  const fromRate = rates[from] || 1;
  const toRate = rates[to] || 1;
  return ((Number(amount) || 0) * fromRate) / toRate;
}

function buildEntry(input, fallbackProductId = null, fallbackUserId = null) {
  if (!input || typeof input !== 'object') throw badRequest('entry must be an object');
  const type = String(input.type || '').trim();
  if (!TYPES.includes(type)) {
    throw badRequest(`invalid type: ${type}`);
  }
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw badRequest('amount must be a positive number');
  }
  const currency = String(input.currency || 'CNY').trim().toUpperCase().slice(0, 8) || 'CNY';
  const note = String(input.note || '').trim().slice(0, 300);
  const orderNo = input.orderNo ? String(input.orderNo).trim().slice(0, 64) : '';
  const entry = {
    id: newId('l'),
    userId: input.userId !== undefined ? (input.userId || null) : fallbackUserId,
    productId: input.productId !== undefined ? (input.productId || null) : fallbackProductId,
    type,
    amount: round(amount),
    currency,
    note,
    ...(orderNo ? { orderNo } : {}),
    occurredAt: input.occurredAt ? String(input.occurredAt) : nowISO(),
  };
  return entry;
}

export function add(db, input) {
  const entry = buildEntry(input);
  db.ledger.push(entry);
  return entry;
}

export function addBatch(db, entries, defaultProductId = null, defaultUserId = null) {
  if (!Array.isArray(entries) || !entries.length) {
    throw badRequest('entries must be a non-empty array');
  }
  if (entries.length > 30) {
    throw badRequest('entries cannot exceed 30 items per request');
  }
  const built = entries.map((item) => buildEntry(item, defaultProductId, defaultUserId));
  db.ledger.push(...built);
  return built;
}

export function remove(db, id, userId) {
  const entry = (db.ledger || []).find((e) => e.id === id);
  if (!entry) return null;
  if (userId && entry.userId !== userId) return null;
  entry.deletedAt = nowISO();
  return entry;
}

export function restore(db, id, userId) {
  const entry = (db.ledger || []).find((e) => e.id === id);
  if (!entry) return null;
  if (userId && entry.userId !== userId) return null;
  delete entry.deletedAt;
  return entry;
}

export function activeItems(db, { productId, type, q, userId } = {}) {
  let items = (db.ledger || []).filter((e) => !e.deletedAt);
  if (userId) items = items.filter((e) => e.userId === userId);
  if (productId) items = items.filter((e) => e.productId === productId);
  if (type && TYPES.includes(type)) items = items.filter((e) => e.type === type);
  if (q) {
    const kw = String(q).trim().toLowerCase();
    if (kw) {
      items = items.filter(
        (e) =>
          String(e.note || '').toLowerCase().includes(kw) ||
          String(e.orderNo || '').toLowerCase().includes(kw) ||
          String(e.currency || '').toLowerCase().includes(kw) ||
          String(TYPE_LABELS[e.type] || e.type).toLowerCase().includes(kw),
      );
    }
  }
  return items;
}

export function list(db, { productId, type, q, userId, limit = 50 } = {}) {
  return activeItems(db, { productId, type, q, userId })
    .slice()
    .sort((a, b) => String(b.occurredAt).localeCompare(String(a.occurredAt)))
    .slice(0, limit);
}

/** 单一币种或已折算流水的损益聚合：收入 - 退款 = 净收入；采购+运费+海关税 = 到岸硬成本 */
function reduceMetrics(items, rateConvertFn = null) {
  const agg = { income: 0, cost: 0, duty: 0, shipping: 0, fee: 0, ads: 0, refund: 0 };
  for (const e of items) {
    const val = rateConvertFn ? rateConvertFn(e.amount, e.currency) : e.amount;
    agg[e.type] = (agg[e.type] || 0) + val;
  }
  const grossIncome = round(agg.income);
  const refund = round(agg.refund);
  const income = round(agg.income - agg.refund);
  const breakdown = {
    cost: round(agg.cost),
    shipping: round(agg.shipping),
    duty: round(agg.duty),
    fee: round(agg.fee),
    ads: round(agg.ads),
    refund,
  };
  const landedCost = round(agg.cost + agg.shipping + agg.duty);
  const totalCost = round(agg.cost + agg.shipping + agg.duty + agg.fee + agg.ads);
  const profit = round(income - totalCost);
  const margin = income > 0 ? round((profit / income) * 100) : profit < 0 ? -100 : 0;
  const roi = totalCost > 0 ? round((profit / totalCost) * 100) : 0;
  const pct = (v) => (income > 0 ? round((v / income) * 100) : 0);

  return {
    grossIncome,
    refund,
    income,
    landedCost,
    cost: totalCost,
    profit,
    margin,
    roi,
    breakdown,
    ratios: {
      cost: pct(agg.cost),
      shipping: pct(agg.shipping),
      duty: pct(agg.duty),
      fee: pct(agg.fee),
      ads: pct(agg.ads),
      landedCost: pct(landedCost),
    },
  };
}

function diagnoseProduct(m, count) {
  if (!count) return { tag: '待记账', tagLevel: 'muted' };
  if (m.profit < 0) return { tag: '亏损预警', tagLevel: 'bad' };
  if (m.ratios.duty >= 15) return { tag: `高关税 ${m.ratios.duty}%`, tagLevel: 'warn' };
  if (m.ratios.shipping >= 25) return { tag: `运费偏重 ${m.ratios.shipping}%`, tagLevel: 'warn' };
  if (m.ratios.ads >= 25) return { tag: `投流偏高 ${m.ratios.ads}%`, tagLevel: 'warn' };
  if (m.income > 0 && m.margin >= 28) return { tag: '高毛利主力', tagLevel: 'ok' };
  if (m.income > 0 && m.margin < 12) return { tag: '薄利走量', tagLevel: 'warn' };
  return { tag: '经营正常', tagLevel: 'ok' };
}

/**
 * 汇总：
 *   - 保留 v2 顶层 income/cost/profit/currency + byCurrency[] + mixed
 *   - 新增 converted（统一折算为 baseCurrency 的总盘子与科目结构）
 *   - 新增 byProduct（全店各商品横向复盘对比）
 */
export function summary(db, { productId, userId, baseCurrency = 'CNY', fx } = {}) {
  const base = String(baseCurrency || 'CNY').trim().toUpperCase() || 'CNY';
  const rates = parseFxOverrides(fx);
  const items = activeItems(db, { productId, userId });

  const groups = new Map();
  for (const e of items) {
    const cur = String(e.currency || 'CNY').toUpperCase();
    if (!groups.has(cur)) groups.set(cur, []);
    groups.get(cur).push(e);
  }

  const byCurrency = Array.from(groups.entries())
    .map(([currency, list_]) => ({
      currency,
      count: list_.length,
      ...reduceMetrics(list_),
    }))
    .sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency));

  const primary = byCurrency[0] || { currency: 'CNY', income: 0, cost: 0, profit: 0 };

  const converted = {
    baseCurrency: base,
    count: items.length,
    ...reduceMetrics(items, (amt, cur) => convertAmount(amt, cur, base, rates)),
  };

  // 全店商品复盘对比（无论是否筛选单品，都返回全店商品对比供「经营复盘」视图直接渲染；按当前登录用户隔离）
  const allActive = activeItems(db, { userId });
  const prodBuckets = new Map();
  const visibleProducts = userId
    ? (db.products || []).filter((p) => p.userId === userId)
    : (db.products || []);
  for (const p of visibleProducts) {
    prodBuckets.set(p.id, { product: p, items: [] });
  }
  const unassigned = [];
  for (const e of allActive) {
    if (e.productId && prodBuckets.has(e.productId)) {
      prodBuckets.get(e.productId).items.push(e);
    } else {
      unassigned.push(e);
    }
  }

  const byProduct = Array.from(prodBuckets.values()).map(({ product, items: pItems }) => {
    const m = reduceMetrics(pItems, (amt, cur) => convertAmount(amt, cur, base, rates));
    const diag = diagnoseProduct(m, pItems.length);
    return {
      productId: product.id,
      title: product.title || '未命名商品',
      platform: product.platform || 'shopee',
      market: product.market || '',
      count: pItems.length,
      income: m.income,
      landedCost: m.landedCost,
      duty: m.breakdown.duty,
      shipping: m.breakdown.shipping,
      ads: m.breakdown.ads,
      cost: m.cost,
      profit: m.profit,
      margin: m.margin,
      roi: m.roi,
      ratios: m.ratios,
      ...diag,
    };
  });

  if (unassigned.length) {
    const m = reduceMetrics(unassigned, (amt, cur) => convertAmount(amt, cur, base, rates));
    const diag = diagnoseProduct(m, unassigned.length);
    byProduct.push({
      productId: null,
      title: '公共费用 / 未归属商品',
      platform: 'all',
      market: '',
      count: unassigned.length,
      income: m.income,
      landedCost: m.landedCost,
      duty: m.breakdown.duty,
      shipping: m.breakdown.shipping,
      ads: m.breakdown.ads,
      cost: m.cost,
      profit: m.profit,
      margin: m.margin,
      roi: m.roi,
      ratios: m.ratios,
      ...diag,
    });
  }

  byProduct.sort((a, b) => b.count - a.count || b.profit - a.profit);

  // 只回传当前涉及到的币种 + 核心跨境币种汇率
  const activeCurrencies = new Set(['CNY', 'USD', 'EUR', 'SGD', 'THB', 'JPY', 'GBP', base]);
  for (const x of byCurrency) activeCurrencies.add(x.currency);
  const usedRates = {};
  for (const c of activeCurrencies) {
    if (rates[c]) usedRates[c] = rates[c];
  }

  return {
    income: primary.income,
    cost: primary.cost,
    profit: primary.profit,
    currency: primary.currency,
    byCurrency,
    mixed: byCurrency.length > 1,
    converted,
    byProduct,
    rates: usedRates,
  };
}

/* ---------------- AI 财务管家（DeepSeek + 本地规则引擎双模） ---------------- */

const CURRENCY_PATTERNS = [
  { re: /(美元|美金|刀|usd|us\$|\$)/i, cur: 'USD' },
  { re: /(欧元|欧|eur|€)/i, cur: 'EUR' },
  { re: /(英镑|镑|gbp|£)/i, cur: 'GBP' },
  { re: /(新币|新加坡元|sgd|s\$)/i, cur: 'SGD' },
  { re: /(泰铢|铢|thb|฿)/i, cur: 'THB' },
  { re: /(日元|日币|円|jpy)/i, cur: 'JPY' },
  { re: /(韩元|韩币|krw|₩)/i, cur: 'KRW' },
  { re: /(越南盾|盾|vnd)/i, cur: 'VND' },
  { re: /(马币|林吉特|令吉|myr|rm)/i, cur: 'MYR' },
  { re: /(卢布|rub|₽)/i, cur: 'RUB' },
  { re: /(雷亚尔|brl)/i, cur: 'BRL' },
  { re: /(港币|港元|hkd|hk\$)/i, cur: 'HKD' },
  { re: /(人民币|元|块|cny|rmb|¥|￥)/i, cur: 'CNY' },
];

const TYPE_RULES = [
  { type: 'duty', re: /(海关|关税|清关|报关|税费|进口税|反倾销|vat|duty|tariff|customs)/i, defaultNote: '海关税与清关' },
  { type: 'shipping', re: /(运费|海运|空运|陆运|快递|物流|头程|尾程|派送|美森|以星|货代|dhl|ups|fedex|ems|freight|shipping)/i, defaultNote: '国际物流运费' },
  { type: 'ads', re: /(广告|投流|推广|直通车|达人|带货佣金|买量|曝光|ppc|cpc|ads|tiktok投流|fb广告)/i, defaultNote: '广告投流' },
  { type: 'fee', re: /(平台费|佣金|扣点|手续费|抽成|服务费|仓储费|月租|贴标|fba|commission)/i, defaultNote: '平台佣金与手续费' },
  { type: 'refund', re: /(退款|退货|赔付|拒付|售后|索赔|损耗|丢件|refund)/i, defaultNote: '退款与售后损耗' },
  { type: 'cost', re: /(采购|拿货|进货|出厂|成本|打样|货款|包材|包装|贴牌|代工|cogs)/i, defaultNote: '商品采购成本' },
  { type: 'income', re: /(卖出|售出|出单|首单|回款|收入|进账|成交|入账|销售额|营收|收款|order|sale)/i, defaultNote: '订单销售收入' },
];

/** 从自然语言文本中提取结构化记账草稿（支持一句话拆多笔） */
export function parseNaturalEntries(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  // 如果明显是在问假设问题（如“如果关税涨到 25% 售价定多少”），不误判为入账指令
  if (/(如果|假如|假设|涨到|上调|降到|怎么定|定多少|算一下售价|保本价)/.test(raw) && !/(记一笔|入账|记账|帮我记)/.test(raw)) {
    return [];
  }

  const clauses = raw
    .split(/[，,；;。！!\n]+|(?:以及|还有|另外|外加|加上)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const drafts = [];
  for (const clause of clauses) {
    // 排除纯百分比或件数但没有金额语义的片段
    const cleaned = clause.replace(/\d+(?:\.\d+)?\s*%/g, '');
    const numMatch = cleaned.match(/(?:us\$|hk\$|s\$|rmb|cny|usd|eur|gbp|sgd|thb|jpy|\$|€|£|¥|￥)?\s*(\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
    if (!numMatch) continue;
    const amount = Number(numMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    // 匹配科目：必须命中至少一个财务动作/科目词，避免普通聊天数字误触发
    const rule = TYPE_RULES.find((r) => r.re.test(clause));
    if (!rule) continue;

    let currency = 'CNY';
    for (const cp of CURRENCY_PATTERNS) {
      if (cp.re.test(clause)) {
        currency = cp.cur;
        break;
      }
    }

    // 提炼干净备注
    const note = clause
      .replace(/^(帮我记一下|帮我记|记一笔|记账|入账|刚|今天|昨天)[:：\s]*/g, '')
      .trim()
      .slice(0, 80) || rule.defaultNote;

    drafts.push({
      type: rule.type,
      amount: round(amount),
      currency,
      note,
    });
  }
  return drafts;
}

function buildInsightsFromSummary(sum, scopeTitle) {
  const c = sum.converted;
  const base = c.baseCurrency;
  const insights = [];
  if (!c.count) {
    insights.push({
      level: 'warn',
      title: `${scopeTitle}暂无流水记录`,
      detail: '可以直接在下方对我说「拿货 2800 元，海运 150 刀，海关税 68 刀，首周回款 960 刀」，我会帮你自动拆单入账。',
    });
    return insights;
  }

  if (c.profit < 0) {
    insights.push({
      level: 'bad',
      title: `当前净亏损 ${Math.abs(c.profit).toFixed(2)} ${base}`,
      detail: `到岸硬成本（采购+运费+关税）达 ${c.landedCost.toFixed(2)} ${base}，建议立即核查售价或压缩头程物流与广告消耗。`,
    });
  } else if (c.income > 0) {
    insights.push({
      level: c.margin >= 25 ? 'ok' : 'warn',
      title: `净利率 ${c.margin}% · ROI ${c.roi}%`,
      detail: `净营收 ${c.income.toFixed(2)} ${base}，扣除全部跨境成本后净赚 ${c.profit.toFixed(2)} ${base}。`,
    });
  }

  if (c.breakdown.duty > 0) {
    const r = c.ratios.duty;
    insights.push({
      level: r >= 15 ? 'warn' : 'ok',
      title: `海关关税占比 ${r}%（${c.breakdown.duty.toFixed(2)} ${base}）`,
      detail: r >= 15
        ? '关税占营收比已超 15% 警戒线，建议核对 HS 编码税率、评估 DDP 包税专线或上调终端定价转嫁税负。'
        : '当前海关税负处于可控区间，建议保留报关单号便于后续退税与合规复盘。',
    });
  }

  if (c.breakdown.shipping > 0) {
    const r = c.ratios.shipping;
    insights.push({
      level: r >= 22 ? 'warn' : 'ok',
      title: `国际物流占比 ${r}%（${c.breakdown.shipping.toFixed(2)} ${base}）`,
      detail: r >= 22
        ? '运费吞噬了超过五分之一的营收，建议对比空派与快船渠道，或优化外箱体积重（材积重）。'
        : '物流费率健康，头尾程成本控制良好。',
    });
  }

  return insights.slice(0, 4);
}

function runLocalAssistant(db, { productId, userId, message, baseCurrency = 'CNY', fx }) {
  const sum = summary(db, { productId, userId, baseCurrency, fx });
  const c = sum.converted;
  const base = c.baseCurrency;
  const prod = productId
    ? (db.products || []).find((p) => p.id === productId && (!userId || p.userId === userId))
    : null;
  const scopeTitle = prod ? `「${prod.title}」` : '全店总账';

  // 1. 先检查是否为自然语言拆单记账
  const drafts = parseNaturalEntries(message);
  if (drafts.length > 0) {
    let estOut = 0;
    let estIn = 0;
    for (const d of drafts) {
      const val = convertAmount(d.amount, d.currency, base, sum.rates);
      if (d.type === 'income') estIn += val;
      else estOut += val;
    }
    const lines = drafts.map((d, i) => `${i + 1}. 【${TYPE_LABELS[d.type]}】${d.amount} ${d.currency}（${d.note}）`);
    return {
      reply:
        `已从你的描述中识别出 **${drafts.length} 笔**账目草稿（将归入${scopeTitle}）：\n` +
        lines.join('\n') +
        `\n\n按当前汇率折算合计：${estIn > 0 ? `预计增收 +${round(estIn)} ${base} ` : ''}${estOut > 0 ? `预计支出 -${round(estOut)} ${base}` : ''}。请核对下方凭证卡，点「确认入账」即可写入账本。`,
      draftEntries: drafts,
      insights: [],
    };
  }

  // 2. 关税变动 / 保本定价测算问题
  if (/(涨|上调|下调|如果|假如|模拟|定价|售价|保本|\d+(?:\.\d+)?\s*%)/.test(message)) {
    const pctMatches = [...String(message).matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
    const dutyRate = (pctMatches[0] ?? 15) / 100;
    const targetMargin = (pctMatches[1] ?? 25) / 100;
    const baseHardCost = c.breakdown.cost + c.breakdown.shipping > 0 ? c.breakdown.cost + c.breakdown.shipping : 180;
    const channelRate = c.income > 0 ? Math.min(0.35, (c.breakdown.fee + c.breakdown.ads) / c.income) : 0.15;
    const denom = Math.max(0.08, 1 - dutyRate - channelRate - targetMargin);
    const suggestBase = round(baseHardCost / denom);
    const suggestUSD = round(convertAmount(suggestBase, base, 'USD', sum.rates));
    const breakevenBase = round(baseHardCost / Math.max(0.1, 1 - dutyRate - channelRate));
    const breakevenUSD = round(convertAmount(breakevenBase, base, 'USD', sum.rates));

    return {
      reply:
        `基于${scopeTitle}当前成本结构为你做**关税压力与定价测算**：\n` +
        `· 采购 + 物流硬成本基准：${round(baseHardCost)} ${base}（平台与营销综合费率按 ${round(channelRate * 100)}% 计）\n` +
        `· 若海关税率按 **${round(dutyRate * 100)}%** 核算：\n` +
        `  1) **盈亏平衡保本底价**：${breakevenBase} ${base}（约 **$${breakevenUSD} USD**）\n` +
        `  2) **保住 ${round(targetMargin * 100)}% 净利率建议售价**：**${suggestBase} ${base}**（约 **$${suggestUSD} USD**）\n` +
        `· 实操建议：若提价空间受限，可切到左侧「跨境复盘 & 关税测算」面板微调头程海运与申报税率组合。`,
      draftEntries: [],
      insights: [
        {
          level: 'warn',
          title: `${round(dutyRate * 100)}% 关税下保本线 $${breakevenUSD} USD`,
          detail: `低于该价格每出一单即产生实亏；目标净利 ${round(targetMargin * 100)}% 需定价 $${suggestUSD} USD。`,
        },
      ],
    };
  }

  // 3. 全店多商品横向对比
  if (/(全店|所有商品|对比|排行|红黑榜|哪个好|哪款|sku)/i.test(message)) {
    const activeProds = sum.byProduct.filter((p) => p.count > 0);
    if (!activeProds.length) {
      return {
        reply: '目前全店还没有已入账的商品流水。你可以先用一句话记几笔采购、运费、海关税和回款，我就能为你生成多 SKU 盈亏红黑榜。',
        draftEntries: [],
        insights: buildInsightsFromSummary(sum, scopeTitle),
      };
    }
    const sorted = activeProds.slice().sort((a, b) => b.profit - a.profit);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const rankLines = sorted
      .slice(0, 5)
      .map((p, idx) => `${idx + 1}. **${p.title}**（${p.platform}）：净利 ${p.profit.toFixed(2)} ${base} · 净利率 ${p.margin}% · [${p.tag}]`)
      .join('\n');

    return {
      reply:
        `已完成**全店 ${activeProds.length} 款有流水商品**的横向利润复盘（折算 ${base}）：\n` +
        `${rankLines}\n\n` +
        `· **利润冠军**：「${best.title}」，贡献净利 ${best.profit.toFixed(2)} ${base}（净利率 ${best.margin}%），可重点倾斜流量。\n` +
        (sorted.length > 1
          ? `· **重点关注**：「${worst.title}」（净利 ${worst.profit.toFixed(2)} ${base}，海关税+运费合计 ${(worst.duty + worst.shipping).toFixed(2)} ${base}），建议核查物流与税费占比。`
          : '· 建议为更多上架商品补齐头程运费与关税记录，方便横向对比 ROI。'),
      draftEntries: [],
      insights: buildInsightsFromSummary(summary(db, { userId, baseCurrency, fx }), '全店总盘'),
    };
  }

  // 4. 默认：深度单品/当前范围经营复盘诊断
  const insights = buildInsightsFromSummary(sum, scopeTitle);
  if (!c.count) {
    return {
      reply:
        `你好！我是渡口 **算盘 · AI 财务管家**。\n` +
        `${scopeTitle}目前还没有账目。你可以：\n` +
        `1. **直接对我说话记账**：例如「采购 3200 元，DHL 空运 160 刀，美国海关税 75 刀，首周回款 1200 刀」；\n` +
        `2. **让我做复盘与测算**：记完账后随时问我利润漏点、海关税占比或调价保本方案。`,
      draftEntries: [],
      insights,
    };
  }

  return {
    reply:
      `为你生成${scopeTitle}的**跨境损益复盘简报**（统一折算 ${base}）：\n` +
      `· **净营收**：${c.income.toFixed(2)} ${base}（毛收入 ${c.grossIncome.toFixed(2)}，退款 ${c.refund.toFixed(2)}）\n` +
      `· **到岸硬成本（Landed Cost）**：${c.landedCost.toFixed(2)} ${base}（占营收 **${c.ratios.landedCost}%**）\n` +
      `  — 采购成本 ${c.breakdown.cost.toFixed(2)} (${c.ratios.cost}%) ｜ 国际运费 ${c.breakdown.shipping.toFixed(2)} (${c.ratios.shipping}%) ｜ 海关关税 ${c.breakdown.duty.toFixed(2)} (${c.ratios.duty}%)\n` +
      `· **渠道与营销**：平台佣金 ${c.breakdown.fee.toFixed(2)} (${c.ratios.fee}%) ｜ 广告投流 ${c.breakdown.ads.toFixed(2)} (${c.ratios.ads}%)\n` +
      `· **最终净利**：**${c.profit >= 0 ? '+' : ''}${c.profit.toFixed(2)} ${base}**（净利率 **${c.margin}%**，ROI **${c.roi}%**）`,
    draftEntries: [],
    insights,
  };
}

function extractJSONObject(raw) {
  const text = String(raw || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return JSON.parse(candidate);
}

export async function askAssistant(db, { productId, userId, message, baseCurrency = 'CNY', fx, history = [] } = {}) {
  if (typeof message !== 'string' || !message.trim()) {
    throw badRequest('message is required');
  }
  const cleanMsg = message.trim().slice(0, 2000);
  const mockCaps = String(process.env.MOCK_CAPS || '')
    .toUpperCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const shouldUseLive = !providers.isMock() && !mockCaps.includes('TEXT') && providers.has('TEXT');

  if (!shouldUseLive) {
    return {
      mode: 'mock',
      ...runLocalAssistant(db, { productId, userId, message: cleanMsg, baseCurrency, fx }),
    };
  }

  // 真实调用 DeepSeek（TEXT 能力）
  const sum = summary(db, { productId, userId, baseCurrency, fx });
  const recent = list(db, { productId, userId, limit: 15 });
  const prod = productId
    ? (db.products || []).find((p) => p.id === productId && (!userId || p.userId === userId))
    : null;
  const cap = providers.capability('TEXT');

  const systemPrompt = `你是「渡口 · 算盘」，专为跨境电商个人卖家服务的 AI 财务管家（类似 Viewz Leo）。
你的职责有两项：
1) 【自然语言拆单记账】：当用户输入一笔或多笔收支描述时，将其精准拆解进 draftEntries 数组。
   科目枚举只能是：income(销售收入)、cost(采购成本)、duty(海关关税/清关费)、shipping(国际运费/头尾程)、fee(平台佣金/手续费)、ads(广告投流)、refund(退款售后)。
   币种统一 3 位大写代码（如 CNY, USD, EUR, SGD, THB, JPY, GBP）。如果用户在提问而非记账，draftEntries 必须为空数组 []。
2) 【跨境财务复盘与关税定价顾问】：结合提供的真实账本数据（含到岸硬成本 landedCost、海关税 duty、国际运费 shipping、多商品对比 byProduct），回答用户的利润复盘、成本异常诊断、关税变动压力测试与保本定价计算。回答必须引用真实数字、简洁犀利、使用简体中文。

请严格只输出合法 JSON 对象，格式如下：
{
  "reply": "给卖家的中文回复正文（可用换行分段，条理清晰）",
  "draftEntries": [
    { "type": "duty", "amount": 65, "currency": "USD", "note": "美区海关关税" }
  ],
  "insights": [
    { "level": "ok|warn|bad", "title": "简短结论标题(20字内)", "detail": "一句具体可执行的财务建议" }
  ]
}`;

  const contextPayload = {
    scope: prod ? { productId: prod.id, title: prod.title, platform: prod.platform, market: prod.market } : 'ALL_STORE',
    baseCurrency: sum.converted.baseCurrency,
    convertedSummary: sum.converted,
    byCurrency: sum.byCurrency,
    byProduct: sum.byProduct.slice(0, 12),
    ratesToCNY: sum.rates,
    recentEntries: recent.map((e) => ({
      type: e.type,
      amount: e.amount,
      currency: e.currency,
      note: e.note,
      occurredAt: e.occurredAt,
    })),
  };

  const safeHistory = Array.isArray(history)
    ? history
        .slice(-6)
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .map((h) => ({ role: h.role, content: h.content.slice(0, 600) }))
    : [];

  try {
    const { data } = await providers.postJSON(
      'TEXT',
      '/chat/completions',
      {
        model: cap.model || 'deepseek-chat',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'system', content: `当前实时账本快照 JSON：\n${JSON.stringify(contextPayload)}` },
          ...safeHistory,
          { role: 'user', content: cleanMsg },
        ],
      },
      { timeout: 45_000 },
    );

    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = extractJSONObject(content);
    const validDrafts = Array.isArray(parsed.draftEntries)
      ? parsed.draftEntries
          .filter((d) => d && TYPES.includes(d.type) && Number(d.amount) > 0)
          .map((d) => ({
            type: d.type,
            amount: round(Number(d.amount)),
            currency: String(d.currency || 'CNY').trim().toUpperCase().slice(0, 8) || 'CNY',
            note: String(d.note || TYPE_LABELS[d.type] || '').trim().slice(0, 120),
          }))
      : [];
    const validInsights = Array.isArray(parsed.insights)
      ? parsed.insights
          .filter((x) => x && x.title)
          .slice(0, 4)
          .map((x) => ({
            level: ['ok', 'warn', 'bad'].includes(x.level) ? x.level : 'ok',
            title: String(x.title).slice(0, 60),
            detail: String(x.detail || '').slice(0, 200),
          }))
      : [];

    return {
      mode: 'live',
      model: cap.model || 'deepseek-chat',
      reply: String(parsed.reply || content || '已完成账本分析。').trim(),
      draftEntries: validDrafts,
      insights: validInsights,
    };
  } catch (err) {
    // 若上游不支持 response_format 或网络偶发波动，优雅降级到本地规则核算并附带提示
    const fallback = runLocalAssistant(db, { productId, userId, message: cleanMsg, baseCurrency, fx });
    return {
      mode: 'fallback',
      reply: `${fallback.reply}\n\n（注：DeepSeek 实时接口调用异常「${err.message.slice(0, 80)}」，已自动由本地财务引擎完成核算）`,
      draftEntries: fallback.draftEntries,
      insights: fallback.insights,
    };
  }
}
