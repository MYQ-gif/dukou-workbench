// 知乎生态模块：
//   1) 免登录只读示范商品（零 API 消耗、零私有数据访问，让评委与新访客 10 秒看清渡口全链路能力）
//   2) 知乎出海避坑洞察库（按市场提供真实知乎搜索与知乎直答核验入口，绝不伪造帖子编号或虚假赞数）
import * as ledger from './ledger.mjs';

export const HACKATHON_PROJECT_URL =
  'https://www.zhihu.com/hackathon/project/120208?activity_code=zhihu_hackathon_2026_p3';

export const ZHIHU_INSIGHTS = [
  {
    id: 'us_tariff_ddp',
    market: 'us',
    marketLabel: '美国 US',
    tag: '清关与关税',
    title: '美区 301 关税与 DDP 报价陷阱：别把关税算漏进毛利',
    takeaway: '发美区 3C / 家居务必把 HS 编码关税、MPF 杂费与尾程派送费并入到岸硬成本（Landed Cost），DDP 报关切忌盲目低报引发查验扣货。',
    promptForLedger: '如果美区目的国海关关税上调到 25%，想保住 25% 净利率，单品售价至少该定多少 USD？',
    sourceLabel: '知乎 · 跨境电商清关与美区关税热议',
    zhihuSearchUrl: 'https://www.zhihu.com/search?type=content&q=%E8%B7%A8%E5%A2%83%E7%94%B5%E5%95%86%20%E7%BE%8E%E5%9B%BD%E5%85%B3%E7%A8%8E%20DDP%20%E9%81%BF%E5%9D%91',
    zhidaUrl: 'https://zhida.zhihu.com/',
  },
  {
    id: 'sg_sea_cod',
    market: 'sg',
    marketLabel: '东南亚 SG/SEA',
    tag: '平台运营',
    title: '东南亚 Shopee / TikTok Shop：警惕 COD 拒收与隐性活动佣金',
    takeaway: '东南亚低客单价品类极易被免运活动费、交易手续费与 COD 拒收吞噬毛利；出图建议明亮清透、卖点前置，并单独核算广告投流占比。',
    promptForLedger: '帮我核查东南亚渠道里平台佣金和广告投流占比是否偏高，怎么压成本？',
    sourceLabel: '知乎 · Shopee 与 TikTok 东南亚实战问答',
    zhihuSearchUrl: 'https://www.zhihu.com/search?type=content&q=Shopee%20%E4%B8%9C%E5%8D%97%E4%BA%9A%20%E5%88%A9%E6%B6%A6%20%E4%BD%A3%E9%87%91%20%E9%81%BF%E5%9D%91',
    zhidaUrl: 'https://zhida.zhihu.com/',
  },
  {
    id: 'payment_lc_net60',
    market: 'payment',
    marketLabel: '外贸收款',
    tag: '询盘防坑',
    title: '首次合作外贸询盘：警惕 Net 60 账期、D/P 托收与软条款信用证',
    takeaway: '新客户开口就要 Net 60 / OA 账期或压极低 FOB 价时，优先改谈 30% T/T 定金 + 见提单副本付尾款，并核验对方港口、公司邮箱域与木质熏蒸/目的国强制认证。',
    promptForLedger: '如果一笔外贸订单账期拉长到 60 天，资金占用和汇率波动会对净利造成多大风险？',
    sourceLabel: '知乎 · 外贸询盘与信用证防骗指南',
    zhihuSearchUrl: 'https://www.zhihu.com/search?type=content&q=%E5%A4%96%E8%B4%B8%E8%AF%A2%E7%9B%98%20Net%2060%20%E4%BF%A1%E7%94%A8%E8%AF%81%20%E9%81%BF%E5%9D%91',
    zhidaUrl: 'https://zhida.zhihu.com/',
  },
  {
    id: 'eu_ce_epr',
    market: 'eu',
    marketLabel: '欧洲 EU',
    tag: '合规认证',
    title: '发欧洲绕不开的硬门槛：CE / RoHS、欧代与德国 EPR 包装法',
    takeaway: '带电数码或家居类目上 Amazon 欧洲站，必须提前确认 CE 标识、欧代标签及德国/法国 EPR 注册号，切勿用 AI 伪造检测证书或公章，合规缺项会导致整批下架。',
    promptForLedger: '欧洲站加上 VAT 和合规认证分摊后，毛利率至少要留到多少才安全？',
    sourceLabel: '知乎 · 亚马逊欧洲站 CE 与 EPR 合规讨论',
    zhihuSearchUrl: 'https://www.zhihu.com/search?type=content&q=%E4%BA%9A%E9%A9%AC%E9%80%8A%20%E6%AC%A7%E6%B4%B2%20CE%20EPR%20%E5%90%88%E8%A7%84%20%E9%81%BF%E5%9D%91',
    zhidaUrl: 'https://zhida.zhihu.com/',
  },
  {
    id: 'jp_pse_detail',
    market: 'jp',
    marketLabel: '日本 JP',
    tag: '本地化视觉',
    title: '日本站高转化密码：克制留白排版 + PSE 合规与精准日文细节',
    takeaway: '日本买家极度反感牛皮癣大红贴纸与机翻错字，详情页应重点呈现材质微距、尺寸规格表与安心品控细节，带电类目须核查 PSE 认证要求。',
    promptForLedger: '帮我复盘多币种结算时日元汇率波动对人民币净利的影响。',
    sourceLabel: '知乎 · 日本站选品与视觉本地化实务',
    zhihuSearchUrl: 'https://www.zhihu.com/search?type=content&q=%E6%97%A5%E6%9C%AC%E7%AB%99%20%E8%B7%A8%E5%A2%83%E7%94%B5%E5%95%86%20PSE%20%E8%AF%A6%E6%83%85%E9%A1%B5',
    zhidaUrl: 'https://zhida.zhihu.com/',
  },
  {
    id: 'visual_subject_lock',
    market: 'sg',
    marketLabel: '东南亚 SG/SEA',
    tag: 'AI 出图避坑',
    title: 'AI 商品图翻车重灾区：主体变形、臆造包装盒与中英混排乱码',
    takeaway: '多张套图若不先做「精修底图 + 多视角基底锁定」，极易出现同品不同色或凭空长出牛皮纸盒；应先锁底图再统一出主图与详情页，并坚持单语种极简标题。',
    promptForLedger: '对比外包商拍和 AI 自建视觉工作台，首单视觉成本能省多少？',
    sourceLabel: '知乎 · 电商 AI 生图落地实操讨论',
    zhihuSearchUrl: 'https://www.zhihu.com/search?type=content&q=%E7%94%B5%E5%95%86%20AI%E7%94%9F%E5%9B%BE%20%E4%B8%BB%E4%BD%93%E4%B8%80%E8%87%B4%E6%80%A7%20%E8%AF%A6%E6%83%85%E9%A1%B5',
    zhidaUrl: 'https://zhida.zhihu.com/',
  },
];

export function getZhihuInsights({ market = 'all', q = '' } = {}) {
  const mk = String(market || 'all').trim().toLowerCase();
  const kw = String(q || '').trim().toLowerCase();
  let items = ZHIHU_INSIGHTS.slice();
  if (mk && mk !== 'all') {
    const alias = { de: 'eu', fr: 'eu', gb: 'eu', uk: 'eu', it: 'eu', es: 'eu', th: 'sg', vn: 'sg', my: 'sg', id: 'sg', ph: 'sg', ca: 'us', au: 'us' };
    const resolved = alias[mk] || mk;
    items = items.filter((x) => x.market === resolved || x.market === 'payment');
  }
  if (kw) {
    items = items.filter(
      (x) =>
        x.title.toLowerCase().includes(kw) ||
        x.takeaway.toLowerCase().includes(kw) ||
        x.tag.toLowerCase().includes(kw) ||
        x.marketLabel.toLowerCase().includes(kw),
    );
  }
  return {
    items,
    hackathonUrl: HACKATHON_PROJECT_URL,
    markets: [
      { id: 'all', label: '全部避坑' },
      { id: 'us', label: '美国 US' },
      { id: 'sg', label: '东南亚 SG' },
      { id: 'eu', label: '欧洲 EU' },
      { id: 'jp', label: '日本 JP' },
      { id: 'payment', label: '外贸收款' },
    ],
  };
}

/** 构造免登录只读示范商品完整快照（0 API 消耗，数据经真实 ledger.summary 计算） */
export function getDemoShowcase({ baseCurrency = 'CNY', fx } = {}) {
  const demoProduct = {
    id: 'demo_earbuds',
    title: 'HUAWEI 蓝牙耳机 · 出海示范屋',
    platform: 'shopee',
    market: 'sg',
    targetLangs: ['en'],
    sellingPoints: ['精密金属转轴', '0.01mm 镜面腔体', '全场景舒适佩戴'],
    readOnlyDemo: true,
    analysis: {
      category: 'tech',
      categoryName: '数码 3C',
      positioning: '面向新加坡/美区年轻通勤客群的高质感真无线耳机，以工业级光泽与克制留白建立旗舰心智',
      visual_style: '克制冷白工业光影 · 45° 轮廓高光 · 呼吸感杂志留白',
      palette: ['#E9ECEF', '#2C3E50', '#D97706'],
    },
    assets: [
      { id: 'demo_a1', kind: 'upload', label: '原始随手拍', url: '/hero-assets/raw-earbuds.jpg', width: 1024, height: 1024 },
      { id: 'demo_a2', kind: 'main', label: '商业电商主图', url: '/hero-assets/out-earbuds-studio.jpg', width: 1024, height: 1024 },
      { id: 'demo_a3', kind: 'detail', label: '详情页 · 工艺解剖引线屏', url: '/hero-assets/out-earbuds-detail.jpg', width: 800, height: 1120 },
      { id: 'demo_a4', kind: 'detail', label: '详情页 · 居家场景展示屏', url: '/hero-assets/out-earbuds-detail-2.jpg', width: 800, height: 1120 },
    ],
  };

  const demoLedgerEntries = [
    { id: 'dl_1', productId: 'demo_earbuds', type: 'cost', amount: 3200, currency: 'CNY', orderNo: 'PO-2026-01', note: '深圳工厂首批 20 台拿货采购', occurredAt: '2026-12-02T09:30:00.000Z' },
    { id: 'dl_2', productId: 'demo_earbuds', type: 'shipping', amount: 145, currency: 'USD', orderNo: 'DHL-8821', note: '新加坡空派头程国际运费', occurredAt: '2026-12-03T11:15:00.000Z' },
    { id: 'dl_3', productId: 'demo_earbuds', type: 'duty', amount: 68, currency: 'USD', orderNo: 'CUS-SG-09', note: '目的国清关与进口消费税 (9% GST)', occurredAt: '2026-12-04T08:40:00.000Z' },
    { id: 'dl_4', productId: 'demo_earbuds', type: 'ads', amount: 52, currency: 'USD', orderNo: 'ADS-W1', note: 'Shopee 关键词与短视频首周投流', occurredAt: '2026-12-05T14:20:00.000Z' },
    { id: 'dl_5', productId: 'demo_earbuds', type: 'fee', amount: 88, currency: 'USD', orderNo: 'PF-W1', note: '平台佣金与跨境结算手续费', occurredAt: '2026-12-06T10:10:00.000Z' },
    { id: 'dl_6', productId: 'demo_earbuds', type: 'income', amount: 1180, currency: 'USD', orderNo: 'SET-W1', note: '首周 16 单回款结算（示范数据）', occurredAt: '2026-12-06T18:00:00.000Z' },
  ];

  const fakeDb = { products: [demoProduct], ledger: demoLedgerEntries };
  const ledgerSummary = ledger.summary(fakeDb, { productId: 'demo_earbuds', baseCurrency, fx });

  const demoVideo = {
    lang: 'en',
    caption: 'What actually makes an everyday gadget feel this refined in your hand?',
    subtitles: [
      { start: 0.0, end: 3.6, text: 'Shot casually on a desk — refined into flagship studio visuals in one flow.' },
      { start: 3.6, end: 7.4, text: 'Precision metallic finish with smooth hinge feel built for daily commute.' },
      { start: 7.4, end: 11.2, text: 'Auto-segmented subtitles & dubbing ready for Shopee, TikTok, and X.' },
    ],
    note: '只读示范数据 · 使用知乎账号登录后可上传你自己的中文口播视频，实时生成多语种硬字幕与配音成片。',
  };

  const demoInquiry = {
    raw: 'Hi, we need 500 pcs wireless earbuds shipped to Ho Chi Minh City. Please quote best FOB price. Can we do Net 60 days after B/L?',
    risks: [
      '【高风险账期】首单要求 Net 60（提单后 60 天付款），个人卖家坏账敞口极大，建议改谈 30% T/T 定金 + 70% 见提单副本付款。',
      '【带电合规与清关】蓝牙耳机含锂电池与无线射频，发越南须提前确认 ICT 无线电认证与 UN38.3 电池运输文件。',
      '【贸易术语边界】FOB 报价未含海运/空运及目的港清关费，需在报价单明确装运港（如 FOB Shenzhen）与有效期。',
    ],
  };

  return {
    readOnly: true,
    hackathonUrl: HACKATHON_PROJECT_URL,
    product: demoProduct,
    ledger: {
      items: demoLedgerEntries.slice().reverse(),
      summary: ledgerSummary,
    },
    video: demoVideo,
    inquiry: demoInquiry,
    insights: getZhihuInsights({ market: 'sg' }).items.slice(0, 3),
  };
}
