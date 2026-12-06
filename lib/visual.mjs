/**
 * 视觉总监规则（对应 docs/visual-director-v2.md）
 * 纯逻辑、零依赖：类目表 → 8维产品分析 → 纯文本视觉规范 → 素材计划 → 5模式分步提示词。
 * 生图/文案的真调用在 lib/ai.mjs，这里只负责"该做什么、按什么标准做"。
 */

/** 12 个类目的视觉打法：光位、配色、场景、关键词（融合克制留白与高级材质质感）。 */
export const CATEGORIES = [
  { id: 'tech', name: '科技数码', light: '冷白主光 45° 侧上 + 清晰轮廓边缘光，干净硬阴影', palette: ['#0E1720', '#4FA3D1', '#E6F0F7'], scene: '深色哑光展台 + 拉丝金属与微弱镜面反射 + 极简建筑几何留白', words: ['精密结构', '未来科技', '硬核工艺'] },
  { id: 'beauty', name: '美妆', light: '大型柔光箱 + 漫反射反光板，通透低对比与水润高光', palette: ['#F6EFEA', '#D9A9A0', '#7C4A44'], scene: '微水泥哑光台面 + 凝露水感道具 + 极浅景深呼吸感留白', words: ['细腻质感', '高级氛围', '通透肤感'] },
  { id: 'food', name: '食品', light: '侧逆光 30°，暖调 4000K 突出新鲜光泽', palette: ['#F4E3C8', '#C26B32', '#5B3A24'], scene: '温润原木桌面 + 细腻蒸汽/凝珠 + 丰盛食材层次', words: ['鲜香诱人', '食欲张力', '真实烟火'] },
  { id: 'home', name: '家居', light: '自然窗光侧向漫射，柔和长阴影', palette: ['#F3EFE8', '#B08A6A', '#3E3A35'], scene: '真实建筑空间光影 + 天然织物与木纹肌理 + 克制留白', words: ['温润肌理', '生活美学', '耐看质感'] },
  { id: 'apparel', name: '服饰', light: '大面积漫射柔光 + 微妙发丝轮廓光', palette: ['#EFEDEA', '#8A8579', '#2B2B2B'], scene: '纯色建筑肌理墙面 + 自然动态垂坠感', words: ['利落版型', '面料垂坠', '松弛高级'] },
  { id: 'baby', name: '母婴', light: '全漫射柔光、低对比、零生硬阴影', palette: ['#FBF4EE', '#A8C7C0', '#7A6E63'], scene: '有机棉浅色布艺 + 圆润安全道具 + 洁净台面', words: ['安心亲肤', '柔软呵护', '纯净细节'] },
  { id: 'pet', name: '宠物', light: '明亮自然日光 + 鲜活抓拍感', palette: ['#F2EEE6', '#8FAE86', '#4A443C'], scene: '温馨居家木地板/沙发 + 低机位互动视角', words: ['暖心陪伴', '自然活泼', '细腻毛感'] },
  { id: 'jewel', name: '珠宝', light: '暗调聚光 + 单点锐利高光 + 微距景深', palette: ['#111111', '#C9A227', '#F2F2F0'], scene: '哑光黑丝绒/天然石材 + 镜面微倒影', words: ['璀璨火彩', '高定精工', '稀缺质感'] },
  { id: 'sport', name: '运动', light: '高对比定向硬光 + 冷静金属质感', palette: ['#12151A', '#38B2C4', '#F2F5F7'], scene: '专业赛道/户外质感地面 + 力量动态构图', words: ['敏捷爆发', '轻量化设计', '硬核耐力'] },
  { id: 'tools', name: '五金工具', light: '顶侧工业硬光 + 中性灰冷静环境', palette: ['#E8E8E6', '#3F4A52', '#D97706'], scene: '精密工业工作台 + 结构拆解层次 + 金属拉丝细节', words: ['精工耐用', '结构扎实', '专业可靠'] },
  { id: 'gift', name: '礼盒', light: '暖调侧主光 + 盒内柔光氛围', palette: ['#F7F0E4', '#9C3D2E', '#2E2A26'], scene: '半开合仪式视角 + 烫金/特种纸内衬肌理', words: ['高定仪式', '体面馈赠', '匠心细节'] },
  { id: 'other', name: '其他', light: '45° 商业柔光 + 干净轮廓阴影', palette: ['#F5F3EF', '#7A8794', '#22282E'], scene: '纯净渐变无影墙 + 极简几何展台', words: ['纯粹质感', '真实还原', '克制高级'] },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/** 英文版类目词表：给 Flux / SDXL / Seedream 等英文主导模型使用。 */
export const CATEGORY_EN = {
  tech: { scene: 'dark matte studio pedestal with brushed-metal accents, subtle specular reflection and clean architectural negative space', light: 'cool-white key light at 45° upper-left with crisp rim light and clean shadows', words: ['precision engineered', 'structural clarity', 'futuristic craft'] },
  beauty: { scene: 'matte stone tabletop with subtle water droplets and ultra-shallow depth of field', light: 'large softbox plus reflector, low contrast, luminous clean highlights', words: ['silky texture', 'atmospheric glow', 'refined luxury'] },
  food: { scene: 'natural wooden table with delicate steam or condensation droplets and appetising styling', light: 'back-side light at 30°, warm 4000K golden tone', words: ['mouth-watering', 'fresh', 'rich flavour'] },
  home: { scene: 'lived-in architectural interior with natural fabric and wood grain details', light: 'soft directional window daylight with gentle shadows', words: ['warm tactile', 'timeless design', 'everyday serenity'] },
  apparel: { scene: 'clean neutral architectural backdrop with natural fabric drape', light: 'diffused soft light with subtle rim separation', words: ['tailored silhouette', 'natural drape', 'effortless style'] },
  baby: { scene: 'soft organic cotton fabric and rounded minimal props on a spotless surface', light: 'diffused low-contrast soft light with zero harsh shadows', words: ['gentle & safe', 'cloud-soft', 'pure care'] },
  pet: { scene: 'bright home living space shot from a low eye-level perspective', light: 'natural candid daylight', words: ['warm companionship', 'lively', 'tactile comfort'] },
  jewel: { scene: 'matte black velvet and natural stone base with subtle mirror reflection, macro lens', light: 'dark studio field with a single crisp specular highlight', words: ['brilliant facets', 'fine craftsmanship', 'precious'] },
  sport: { scene: 'textured track or outdoor surface with dynamic energy', light: 'high-contrast directional cool light', words: ['explosive agility', 'lightweight', 'endurance'] },
  tools: { scene: 'clean industrial workbench highlighting mechanical precision and brushed metal', light: 'top-side directional light in neutral industrial grey', words: ['heavy-duty', 'precision-built', 'reliable'] },
  gift: { scene: 'partially opened luxury gift box showcasing textured lining and ceremonial presentation', light: 'warm side key light plus soft inner ambient glow', words: ['ceremonial', 'gift-worthy', 'exquisite'] },
  other: { scene: 'minimalist seamless studio cyclorama with a clean geometric plinth', light: 'soft 45° commercial studio light with clean falloff', words: ['honest craft', 'clean aesthetic', 'restrained'] },
};

const SPEC_GLOSSARY = [
  [/窗光|自然光|日光/g, 'soft daylight from a window'],
  [/柔光/g, 'soft diffused light'],
  [/硬光/g, 'hard directional light'],
  [/侧光|侧上/g, 'side light'],
  [/逆光|轮廓光/g, 'rim and back light'],
  [/暖/g, 'warm tone'],
  [/冷/g, 'cool tone'],
  [/低对比/g, 'low contrast'],
  [/高对比/g, 'high contrast'],
  [/浅景深/g, 'shallow depth of field'],
  [/居中|中心/g, 'centred composition'],
  [/留白/g, 'generous negative space'],
  [/三分/g, 'rule-of-thirds composition'],
  [/俯拍/g, 'top-down angle'],
  [/平视/g, 'eye-level angle'],
  [/45°?/g, '45-degree angle'],
  [/木|实木/g, 'natural wood'],
  [/织物|布/g, 'fabric texture'],
  [/金属/g, 'brushed metal finish'],
  [/日常|生活/g, 'lived-in feel'],
  [/温柔|温润/g, 'warm and calm'],
  [/坚固|扎实/g, 'sturdy build'],
  [/真实/g, 'true-to-life'],
];

export function specEn(spec = {}) {
  const raw = [spec.lighting, spec.composition, spec.mood, spec.scene].filter(Boolean).join(' ');
  const hits = new Set();
  for (const [re, en] of SPEC_GLOSSARY) if (new RegExp(re.source).test(raw)) hits.add(en);
  return [...hits].slice(0, 6);
}

/** 目标市场视觉与文化适配词条 */
export const MARKETS = [
  { id: 'us', label: '美国', lang: 'en', line: 'bright high-key studio light, single bold hero product, benefit-first framing, minimal clutter' },
  { id: 'uk', label: '英国', lang: 'en', line: 'understated editorial styling, muted palette, natural daylight, restrained copy without loud badges' },
  { id: 'de', label: '德国', lang: 'de', line: 'neutral grey surround, precise engineering detail, technical clarity, zero marketing hype' },
  { id: 'fr', label: '法国', lang: 'fr', line: 'editorial aesthetic, soft warm neutrals, refined lifestyle framing, quiet typography space' },
  { id: 'jp', label: '日本', lang: 'ja', line: 'quiet composition with generous negative space, muted refined palette, clean delicate hierarchy; avoid loud red stickers' },
  { id: 'kr', label: '韩国', lang: 'ko', line: 'clean pastel palette, luminous finish, curated minimal props, soft studio light' },
  { id: 'sg', label: '新加坡', lang: 'en', line: 'tidy modern urban apartment setting, bright daylight, clean typography margin' },
  { id: 'th', label: '泰国', lang: 'th', line: 'warm tropical daylight, vivid natural colour, inviting lifestyle home setting' },
  { id: 'vn', label: '越南', lang: 'vi', line: 'bright daylight, practical modern home setting, clear value presentation' },
  { id: 'id', label: '印尼', lang: 'id', line: 'warm family context, approachable premium styling, balanced saturation' },
  { id: 'my', label: '马来西亚', lang: 'ms', line: 'modest contemporary styling, warm neutrals, bright living room context' },
  { id: 'ph', label: '菲律宾', lang: 'en', line: 'bright cheerful daylight, warm home context, clean focal hierarchy' },
  { id: 'br', label: '巴西', lang: 'pt', line: 'vibrant sunlight, expressive lifestyle framing, energetic contrast' },
  { id: 'mx', label: '墨西哥', lang: 'es', line: 'warm terracotta tones, artisanal texture, sunlit courtyard context' },
  { id: 'ae', label: '中东', lang: 'ar', line: 'luxury restraint, cool marble and subtle warm gold accents, modest styling, RTL-friendly negative space' },
  { id: 'au', label: '澳洲', lang: 'en', line: 'sunlit outdoor lifestyle, relaxed natural materials, honest framing' },
  { id: 'cn', label: '中国内地', lang: 'zh', line: 'high-craft commercial e-commerce lighting, clear focal selling point, structured copy safe zones' },
  { id: 'ca', label: '加拿大', lang: 'en', line: 'clean natural light, honest product scale, clear specification space' },
  { id: 'it', label: '意大利', lang: 'it', line: 'warm stone and terracotta tones, artisanal craft emphasis' },
  { id: 'es', label: '西班牙', lang: 'es', line: 'sunlit warm tones, expressive yet clean editorial framing' },
  { id: 'nl', label: '荷兰', lang: 'nl', line: 'crisp daylight, functional minimalist framing, zero unnecessary props' },
  { id: 'pl', label: '波兰', lang: 'pl', line: 'cool neutral background, sturdy practical styling' },
  { id: 'se', label: '瑞典', lang: 'sv', line: 'pale wood and off-white, calm Scandinavian minimalism, soft overcast light' },
  { id: 'tr', label: '土耳其', lang: 'tr', line: 'rich warm tones, refined hospitality cues' },
  { id: 'sa', label: '沙特', lang: 'ar', line: 'luxury restraint, gold accents on deep neutrals, RTL-friendly layout' },
  { id: 'il', label: '以色列', lang: 'he', line: 'bright daylight, practical modern use, RTL-friendly layout' },
  { id: 'za', label: '南非', lang: 'en', line: 'sun-warmed outdoor settings, crisp contrast' },
  { id: 'eg', label: '埃及', lang: 'ar', line: 'warm sandstone palette, clear product focus' },
  { id: 'ng', label: '尼日利亚', lang: 'en', line: 'vivid contrast, crisp mobile-first focal point' },
  { id: 'ke', label: '肯尼亚', lang: 'en', line: 'natural earth tones, bright outdoor light' },
  { id: 'ru', label: '俄罗斯', lang: 'ru', line: 'cool daylight, sturdy build emphasis' },
  { id: 'in', label: '印度', lang: 'en', line: 'warm vibrant accents on clean neutrals, family lifestyle context' },
  { id: 'tw', label: '中国台湾', lang: 'zh', line: 'soft warm light, refined compact home styling, quiet negative space' },
  { id: 'hk', label: '中国香港', lang: 'zh', line: 'compact modern interior, crisp high-craft lighting' },
  { id: 'mo', label: '中国澳门', lang: 'zh', line: 'refined hotel-suite warm lighting, tidy composition' },
  { id: 'nz', label: '新西兰', lang: 'en', line: 'open natural light, clean outdoor lifestyle context' },
  { id: 'cl', label: '智利', lang: 'es', line: 'bright coastal light, clean home staging' },
  { id: 'arg', label: '阿根廷', lang: 'es', line: 'warm evening light, tactile rustic styling' },
  { id: 'co', label: '哥伦比亚', lang: 'es', line: 'tropical daylight, lush greens and warm clay' },
];

export const MARKET_BY_ID = Object.fromEntries(MARKETS.map((m) => [m.id, m]));

export function marketLine(id) {
  const m = MARKET_BY_ID[id];
  if (!m) return '';
  return `Market & cultural fit (${m.label}): ${m.line}.`;
}

export function defaultMarket(platformId) {
  if (['taobao', 'xianyu', 'jd'].includes(platformId)) return 'cn';
  if (['shopee', 'lazada', 'tiktok'].includes(platformId)) return 'sg';
  return 'us';
}

const CATEGORY_HINTS = [
  ['tech', /手机|耳机|键盘|相机|充电|蓝牙|数码|电脑|显示器|音箱|智能|headphone|earphone|tablet|laptop|usb/i],
  ['beauty', /口红|粉底|精华|面霜|香水|面膜|护肤|彩妆|美妆|眼影|serum|cream|lipstick/i],
  ['food', /茶|咖啡|零食|坚果|糕点|酱|油|米|面|食品|饮料|蜂蜜|coffee|tea|snack/i],
  ['home', /桌|椅|柜|床|沙发|灯|收纳|地毯|餐具|家居|木|table|chair|lamp/i],
  ['apparel', /衣|裤|裙|鞋|包|帽|袜|外套|卫衣|服饰|shirt|dress|bag|shoe/i],
  ['baby', /婴|童|宝宝|奶瓶|辅食|尿布|玩具|baby|kids/i],
  ['pet', /猫|狗|宠物|猫粮|狗粮|牵引|pet|cat|dog/i],
  ['jewel', /项链|戒指|耳环|手链|珠宝|银|金饰|玉|ring|necklace|jewelry/i],
  ['sport', /运动|健身|瑜伽|跑鞋|球|哑铃|户外|sport|fitness|yoga/i],
  ['tools', /扳手|螺丝|电钻|工具|五金|锤|钳|tool|drill|wrench/i],
  ['gift', /礼盒|礼包|伴手礼|套装礼|gift/i],
];

export function guessCategory(text = '') {
  for (const [id, re] of CATEGORY_HINTS) if (re.test(text)) return id;
  return 'other';
}

/** 5 种核心交付模式定义 */
export const DELIVERABLE_MODES = [
  { id: 'refine', label: '产品精修图', desc: '100% 锁定外观材质，修复瑕疵与商业光影，输出纯净底图' },
  { id: 'display', label: '产品展示图', desc: '置入契合品类调性的高级商业布景，突出材质与空间氛围' },
  { id: 'main', label: '电商主图', desc: '围绕单一核心卖点打造高点击主图，预留清晰文案安全区' },
  { id: 'marketing', label: '营销海报', desc: '适配平台尺寸与语言的商业海报，支持延伸手机版与线下样机' },
  { id: 'detail', label: '详情页套图', desc: '支持自选 3–8 屏结构，可额外嵌入营业执照与资质证书' },
];

/** 8 套全平台通用商业营销视觉风格（提炼自参考图库，适配 Amazon / Shopee / TikTok / 独立站 / 淘宝 / 京东等全平台） */
export const VISUAL_STYLES = [
  {
    id: 'auto',
    label: '智能品类适配',
    zh: '',
    en: '',
  },
  {
    id: 'savory_craft',
    label: '浓香烟火·暗调食欲',
    zh: '【全平台通用·浓香烟火暗调食欲风】深灰岩板或深色炭木肌理桌面，4000K 暖金侧逆光勾勒丰盈油润高光与细腻热气，辅以极少量天然原材散景衬托（绝不遮挡或篡改产品本体），质感浓郁诱人、视觉冲击力强。',
    en: '[UNIVERSAL SAVORY CRAFT DARK-FOOD STYLE] Deep charcoal slate or dark aged-wood surface, warm 4000K golden side-backlighting sculpting glossy appetizing highlights and delicate wisps of steam, minimal natural ingredient bokeh in background without obscuring the product; rich, tactile, high-impact culinary appeal.',
  },
  {
    id: 'crystal_glow',
    label: '治愈晶透·氛围柔光',
    zh: '【全平台通用·治愈晶透氛围光影风】梦幻暖金散景光斑或静谧柔光夜灯氛围，突出玻璃/晶石/瓶身的通透折射与柔和漫反射光晕，松弛治愈、故事感与礼赠氛围拉满。',
    en: '[UNIVERSAL HEALING CRYSTAL & BOKEH GLOW] Dreamy warm-amber bokeh light orbs and gentle ambient night-glow atmosphere, accentuating translucent glass/crystal refraction and soft luminous halation around the product; serene, poetic, gift-worthy mood.',
  },
  {
    id: 'cyber_rgb',
    label: '幻彩霓虹·暗黑电竞',
    zh: '【全平台通用·幻彩霓虹暗黑科技风】深邃哑光碳黑桌面，青蓝与电光紫粉幻彩 RGB 轮廓边缘光及桌面柔和霓虹底光反射，冷峻利落的未来科技电竞张力。',
    en: '[UNIVERSAL CYBER RGB DARK-TECH STYLE] Sleek matte carbon-black desk surface, vibrant cyan-magenta-violet RGB rim lighting and subtle neon underglow reflection across the surface; crisp futuristic gaming and tech energy.',
  },
  {
    id: 'obsidian_gold',
    label: '黑金机能·工业高定',
    zh: '【全平台通用·黑金机能工业陈列风】暖黑古铜建筑感几何展台，45° 定向冷金轮廓光精准勾勒金属拉丝、精密倒角与机械结构质感，沉稳硬核的博物馆级旗舰气场。',
    en: '[UNIVERSAL OBSIDIAN & WARM-GOLD INDUSTRIAL] Architectural dark bronze-charcoal studio plinth, crisp warm-gold directional rim lighting sculpting brushed metal chamfers and mechanical precision; authoritative flagship showcase.',
  },
  {
    id: 'editorial_frame',
    label: '白框杂志·清爽图文',
    zh: '【全平台通用·清爽白框杂志编辑风】干净明亮的纯白/米白画廊留白构图，高对比清晰呈现产品主体与真实使用细节，顶部预留利落无干扰主标题区，海内外主流电商平台全通吃。',
    en: '[UNIVERSAL CLEAN EDITORIAL GALLERY STYLE] Crisp pure-white / alabaster editorial framing with generous breathing room, high-clarity true-to-life product focus and clean uncluttered top headline safe zone; universally suited for global and domestic marketplaces.',
  },
  {
    id: 'fresh_vitality',
    label: '冰爽水感·鲜活通透',
    zh: '【全平台通用·冰爽水感鲜活原材风】明亮通透晨间阳光，浅色原木或石材台面搭配晶莹冰块、凝露水珠或清爽果叶虚化前景，色彩清透饱满、生机感十足。',
    en: '[UNIVERSAL FRESH ICE & VITALITY STYLE] Bright sunlit high-key tabletop with crystal ice cubes, crisp condensation droplets and soft-focus botanical accents; refreshing, vibrant, luminous clarity.',
  },
  {
    id: 'sunlit_desk',
    label: '暖阳桌面·居家实景',
    zh: '【全平台通用·暖阳桌面自然实景风】真实午后斜射窗光与百叶柔和投影，温润原木桌面或生活一角，浅景深自然胶片质感，亲切真实有日常代入感。',
    en: '[UNIVERSAL SUNLIT DESKTOP LIFESTYLE] Natural afternoon window sunbeams casting gentle shadows across a warm oak desk or lived-in home corner, shallow depth of field, authentic everyday warmth.',
  },
];

const LEGACY_STYLE_ALIAS = {
  tb_fresh: 'fresh_vitality',
  tb_promo: 'editorial_frame',
  minimal_studio: 'editorial_frame',
  oriental_zen: 'savory_craft',
  lifestyle_sun: 'sunlit_desk',
  dark_luxury: 'obsidian_gold',
};

export const VISUAL_STYLE_BY_ID = Object.fromEntries(VISUAL_STYLES.map((s) => [s.id, s]));

export function styleDirective(styleId, lang = 'en') {
  const resolved = LEGACY_STYLE_ALIAS[styleId] || styleId;
  const s = VISUAL_STYLE_BY_ID[resolved];
  if (!s || s.id === 'auto') return '';
  return lang === 'en' ? s.en : s.zh;
}

/** 多视角白名单：只自动推断正面与45°，其余角度优先向用户索要实拍图，绝不盲目脑补背面盲区 */
export const ANGLE_DEFAULT = ['front', 'deg45'];
export const ANGLE_LABEL = {
  front: '正面',
  deg45: '45°侧角',
  side_left: '左侧面',
  side_right: '右侧面',
  back: '背面',
  top: '俯视',
  bottom: '仰视',
  detail_macro: '局部细节',
};

export function anglePlan({ realAngles = [], wanted = ANGLE_DEFAULT, visible = {} } = {}) {
  const have = new Set(realAngles.map((a) => (a === 'side' ? 'side_right' : a)));
  const generate = [];
  const skip = [];
  for (const a of wanted) {
    if (have.has(a)) skip.push({ angle: a, reason: '已收到用户实拍图，直接入库复用（零生成成本）' });
    else if (visible[a] === false) skip.push({ angle: a, reason: '原图未展示该盲区结构，跳过以防主体漂移' });
    else generate.push(a);
  }
  return { generate, skip };
}

/** 精修图的两个标准裁切（主图 1:1 / 详情与展示 3:4） */
export function refinePlan(platform) {
  const w = (platform && platform.w) || 1000;
  return [
    { crop: '1:1', w, h: w },
    { crop: '3:4', w: Math.round(w * 0.75), h: w },
  ];
}

/** 8 维商业与品类定向分析（阶段一必做，纯文本输出，不生图） */
export function analyzeMock(p = {}, brief = {}) {
  const text = `${p.title || ''} ${(p.sellingPoints || []).join(' ')} ${p.rawText || ''} ${brief.selling || ''}`;
  const cat = CATEGORY_BY_ID[guessCategory(text)] || CATEGORY_BY_ID.other;
  const rawSelling = p.sellingPoints && p.sellingPoints.length
    ? p.sellingPoints
    : String(brief.selling || p.rawText || '')
        .split(/[。；;，,\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 24);
  const selling = rawSelling.slice(0, 3);
  const marketObj = MARKET_BY_ID[p.market || brief.market] || { label: '目标跨境/电商' };

  return {
    category: cat.id,
    categoryName: cat.name,
    positioning: `面向${marketObj.label}市场的${cat.name}单品，围绕「${selling[0] || cat.words[0]}」建立高质感心智定位`,
    target_user: `注重工业质感、设计审美与真实使用体验的${marketObj.label}主流消费人群`,
    selling_points: selling.length ? selling : cat.words.map((w) => `${w}工艺表达`),
    differences: [
      `外观与结构呈现高度一致的${cat.words[0]}辨识度`,
      `光线折射下清晰可见的${cat.words[1]}材质细节`,
      `贴合日常高频使用痛点的${cat.words[2]}场景表现`,
    ],
    brand_keywords: [...cat.words, '克制高级', '真实质感'],
    visual_style: `${cat.name}商业广告级视觉 · ${cat.light.split('，')[0]} · 呼吸感留白排版`,
    palette: cat.palette,
    design_direction: `${cat.light}；${cat.scene}；产品主体严格锁定原图外观占画面 55–70%，四边预留 ≥8% 文案安全区`,
    assumptions: [
      selling.length ? '' : '核心卖点暂按品类视觉特征提炼，可在下方卡片微调',
      brief.angles?.length ? '' : '当前仅收到单角度参考图，背面/未见盲区将严格锁定不强行脑补',
    ].filter(Boolean),
  };
}

/** 由分析推导【纯文本主视觉规范（Key Visual Spec）】（不生图，作为全套物料统一标尺） */
export function buildSpec(analysis, version = 1) {
  const cat = CATEGORY_BY_ID[analysis.category] || CATEGORY_BY_ID.other;
  return {
    version,
    category: analysis.category,
    composition: '产品居中偏下占据画面 55–70% 视觉绝对焦点，上方及侧边预留 ≥20% 干净负空间安全区',
    lighting: cat.light,
    palette: {
      base: analysis.palette[0],
      accent: analysis.palette[1],
      support: analysis.palette[2],
      ink: '#1A1917',
    },
    scene: cat.scene,
    typography: '非对称杂志级克制排版：主标题简洁有力、核心卖点 ≤3 条、单一左对齐轴线、严禁廉价促销贴纸',
    mood: analysis.brand_keywords,
    do: [
      '100% 保持产品工业造型、颜色、比例、Logo 位置与参考图完全一致',
      '同产品周期内所有主图、海报、详情页共用本主视觉光位与色板',
      '预留充足负空间，画面克制高级',
    ],
    dont: [
      '严禁篡改产品物种、比例或增减额外零件',
      '严禁强行脑补参考图中看不见的背面或底部盲区',
      '严禁生成乱码伪文字或杂乱牛皮癣贴纸',
    ],
  };
}

/** 绝对主体锁定前缀（注入所有生图提示词，彻底杜绝"传耳机生成玻璃杯"） */
const SUBJECT_LOCK_EN =
  'STRICT SUBJECT IDENTITY LOCK: Preserve the exact product from the reference image — identical industrial design, silhouette, proportions, materials, textures, colours, label artwork and structural details. Do NOT change the object category, do NOT replace the product with another item, and do NOT invent unseen back/hidden parts. STRICT NO FAKE PACKAGING: Render ONLY the product itself shown in the reference photos — NEVER invent outer cardboard boxes, kraft boxes, gift boxes, transparent PVC bags, tote bags, ribbons, or extra accessories unless they explicitly appear in the uploaded reference image. STRICT FACE-TO-FEATURE BINDING: logos, label text, indicator lights, buttons, ports and hinges must stay on the exact face where the reference shows them. UNSEEN-ANGLE RESTRAINT: prefer camera angles already visible in the uploaded references.';

const SUBJECT_LOCK_ZH =
  '【绝对主体锁定】严格保持参考图中的产品本体与瓶贴/标签图案完全一致：造型、轮廓比例、颜色、材质纹理、细节结构 100% 还原，严禁替换成其他物品或擅自篡改外观。【严禁臆造外包装】仅呈现参考图中真实存在的产品本体；除非参考图本身已拍入包装盒或手提袋，否则严禁凭空编造任何牛皮纸盒、礼盒、透明手提袋、丝带或额外赠品配件。【正反面与细节绝对绑定】商标、瓶身图案、按键、接口必须严格停留在参考图对应表面，不得臆造未展示背面细节。';

const LANG_LABEL = {
  zh: '简体中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
  th: 'ไทย',
  vi: 'Tiếng Việt',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  es: 'Español',
  pt: 'Português',
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  nl: 'Nederlands',
  pl: 'Polski',
  sv: 'Svenska',
  tr: 'Türkçe',
  ru: 'Русский',
  ar: 'العربية',
};

/** 拦截占位词与无品牌否定词（如用户填「无」「没有」「none」），绝不让它们印进海报品牌位 */
export function sanitizeBrandName(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^(无|没有|暂无|无品牌|白牌|不填|跳过|none|n\/a|na|null|-|—)$/i.test(s)) return '';
  return s.slice(0, 30);
}

/** 拦截哈希串 / UUID / 手机与微信默认文件名，绝不让文件名进画面文案 */
export function sanitizeDisplayTitle(raw, fallback = '') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if (/^(未命名商品|未命名|新商品|商品|untitled|new product|unnamed)$/i.test(s)) return fallback;
  const isJunk =
    /^[0-9a-f_-]{10,}$/i.test(s) ||
    /^(img|dsc|pxl|wx|mmexport|screenshot|image|photo|file|a_|p_)[0-9a-z_-]*$/i.test(s) ||
    (/^[a-z0-9_-]{16,}$/i.test(s) && /\d{4,}/.test(s));
  return isJunk ? fallback : s;
}

/** 图内图文一体排版指令：主图极简聚焦；详情页允许清晰大字号信息卡片/分栏/编号拆解，同时杜绝密集小字乱码 */
function typographyClause(ctx) {
  const lang = ctx.targetLang || ctx.lang || 'zh';
  const label = LANG_LABEL[lang] || lang;
  const copy = String(ctx.copyText || '').trim();
  const brand = sanitizeBrandName(ctx.brandName);
  const hasLogo = Boolean(ctx.hasBrandLogo);
  const specs = String(ctx.detailSpecsText || '').trim();
  const specZh = specs
    ? `【结构化参数卡】以清晰大字号排版以下真实参数（数值准确）：${specs}。`
    : '';
  const brandZh = brand || hasLogo
    ? `【品牌呈现】${brand ? `品牌名「${brand}」` : '已提供品牌 Logo'}排在顶部角落，清晰端正、不遮挡产品${hasLogo ? '，Logo 保持原比例不变形' : ''}。`
    : '';
  const layoutRule = ctx.isDetail
    ? '【电商详情页信息图版式铁律】这必须是内容详实、信息量扎实的正经电商详情页单屏（严禁画成只有产品+一句口号的电商主图或营销海报！）：优先使用干净明亮的浅色/柔和纸感画廊底或清晰的上下/左右图文分栏结构，完整呈现本屏指定的主标题、副标题、3 条极简线性图标卖点列表、精准指向产品真实部位的极细直线+圆点引线标注、或清晰双列产品参数表；所有文字使用清晰锐利的现代无衬线字体（粗体标题+清晰细体副说明），字距宽裕、层级分明、绝不糊字乱码，绝不遮挡产品主体。'
    : '整张图最多只允许出现「1 句大字号粗体主标题（中文 ≤ 10 字 / 英文 ≤ 5 词）+ 至多 2 个极短卖点词（每项中文 ≤ 5 字 / 英文 ≤ 3 词）」；严禁小字号段落或密集小字表格；';
  const panelBlockZh = ctx.isDetail && ctx.panelContentZh
    ? `【本屏必须呈现的具体图文内容（全部使用${label}精准排版，不要随意留空或省略）】${ctx.panelContentZh}`
    : '';
  return [
    `【单语种防乱码排版规则】画面新增排版文字严格只使用单一语种（${label}），绝不在同一画面混排中英双语标题；`,
    layoutRule,
    '字体采用干净利落的现代无衬线字体（Modern Sans-Serif），主标题醒目粗体、说明文字清晰可读、对比度高，排在安全留白区或干净信息卡内，绝不遮挡产品核心主体；',
    '严禁出现右上角保修飘带角标、文件名、哈希串、「未命名商品 / Untitled / New Product」或任何与当前品类无关的实木家具/5年开裂保修套话。',
    brandZh,
    specZh,
    panelBlockZh,
    ctx.isCertPanel ? certClause(ctx, 'zh') : '',
    copy ? `本屏主标题：${copy}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** 资质与营业执照背书屏专用规则：仅在背书屏触发，有真图嵌真图，绝不伪造红章 */
function certClause(ctx, lang) {
  const certNote = String(ctx.certNote || '').trim();
  const hasImages = Boolean(ctx.hasCertImages);
  const isEn = lang === 'en';
  if (hasImages) {
    return isEn
      ? '[BUSINESS LICENSE & CERTIFICATE EMBEDDING] The final attached reference image(s) are seller-supplied qualification documents (business license / food permit / test certificate): place them upright, flat and undistorted inside a clean white framed credential card on the side or lower third of the composition alongside the hero product; preserve the exact document appearance without inventing extra text or fake seals.'
      : '【营业执照与资质证书嵌入】末尾参考图是卖家额外上传的营业执照 / 食品许可证 / 质检认证原件：请在产品主体旁侧或画面下方设计一张干净端正的白色品质背书卡片，将上传的证件/证书原样平整嵌入框内展示（做透视摆正、不扭曲变形、不篡改内容），严禁另外编造假红章或虚假编号。';
  }
  if (certNote) {
    return isEn
      ? `[QUALIFICATION TAG] Show a clean minimal shield icon with the short label "${certNote}". Never fabricate paper certificates, red seals or fake report numbers.`
      : `【资质说明标签】仅用简洁盾牌图标配短标签「${certNote}」，严禁凭空绘制带红章的假证书或编造编号。`;
  }
  return isEn
    ? '[QUALITY ASSURANCE] Present clean minimal quality-control icons only; never fabricate certificates or official seals.'
    : '【品质安心承诺】仅用简洁纯粹的品控图标点缀，严禁伪造任何证书或公章。';
}

function typographyClauseEn(ctx) {
  const lang = ctx.targetLang || ctx.lang || 'zh';
  const label = LANG_LABEL[lang] || lang;
  const copy = String(ctx.copyText || '').trim();
  const brandEn = String(ctx.brandName || '').trim() || Boolean(ctx.hasBrandLogo)
    ? `[BRAND] ${ctx.brandName ? `Show brand "${String(ctx.brandName).trim()}"` : 'Place supplied brand logo'} cleanly in a top corner, never covering the product.`
    : '';
  const layoutRuleEn = ctx.isDetail
    ? '[AUTHENTIC E-COMMERCE DETAIL-PAGE INFOGRAPHIC LAYOUT] This MUST look like an informative, substantive e-commerce product detail-page screen (STRICTLY NOT a bare marketplace main hero image or hollow marketing poster!). Use a clean, bright, high-legibility light-neutral / editorial studio canvas (or crisp split graphic layout) with clear typographic hierarchy: bold top headline + concise subtitle, minimalist line-art icon feature rows (icon + bold short title + 1 concise descriptive line), ultra-thin architectural pointer/callout lines with neat circular anchor dots pointing directly to real physical parts of the product, structured 2-column specification cards, or labeled dual-scene panels. Render every word in crisp modern sans-serif typography with clean kerning and zero garbled glyphs, never obscuring the product.'
    : 'Render AT MOST ONE large, bold sans-serif headline (maximum 4 to 5 simple words, generous letter-spacing, zero spelling errors) and AT MOST TWO ultra-short 2-word pill tags; NO tiny body paragraphs or dense fine print;';
  const panelBlockEn = ctx.isDetail && ctx.panelContentEn
    ? `[CONCRETE ON-IMAGE INFORMATION FOR THIS PANEL — render ALL of these elements accurately in ${label} ONLY, do not omit them]: ${ctx.panelContentEn}`
    : '';
  return [
    `[STRICT SINGLE-LANGUAGE TYPOGRAPHY RULE] Render ALL added layout text strictly in ${label} ONLY (do NOT mix bilingual Chinese and English layout copy):`,
    layoutRuleEn,
    'STRICTLY FORBIDDEN: NO corner warranty ribbons, NO filenames, NO hash IDs, NO "Untitled" / "New Product", and NO unrelated furniture/wood-cracking/5-year-warranty phrases.',
    String(ctx.detailSpecsText || '').trim()
      ? `[STRUCTURED SPEC CARD] Present these real specs cleanly in large legible type: ${String(ctx.detailSpecsText).trim()}.`
      : '',
    brandEn,
    panelBlockEn,
    ctx.isCertPanel ? certClause(ctx, 'en') : '',
    copy ? `Main headline: "${copy}".` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** 分步提示词：严格隔离 5 种交付模式 + 基础素材生成 */
export function promptFor(step, ctx = {}) {
  if (ctx.lang === 'en') return promptForEn(step, ctx);
  const a = ctx.analysis || {};
  const s = ctx.spec || {};
  const pf = ctx.platform || {};
  const displayTitle = sanitizeDisplayTitle(ctx.title, ctx.categoryName || '') || '目标商品';
  const base = `产品名称：${displayTitle}。${SUBJECT_LOCK_ZH}`;
  const modelLine = ctx.needModel
    ? `加入自然真实的模特穿戴/使用交互（模特气质贴合 ${a.target_user || '目标客群'}，非网红脸，主体产品仍占视觉焦点）。`
    : '纯产品商业静物拍摄，不出现无关人物。';

  switch (step) {
    case 'analyze':
      return [
        '你是「渡口」资深商业视觉与电商设计总监。请基于商品信息完成 8 维商业分析并输出 JSON（不要输出任何额外解释）：',
        '{"category":"tech|beauty|food|home|apparel|baby|pet|jewel|sport|tools|gift|other",',
        '"positioning":"1.产品定位",',
        '"target_user":"2.目标用户画像",',
        '"selling_points":["3.核心卖点1","卖点2","卖点3"],',
        '"differences":["4.可视化竞争优势1","优势2","优势3"],',
        '"brand_keywords":["5.品牌关键词1","词2","词3"],',
        '"visual_style":"6.适合的视觉风格（秉持克制留白与高级材质质感）",',
        '"palette":["#主色","#辅色","#点缀色"],',
        '"design_direction":"8.整体设计方向（光影/构图/材质/情绪）",',
        '"specQuestions":[{"key":"ingredients","label":"成分","placeholder":"如：天然植物精油 / 大豆蜡"}],',
        '"assumptions":["推断说明"]}',
        'specQuestions 请按识别出的商品品类给出 3~4 个电商详情页最关键的参数提问项（label 用中文，placeholder 给示例值）。',
        `商品信息：标题「${ctx.title || ''}」，平台「${pf.name || ''}」，目标语言「${ctx.targetLang || 'en'}」，补充描述「${ctx.rawText || ''}」。`,
      ].join('\n');

    case 'refine':
      return `${base}将参考图精修为品牌级商业产品白底/浅灰底图：仅修复表面划痕瑕疵、强化材质高级质感、整理主光高光与自然接地阴影、提升边缘锐度，去除背景杂物；纯净无影背景（#F7F7F5），无任何道具与文字。输出 ${ctx.w || 1000}×${ctx.h || 1000}。`;

    case 'angle':
      return `${base}基于参考精修图生成产品的「${ANGLE_LABEL[ctx.angle] || ctx.angle}」标准视角图：纯色背景与精修图一致，统一主光方向与色温，产品比例与结构完全吻合；参考图中看不到的背面盲区不要编造。`;

    case 'display':
      return `${base}${styleDirective(ctx.stylePreset, 'zh')}【模式：产品展示图】遵循主视觉规范 v${s.version || 1}（光影：${s.lighting || ''}；场景：${s.scene || ''}；主色调：${s.palette?.base || ''}）。商业静物大片级布光：主光塑形 + 轮廓光勾边 + 材质反射与通透感，契合品类的氛围道具与景深层次，将产品自然置入高级商业布景中。${modelLine} 画面克制留白，不出现任何文字。输出 ${ctx.w}×${ctx.h}。`;

    case 'main':
      return `${base}${styleDirective(ctx.stylePreset, 'zh')}【模式：电商高点击主图】适配 ${pf.name || '电商平台'}（${ctx.w}×${ctx.h}），遵循主视觉规范 v${s.version || 1}（${s.lighting || ''}；${s.composition || ''}）。产品主体占画面 55–70%，围绕单一最强核心卖点构建商业视觉焦点。${typographyClause(ctx)}`;

    case 'poster':
      return `${base}${styleDirective(ctx.stylePreset, 'zh')}【模式：商业营销海报】适配 ${pf.name || ''}（${ctx.ratio || '竖版'} ${ctx.w}×${ctx.h}），遵循主视觉规范 v${s.version || 1}（主色 ${s.palette?.base || ''}，场景 ${s.scene || ''}）。杂志级网格构图，${modelLine} 商业广告大片质感。${typographyClause(ctx)}`;

    case 'mockup':
      return `${base}${styleDirective(ctx.stylePreset, 'zh')}【模式：品牌线下与数字样机展示】保持产品视觉风格与主视觉规范 v${s.version || 1} 完全一致，生成该产品在真实商业空间（高级零售橱窗、品牌展架、户外灯箱海报或移动端旗舰店界面）中的落地展示效果，突出商业高级感。`;

    case 'detail':
      return `${base}${styleDirective(ctx.stylePreset, 'zh')}【模式：电商详情页第 ${ctx.seg} 屏 · ${ctx.segTitle}】（${ctx.w}×${ctx.h}），遵循主视觉规范 v${s.version || 1}（${s.lighting || ''}）。竖版详情页本屏聚焦「${ctx.segFocus || ctx.segTitle}」，${modelLine} 与整套详情页保持光影色调连续一致。${typographyClause(ctx)}`;

    default:
      return `${base}输出商业产品摄影图，光影干净，构图克制。`;
  }
}

/** 英文版分步提示词（供 Flux / Seedream 等生图模型使用） */
function promptForEn(step, ctx = {}) {
  const s = ctx.spec || {};
  const pf = ctx.platform || {};
  const catId = s.category || (ctx.analysis && ctx.analysis.category) || 'other';
  const cat = CATEGORY_EN[catId] || CATEGORY_EN.other;
  const look = specEn(s).join('; ') || `${cat.light}; ${cat.words.join(' / ')}`;
  const subject = sanitizeDisplayTitle(ctx.title, ctx.categoryName || '') || 'the product';
  const modelClause = ctx.needModel
    ? 'Include a natural, relatable lifestyle model interacting with or wearing the product while keeping the product as the unmistakable focal point.'
    : 'Pure commercial product photography with no people.';

  switch (step) {
    case 'refine':
      return `${SUBJECT_LOCK_EN} Retouch this product photo of "${subject}" into a flagship commercial e-commerce studio shot: clean up surface blemishes, enhance authentic material textures, refine key highlights and soft grounded contact shadows, crisp edges, seamless pure off-white background (#F7F7F5), zero props, zero text or watermarks. Output ${ctx.w || 1000}x${ctx.h || 1000}.`;

    case 'angle':
      return `${SUBJECT_LOCK_EN} Render the "${ANGLE_LABEL[ctx.angle] || ctx.angle}" view of "${subject}" matching the refined reference photo: identical seamless solid background, same key-light direction and colour temperature, exact same scale and horizon line. Do not fabricate unseen back/hidden details.`;

    case 'display':
      return `${SUBJECT_LOCK_EN} ${styleDirective(ctx.stylePreset, 'en')} [PRODUCT SHOWCASE] Place "${subject}" into a curated commercial still-life environment: ${cat.scene}; ${look}. Flagship lighting build — shaping key light, rim separation, authentic material reflections and depth of field, styled props matched to the category. ${modelClause} Generous negative space, no text or badges. Output ${ctx.w}x${ctx.h}.`;

    case 'main':
      return `${SUBJECT_LOCK_EN} ${styleDirective(ctx.stylePreset, 'en')} [E-COMMERCE MAIN HERO IMAGE] High-CTR marketplace hero image of "${subject}" for ${pf.name || 'e-commerce'}, ${ctx.w}x${ctx.h}. ${look}. Product occupies 55-70% of the frame with a single bold visual focal point. ${typographyClauseEn(ctx)}`;

    case 'poster':
      return `${SUBJECT_LOCK_EN} ${styleDirective(ctx.stylePreset, 'en')} [COMMERCIAL MARKETING POSTER] Editorial commercial campaign poster of "${subject}", ${ctx.ratio || 'vertical'} ${ctx.w}x${ctx.h}. ${look}. ${modelClause} Editorial grid composition. ${typographyClauseEn(ctx)}`;

    case 'mockup':
      return `${SUBJECT_LOCK_EN} ${styleDirective(ctx.stylePreset, 'en')} [BRAND SHOWCASE MOCKUP] Commercial brand presentation mockup featuring "${subject}" in a high-end retail storefront display, exhibition stand, outdoor lightbox billboard, and mobile flagship screen, maintaining identical visual palette and lighting (${look}).`;

    case 'detail':
      return `${SUBJECT_LOCK_EN} ${styleDirective(ctx.stylePreset, 'en')} [E-COMMERCE DETAIL PAGE PANEL ${ctx.seg}: ${ctx.segTitle}] Vertical detail-page visual (${ctx.w}x${ctx.h}) for "${subject}". ${look}. Specific visual direction for this panel: ${ctx.segFocus || ctx.segTitle}. ${modelClause} Visually continuous with the rest of the detail suite. ${typographyClauseEn(ctx)}`;

    default:
      return `${SUBJECT_LOCK_EN} Commercial studio shot of "${subject}". ${look}.`;
  }
}

/** 素材台账：列出某商品可复用的持久化基底素材 */
export function baseAssets(db, productId) {
  const list = (db.assets || []).filter((x) => x.productId === productId && !x.deletedAt);
  return {
    refined: list.filter((x) => x.kind === 'refined'),
    angles: list.filter((x) => x.kind === 'angle' || x.kind === 'angle_real'),
    uploads: list.filter((x) => x.kind === 'upload'),
    spec: (db.products || []).find((p) => p.id === productId)?.visualSpec || null,
  };
}

/** 详情页完整 8 屏模块化库：每屏拥有扎实的具体商品信息结构（图标清单 / 引线解剖 / 参数表 / 场景实拍 / 品控保障），彻底区别于电商主图与海报 */
export const DETAIL_SEGMENTS = [
  {
    id: 'brand',
    title: '首屏定位与三大亮点击穿',
    ask: '详情页信息感首屏版式：顶部左对齐大字主标题 + 一句具体产品定位副标题，产品清晰居中偏下呈现，旁侧或下方整齐排布 3 枚极简图标卖点胶囊（写出真实材质/功能亮点，一眼看懂商品价值，绝不是光秃秃的主图）',
    focus: 'Informative detail-page opening panel: clean editorial studio canvas, bold left-aligned headline + concrete positioning subtitle at top, hero product crisp in center-lower frame, anchored by 3 clean minimal-icon benefit pills summarizing core tangible strengths',
    headZh: (p) => `${p.title}`,
    headEn: () => 'ENGINEERED FOR EVERYDAY',
  },
  {
    id: 'selling',
    title: '三大核心卖点图标拆解',
    ask: '详情页「图标+结构化卖点拆解版式」：清爽明亮的浅色/微质感画廊底，顶部粗体主标题+副标题；画面一侧或下方整齐排布 3 条「编号 01/02/03 + 极简线性图标 + 粗体卖点标题 + 一行具体体验说明」卡片，另一侧高清展示产品，结构工整如一线品牌官网详情页',
    focus: 'Structured 3-pillar selling-point breakdown infographic: bright clean light-neutral editorial canvas, bold headline + subtitle at top, 3 crisp aligned callout rows (01 / 02 / 03 + minimalist line-art icon + bold title + concise concrete benefit line) arranged cleanly beside or below the hero product',
    headZh: (p) => (p.sellingPoints || [])[0] || '三大核心优势 实力拆解',
    headEn: () => 'CORE HIGHLIGHTS',
  },
  {
    id: 'detail',
    title: '工艺解剖与引线标注',
    ask: '详情页「工业级工艺解剖 & 三线引线标注版式」：干净柔和的浅灰白纸感背景，顶部左对齐粗体主标题 + 一行副标题；左上角垂直排布 3 条「极简线性图标 + 粗体短标题 + 一行具体工艺说明」；中下部高清微距展示产品主体，从产品的 3 个真实物理部位精准拉出 3 条极细直线 + 小圆点锚点引线，引线末端标注清晰具体的部位名称与材质/工艺指标，信息扎实直观',
    focus: 'Precision craft-detail anatomy infographic: clean soft alabaster / off-white editorial background, bold top-left headline + crisp subtitle, 3 vertically stacked minimalist line-art icon feature rows (icon + bold title + 1-line description) in the upper-left zone, high-definition macro hero product in center-lower frame with 3 ultra-thin crisp architectural pointer lines and tiny circular anchor dots pointing directly to 3 distinct physical parts of the product, each labeled with exact part name and material/craft metric',
    headZh: () => '工艺细节 逐处解剖',
    headEn: () => 'CRAFT DETAIL MACRO',
  },
  {
    id: 'feature',
    title: '资质背书与品控标准',
    ask: '详情页「品质背书与品控信息卡版式」：上半幅清爽呈现产品质感，下半幅或侧边设计干净端正的白色信息背书卡（若有上传营业执照/证书则原样平整嵌入展示；未上传则用 3 组带极简线性图标的真实品控维度 + 具体检测说明清晰排布，绝不伪造红章）',
    focus: 'Quality assurance & verification detail panel: crisp product view paired with an upright clean white editorial card displaying either seller-uploaded qualification documents flat and undistorted, or 3 structured minimal-icon quality-control pillars with concrete inspection notes (strictly zero fabricated seals)',
    headZh: () => '多重品控 安心交付',
    headEn: () => 'QUALITY ASSURANCE',
  },
  {
    id: 'scene',
    title: '双场景实景与体验说明',
    ask: '详情页「双格实景分镜 + 场景说明版式」：清爽浅色排版底，顶部统一大标题 + 副标题，主体采用上下或左右两张圆角实景照片分格，每格展示一个具体日常使用场景，配清晰场景标题标签 + 一句真实使用体验说明，既有代入感又有清晰信息',
    focus: 'Dual-scene lifestyle infographic panel: clean editorial header + subtitle above a structured 2-panel rounded-corner lifestyle photo grid showing two distinct real daily use moments, each paired with a crisp scene title badge and a concise 1-line usage note',
    headZh: () => '多元场景 随手融入日常',
    headEn: () => 'DESIGNED FOR EVERY SCENE',
  },
  {
    id: 'spec',
    title: '产品身份证参数规格表',
    ask: '详情页「产品身份证结构化参数表版式」：干净柔和浅色编辑风版面，左侧或上部端正清晰展示产品主体（可辅以简洁尺寸示意线），右侧或下部排布一张高对比的双列产品参数规格卡片（清晰列出 4–5 行具体参数名与参数值，行距宽裕、对齐工整）',
    focus: 'Product ID specification sheet layout: bright minimalist studio layout with a crisp straight-on product view paired beside or above a clean high-contrast 2-column specification table card listing 4–5 concrete spec rows with crisp aligned labels and values',
    headZh: () => '产品参数 清晰一览',
    headEn: () => 'PRODUCT SPECIFICATIONS',
  },
  {
    id: 'guide',
    title: '三步上手与细节对比',
    ask: '详情页「三格步骤 / 细节对比分栏版式」：顶部主标题 + 副标题，画面主体为 3 张整齐排列的圆角信息卡片，分别标注 STEP 01 / 02 / 03（或 3 种状态/搭配对比），每张卡下方配醒目粗体短标题与一句简明操作/体验说明',
    focus: '3-step usage & comparison detail layout: clean editorial top header above 3 aligned rounded-corner feature cards numbered 01 / 02 / 03 showing distinct usage steps or pairing modes, each with a bold short title and concise 1-line guidance note',
    headZh: () => '轻松上手 细节更省心',
    headEn: () => 'SIMPLE EVERYDAY GUIDE',
  },
  {
    id: 'reason',
    title: '选购理由与三栏保障收口',
    ask: '详情页「价值总结与三栏图标承诺收尾版式」：中上部精致呈现产品本体特写（严禁臆造纸盒、礼盒或手提袋，严禁右上角飘带角标），下部用干净分隔线托起 3 栏横向极简线性图标保障模块（每栏包含图标 + 粗体标题 + 一行具体承诺说明）做扎实转化收口',
    focus: 'Closing detail-page summary & trust panel: crisp high-craft product close-up of ONLY the authentic product itself (strictly NO invented boxes, gift bags, or corner ribbons), anchored below by a clean horizontal 3-column minimal-icon guarantee bar where each column has a line icon, bold short title, and 1 concise assurance line',
    headZh: () => '安心入手 细节经得起推敲',
    headEn: () => 'BUILT FOR PEACE OF MIND',
  },
];

/** 各品类本地具体详情页信息库（当 AI 策划未启用或超时时作为高质感具体兜底，绝不空泛、绝不混入无关家具保修词） */
const CATEGORY_DETAIL_COPY = {
  tech: {
    zh: {
      subtitle: '精密工艺与顺手体验，每一处细节经得起细看',
      bullets: [
        { title: '精密结构', desc: '关键接缝严丝合缝，长久开合依旧稳固顺滑' },
        { title: '细腻表面', desc: '多层亲肤/金属表面处理，抗指纹且耐磨耐看' },
        { title: '全场景适配', desc: '通勤办公与外出随行皆轻巧顺手，即拿即用' },
      ],
      callouts: [
        { part: '精密外壳材质', spec: '高密细腻质感，耐磨抗刮' },
        { part: '关键结构细节', spec: '顺滑阻尼贴合，做工扎实' },
        { part: '边缘与表面工艺', spec: '圆润倒角打磨，握持舒适' },
      ],
      scenes: [
        { title: '日常通勤', desc: '轻巧随身携带，随时进入专注状态' },
        { title: '桌面办公', desc: '利落工业设计，融入极简工作台' },
      ],
      specs: [
        { label: '核心工艺', value: '精密成型表面处理' },
        { label: '外观质感', value: '细腻耐磨涂层' },
        { label: '适用场景', value: '通勤 / 办公 / 日常随行' },
        { label: '品质检验', value: '出厂全检 · 外观与功能核验' },
      ],
      badges: [
        { title: '严格品检', desc: '逐件核验外观与细节' },
        { title: '稳固防护', desc: '防震打包安心送达' },
        { title: '贴心售后', desc: '使用疑问快速响应' },
      ],
    },
    en: {
      subtitle: 'Precision-built details crafted for daily reliability',
      bullets: [
        { title: 'PRECISION BUILD', desc: 'Tightly engineered tolerances for smooth everyday operation' },
        { title: 'REFINED FINISH', desc: 'Multi-layer tactile coating resists scratches and smudges' },
        { title: 'ALL-DAY READY', desc: 'Compact ergonomic form built for commute, desk and travel' },
      ],
      callouts: [
        { part: 'Refined Body Finish', spec: 'Scratch-resistant tactile coat' },
        { part: 'Precision Mechanism', spec: 'Smooth firm daily action' },
        { part: 'Ergonomic Contours', spec: 'Clean chamfered comfort grip' },
      ],
      scenes: [
        { title: 'DAILY COMMUTE', desc: 'Pocket-ready and effortless on the move' },
        { title: 'MODERN DESK', desc: 'Clean industrial form elevates any workspace' },
      ],
      specs: [
        { label: 'Build Quality', value: 'Precision molded body' },
        { label: 'Surface Finish', value: 'Wear-resistant fine coat' },
        { label: 'Daily Use', value: 'Commute / Work / Travel' },
        { label: 'Inspection', value: 'Multi-point QC verified' },
      ],
      badges: [
        { title: 'STRICT QC', desc: 'Inspected piece by piece' },
        { title: 'SAFE PACKING', desc: 'Protected transit delivery' },
        { title: 'FAST SUPPORT', desc: 'Responsive seller service' },
      ],
    },
  },
  food: {
    zh: {
      subtitle: '严选真实原材与地道风味，每一口都清爽回甘',
      bullets: [
        { title: '真材实料', desc: '严选地道原材配比，风味纯正自然不腻口' },
        { title: '锁鲜工艺', desc: '洁净灌装与密封锁鲜，留住饱满本味香气' },
        { title: '即开即享', desc: '佐餐解腻、冰镇畅饮与午后小憩皆相宜' },
      ],
      callouts: [
        { part: '密封锁鲜瓶口/封口', spec: '严密锁住原香，便携防漏' },
        { part: '清透真实质地', spec: '色泽自然诱人，口感清爽' },
        { part: '真实标签与配料', spec: '信息清晰透明，吃得放心' },
      ],
      scenes: [
        { title: '冰镇畅享', desc: '冷藏加冰后风味更清爽解腻' },
        { title: '佐餐聚会', desc: '火锅烧烤与日常三餐的绝佳搭档' },
      ],
      specs: [
        { label: '风味特色', value: '原材本味 · 清爽回甘' },
        { label: '饮用建议', value: '常温或冰镇口感更佳' },
        { label: '储存方式', value: '阴凉干燥处避光保存' },
        { label: '品质管控', value: '规范生产 · 批次留样检验' },
      ],
      badges: [
        { title: '严选原料', desc: '源头把控真实风味' },
        { title: '洁净封装', desc: '严密防漏安心运输' },
        { title: '新鲜直发', desc: '现货发出品质稳定' },
      ],
    },
    en: {
      subtitle: 'Selected authentic ingredients crafted for pure natural flavor',
      bullets: [
        { title: 'REAL INGREDIENTS', desc: 'Balanced authentic recipe with clean, refreshing taste' },
        { title: 'FRESHNESS SEALED', desc: 'Hygienic sealed craft locks in rich original aroma' },
        { title: 'READY ANYTIME', desc: 'Ideal chilled, paired with meals, or shared with friends' },
      ],
      callouts: [
        { part: 'Airtight Seal Cap', spec: 'Locks in fresh aroma cleanly' },
        { part: 'Authentic Texture', spec: 'Rich natural color & clarity' },
        { part: 'Clean Label Info', spec: 'Transparent quality ingredients' },
      ],
      scenes: [
        { title: 'SERVE CHILLED', desc: 'Crisp, refreshing lift on warm days' },
        { title: 'MEAL PAIRING', desc: 'Balances rich savory dishes effortlessly' },
      ],
      specs: [
        { label: 'Taste Profile', value: 'Crisp, balanced & authentic' },
        { label: 'Serving Tip', value: 'Best enjoyed chilled or over ice' },
        { label: 'Storage', value: 'Cool, dry place away from sun' },
        { label: 'Quality Control', value: 'Batch-checked sealed craft' },
      ],
      badges: [
        { title: 'SELECTED ORIGIN', desc: 'Carefully sourced ingredients' },
        { title: 'SEALED FRESH', desc: 'Secure leak-proof packing' },
        { title: 'TRUSTED BATCH', desc: 'Consistent quality standards' },
      ],
    },
  },
  beauty: {
    zh: {
      subtitle: '细腻亲肤质地与考究瓶身工艺，每日轻奢呵护',
      bullets: [
        { title: '温和亲肤', desc: '质地轻盈易吸收，早晚日常护肤皆舒适' },
        { title: '精致瓶身', desc: '顺手取用控制用量，洁净卫生不浪费' },
        { title: '四季常备', desc: '通勤妆前打底与夜间修护皆从容贴合' },
      ],
      callouts: [
        { part: '精准取用瓶口', spec: '干净控量，取用顺手' },
        { part: '质感瓶身容器', spec: '避光防漏，精致便携' },
        { part: '细腻亲肤质地', spec: '清爽不粘腻，延展顺滑' },
      ],
      scenes: [
        { title: '晨间妆前', desc: '快速吸收贴妆，状态清爽自然' },
        { title: '夜间呵护', desc: '温和舒缓滋润，享受静谧仪式感' },
      ],
      specs: [
        { label: '质地触感', value: '轻盈水润 · 易于延展' },
        { label: '适用时段', value: '早晚日常护肤皆宜' },
        { label: '使用建议', value: '洁面后取适量轻拍吸收' },
        { label: '保存方式', value: '置于阴凉避光处密封保存' },
      ],
      badges: [
        { title: '温和配方', desc: '注重日常亲肤体验' },
        { title: '严密封装', desc: '防漏缓冲稳妥送达' },
        { title: '品质核验', desc: '批次清晰安心使用' },
      ],
    },
    en: {
      subtitle: 'Silky skin-loving texture crafted for effortless daily ritual',
      bullets: [
        { title: 'GENTLE FORMULA', desc: 'Lightweight silky feel absorbs smoothly without heaviness' },
        { title: 'CLEAN DISPENSER', desc: 'Controlled hygienic application with zero mess' },
        { title: 'DAILY RITUAL', desc: 'Layers smoothly under makeup or evening skincare' },
      ],
      callouts: [
        { part: 'Precision Applicator', spec: 'Clean, controlled dispensing' },
        { part: 'Protective Vessel', spec: 'Leak-safe travel-ready bottle' },
        { part: 'Silky Texture', spec: 'Fast-absorbing gentle finish' },
      ],
      scenes: [
        { title: 'MORNING PREP', desc: 'Smooth lightweight base before makeup' },
        { title: 'EVENING CARE', desc: 'Calming hydration to unwind at night' },
      ],
      specs: [
        { label: 'Texture', value: 'Lightweight silky finish' },
        { label: 'Routine', value: 'Morning & evening daily care' },
        { label: 'Application', value: 'Apply evenly to clean skin' },
        { label: 'Storage', value: 'Keep sealed in cool shade' },
      ],
      badges: [
        { title: 'SKIN FRIENDLY', desc: 'Crafted for daily comfort' },
        { title: 'SEALED VESSEL', desc: 'Leak-resistant protective pack' },
        { title: 'BATCH CHECKED', desc: 'Strict quality verification' },
      ],
    },
  },
  other: {
    zh: {
      subtitle: '考究材质与实用结构并重，细节之处见真章',
      bullets: [
        { title: '甄选材质', desc: '用料扎实细腻，触感温润且耐用抗磨损' },
        { title: '精工细节', desc: '边缘与衔接处细致打磨，经得起近距离细看' },
        { title: '顺手实用', desc: '贴合日常高频使用习惯，省心又显格调' },
      ],
      callouts: [
        { part: '主体核心材质', spec: '质感细腻扎实，长久耐用' },
        { part: '细节工艺处理', spec: '平整顺滑收口，做工工整' },
        { part: '人性化结构设计', spec: '顺手贴合，日常使用省心' },
      ],
      scenes: [
        { title: '日常随用', desc: '自然融入每天的高频生活细节' },
        { title: '精致格调', desc: '自用舒心，送礼亦显体面质感' },
      ],
      specs: [
        { label: '产品特点', value: '精工质感 · 实用耐看' },
        { label: '细节工艺', value: '平整顺滑精修打磨' },
        { label: '适用场景', value: '日常居家 / 通勤 / 礼赠' },
        { label: '品控标准', value: '出货前逐件外观复检' },
      ],
      badges: [
        { title: '匠心品控', desc: '逐件核验材质与做工' },
        { title: '稳妥打包', desc: '严密防护安心送达' },
        { title: '省心服务', desc: '售前售后及时响应' },
      ],
    },
    en: {
      subtitle: 'Thoughtful materials and refined craft built for everyday use',
      bullets: [
        { title: 'SELECTED MATERIAL', desc: 'Durable tactile build crafted to stay refined over time' },
        { title: 'FINE CRAFTSMANSHIP', desc: 'Clean seams and smooth edges built for close inspection' },
        { title: 'EVERYDAY UTILITY', desc: 'Designed around real daily comfort and clean aesthetics' },
      ],
      callouts: [
        { part: 'Core Material', spec: 'Durable refined tactile finish' },
        { part: 'Precision Seams', spec: 'Cleanly aligned craft details' },
        { part: 'Ergonomic Form', spec: 'Comfortable practical handling' },
      ],
      scenes: [
        { title: 'EVERYDAY LIVING', desc: 'Fits seamlessly into your daily routine' },
        { title: 'THOUGHTFUL GIFT', desc: 'Refined finish ready for daily joy' },
      ],
      specs: [
        { label: 'Craft Focus', value: 'Clean refined build' },
        { label: 'Finish', value: 'Smooth durable surface' },
        { label: 'Versatility', value: 'Home / Commute / Gift' },
        { label: 'Quality Check', value: 'Piece-by-piece inspection' },
      ],
      badges: [
        { title: 'QUALITY CHECKED', desc: 'Verified before dispatch' },
        { title: 'SAFE DELIVERY', desc: 'Secure protective packaging' },
        { title: 'RELIABLE CARE', desc: 'Responsive customer support' },
      ],
    },
  },
};

function pickCatCopy(catId, isZh) {
  const bucket = CATEGORY_DETAIL_COPY[catId] || CATEGORY_DETAIL_COPY.other;
  return isZh ? bucket.zh : bucket.en;
}

function buildPanelContent(segId, product, { lang, detailSpecs = [], aiPanel = null }) {
  const isZh = /^zh/i.test(String(lang || ''));
  const catId = product?.analysis?.category || guessCategory(`${product?.title || ''} ${(product?.sellingPoints || []).join(' ')} ${product?.rawText || ''}`);
  const fallback = pickCatCopy(catId, isZh);
  const rawPoints = [
    ...(Array.isArray(product?.sellingPoints) ? product.sellingPoints : []),
    ...(Array.isArray(product?.analysis?.selling_points) ? product.analysis.selling_points : []),
  ]
    .map((s) => String(s || '').trim())
    .filter((s) => s.length >= 2 && s.length <= 28);
  const uniqPoints = [...new Set(rawPoints)];
  const rawDiffs = (Array.isArray(product?.analysis?.differences) ? product.analysis.differences : [])
    .map((s) => String(s || '').trim())
    .filter((s) => s.length >= 2 && s.length <= 36);

  const subtitle = String(aiPanel?.subtitle || fallback.subtitle || '').trim();
  const bullets = Array.isArray(aiPanel?.bullets) && aiPanel.bullets.length >= 2
    ? aiPanel.bullets.slice(0, 3)
    : fallback.bullets.map((b, idx) => ({
        title: (isZh && uniqPoints[idx] ? uniqPoints[idx].slice(0, 10) : b.title),
        desc: (isZh && rawDiffs[idx] ? rawDiffs[idx].slice(0, 24) : b.desc),
      }));
  const callouts = Array.isArray(aiPanel?.callouts) && aiPanel.callouts.length >= 2
    ? aiPanel.callouts.slice(0, 3)
    : fallback.callouts;
  const scenes = Array.isArray(aiPanel?.scenes) && aiPanel.scenes.length >= 2
    ? aiPanel.scenes.slice(0, 2)
    : fallback.scenes;
  const badges = Array.isArray(aiPanel?.badges) && aiPanel.badges.length >= 2
    ? aiPanel.badges.slice(0, 3)
    : fallback.badges;
  const userSpecs = (detailSpecs || [])
    .filter((d) => d && d.label && String(d.value || '').trim())
    .slice(0, 5)
    .map((d) => ({ label: String(d.label).trim(), value: String(d.value).trim() }));
  const specs = userSpecs.length >= 2
    ? userSpecs
    : (Array.isArray(aiPanel?.specs) && aiPanel.specs.length >= 2 ? aiPanel.specs.slice(0, 5) : fallback.specs);

  const fmtBullets = (list) => list.map((b, i) => `(${i + 1}) ${b.title} — ${b.desc}`).join(' | ');
  const fmtCallouts = (list) => list.map((c, i) => `Pointer ${i + 1} -> [${c.part}: ${c.spec}]`).join(' | ');
  const fmtCalloutsZh = (list) => list.map((c, i) => `引线${i + 1}指向真实部位「${c.part}」标注「${c.spec}」`).join('；');
  const fmtSpecs = (list) => list.map((s) => `${s.label}: ${s.value}`).join(' | ');
  const fmtScenes = (list) => list.map((s, i) => `Frame ${i + 1} [${s.title} — ${s.desc}]`).join(' | ');
  const fmtBadges = (list) => list.map((b, i) => `Column ${i + 1} [${b.title} — ${b.desc}]`).join(' | ');

  switch (segId) {
    case 'brand':
      return {
        zh: `副标题「${subtitle}」；3 枚核心亮点标签：${bullets.map((b) => b.title).join(' / ')}`,
        en: `Subtitle: "${subtitle}"; 3 clean icon benefit pills: ${bullets.map((b) => b.title).join(' / ')}.`,
      };
    case 'selling':
      return {
        zh: `副标题「${subtitle}」；3 条带极简线性图标的编号卖点模块：${fmtBullets(bullets)}`,
        en: `Subtitle: "${subtitle}"; 3 numbered icon feature blocks (01/02/03): ${fmtBullets(bullets)}.`,
      };
    case 'detail':
      return {
        zh: `副标题「${subtitle}」；左上角 3 条极简线性图标说明：${fmtBullets(bullets)}；产品本体拉出 3 条极细建筑感引线+圆点锚点标注：${fmtCalloutsZh(callouts)}`,
        en: `Subtitle: "${subtitle}"; Upper-left 3 minimalist line-icon rows: ${fmtBullets(bullets)}; 3 thin crisp architectural pointer lines with tiny anchor dots pointing directly to real physical parts of the product: ${fmtCallouts(callouts)}.`,
      };
    case 'feature':
      return {
        zh: `副标题「${subtitle}」；品质背书信息卡 3 项：${fmtBadges(badges)}`,
        en: `Subtitle: "${subtitle}"; Quality assurance card items: ${fmtBadges(badges)}.`,
      };
    case 'scene':
      return {
        zh: `副标题「${subtitle}」；2 张圆角场景分格图及说明：${scenes.map((s, i) => `场景${i + 1}「${s.title}：${s.desc}」`).join('；')}`,
        en: `Subtitle: "${subtitle}"; 2 rounded lifestyle photo frames with labels: ${fmtScenes(scenes)}.`,
      };
    case 'spec':
      return {
        zh: `副标题「${subtitle}」；高对比双列产品参数表：${fmtSpecs(specs)}`,
        en: `Subtitle: "${subtitle}"; High-contrast 2-column specification table rows: ${fmtSpecs(specs)}.`,
      };
    case 'guide':
      return {
        zh: `副标题「${subtitle}」；3 张 01/02/03 步骤与细节卡片：${fmtBullets(bullets)}`,
        en: `Subtitle: "${subtitle}"; 3 aligned step/detail cards (01/02/03): ${fmtBullets(bullets)}.`,
      };
    case 'reason':
    default:
      return {
        zh: `副标题「${subtitle}」；底部 3 栏横向极简线性图标保障模块：${badges.map((b) => `「${b.title}：${b.desc}」`).join(' ｜ ')}`,
        en: `Subtitle: "${subtitle}"; Bottom 3-column horizontal line-icon trust bar: ${fmtBadges(badges)}.`,
      };
  }
}

const SEG_BY_ID = Object.fromEntries(DETAIL_SEGMENTS.map((s) => [s.id, s]));

/** 按用户选择的屏数（2–8 屏）与是否上传了执照/证书，智能编排详情页动线 */
export function selectDetailSegments(count = 6, { hasCert = false } = {}) {
  const n = Math.max(2, Math.min(8, Math.round(Number(count) || 6)));
  const orderWithCert = {
    2: ['brand', 'feature'],
    3: ['brand', 'selling', 'feature'],
    4: ['brand', 'selling', 'feature', 'scene'],
    5: ['brand', 'selling', 'detail', 'feature', 'scene'],
    6: ['brand', 'selling', 'detail', 'feature', 'scene', 'reason'],
    7: ['brand', 'selling', 'detail', 'feature', 'scene', 'spec', 'reason'],
    8: ['brand', 'selling', 'detail', 'feature', 'scene', 'spec', 'guide', 'reason'],
  };
  const orderNoCert = {
    2: ['brand', 'selling'],
    3: ['brand', 'selling', 'scene'],
    4: ['brand', 'selling', 'detail', 'scene'],
    5: ['brand', 'selling', 'detail', 'scene', 'reason'],
    6: ['brand', 'selling', 'detail', 'feature', 'scene', 'reason'],
    7: ['brand', 'selling', 'detail', 'feature', 'scene', 'spec', 'reason'],
    8: ['brand', 'selling', 'detail', 'feature', 'scene', 'spec', 'guide', 'reason'],
  };
  const ids = (hasCert ? orderWithCert[n] : orderNoCert[n]) || orderNoCert[6];
  return ids.map((id) => SEG_BY_ID[id]).filter(Boolean);
}

/** 详情页计划：支持自选屏数、营业执照/证书定向嵌入、单语种极简文案与多样化视觉风格 */
export function detailPlan(
  product,
  {
    platform = {},
    lang = 'en',
    promptLang = 'en',
    needModel = false,
    brandName = '',
    hasBrandLogo = false,
    detailSpecs = [],
    certNote = '',
    hasCertImages = false,
    count = 6,
    stylePreset = 'auto',
    aiPanels = null,
  } = {}
) {
  const w = Math.round(platform.w || 800);
  const h = Math.round(w * 1.4);
  const displayTitle = sanitizeDisplayTitle(product.title, product.analysis?.categoryName || '') || '精选好物';
  const safeProduct = { ...product, title: displayTitle };
  const specsText = (detailSpecs || [])
    .filter((d) => d && d.label && String(d.value || '').trim())
    .slice(0, 4)
    .map((d) => `${d.label}: ${String(d.value).trim()}`)
    .join(' / ');
  const hasCert = Boolean(hasCertImages || String(certNote || '').trim());
  const chosenSegments = selectDetailSegments(count, { hasCert });
  const isChineseTarget = /^zh/i.test(String(lang || ''));

const DETAIL_HEAD_I18N = {
  es: { brand: 'CALIDAD PREMIUM', selling: 'PUNTOS CLAVE', detail: 'DETALLE DE ARTESANIA', feature: 'CALIDAD VERIFICADA', scene: 'PARA CADA MOMENTO', reason: 'COMPRA CON CONFIANZA', spec: 'ESPECIFICACIONES', guide: 'GUIA DE USO' },
  ja: { brand: '上質なクラフト', selling: '3つの特長', detail: 'ディテール解剖', feature: '安心の品質基準', scene: '毎日に寄り添う', reason: '安心のサポート', spec: '製品仕様', guide: '使い方ガイド' },
  ko: { brand: '프리미엄 퀄리티', selling: '핵심 포인트', detail: '디테일 해부', feature: '검증된 품질', scene: '일상의 모든 순간', reason: '안심 보증', spec: '제품 사양', guide: '사용 가이드' },
  th: { brand: 'คุณภาพระดับพรีเมียม', selling: 'จุดเด่นสำคัญ', detail: 'เจาะลึกรายละเอียด', feature: 'มาตรฐานรับรอง', scene: 'เหมาะกับทุกช่วงเวลา', reason: 'มั่นใจทุกคำสั่งซื้อ', spec: 'ข้อมูลจำเพาะ', guide: 'วิธีใช้งาน' },
  vi: { brand: 'CHAT LUONG CAO CAP', selling: 'DIEM NOI BAT', detail: 'CHI TIET CHE TAC', feature: 'CHAT LUONG KIEM DINH', scene: 'CHO MOI KHOANH KHAC', reason: 'AN TAM LUA CHON', spec: 'THONG SO SAN PHAM', guide: 'HUONG DAN SU DUNG' },
  fr: { brand: 'QUALITE PREMIUM', selling: 'POINTS FORTS', detail: 'DETAILS DE FINITION', feature: 'QUALITE VERIFIEE', scene: 'AU QUOTIDIEN', reason: 'ACHAT EN CONFIANCE', spec: 'SPECIFICATIONS', guide: 'GUIDE PRATIQUE' },
  de: { brand: 'PREMIUM QUALITAT', selling: 'KERNVORTEILE', detail: 'DETAILANSICHT', feature: 'GEPRUFTE QUALITAT', scene: 'FUR JEDEN MOMENT', reason: 'SICHER BESTELLEN', spec: 'SPEZIFIKATIONEN', guide: 'ANWENDUNG' },
  pt: { brand: 'QUALIDADE PREMIUM', selling: 'DESTAQUES', detail: 'DETALHES DE ACABAMENTO', feature: 'QUALIDADE VERIFICADA', scene: 'PARA CADA MOMENTO', reason: 'COMPRA SEGURA', spec: 'ESPECIFICACOES', guide: 'GUIA DE USO' },
  id: { brand: 'KUALITAS PREMIUM', selling: 'KEUNGGULAN UTAMA', detail: 'DETAIL PENGERJAAN', feature: 'KUALITAS TERUJI', scene: 'UNTUK SETIAP MOMEN', reason: 'BELANJA TENANG', spec: 'SPESIFIKASI PRODUK', guide: 'PANDUAN PRAKTIS' },
  ms: { brand: 'KUALITI PREMIUM', selling: 'KELEBIHAN UTAMA', detail: 'PERINCIAN HALUS', feature: 'KUALITI TERJAMIN', scene: 'UNTUK SETIAP DETIK', reason: 'PILIHAN YAKIN', spec: 'SPESIFIKASI PRODUK', guide: 'PANDUAN MUDAH' },
  ru: { brand: 'ПРЕМИУМ КАЧЕСТВО', selling: 'КЛЮЧЕВЫЕ ПРЕИМУЩЕСТВА', detail: 'ДЕТАЛИ ИСПОЛНЕНИЯ', feature: 'ПРОВЕРЕННОЕ КАЧЕСТВО', scene: 'НА КАЖДЫЙ ДЕНЬ', reason: 'УВЕРЕННЫЙ ВЫБОР', spec: 'ХАРАКТЕРИСТИКИ', guide: 'ПРОСТОЕ ИСПОЛЬЗОВАНИЕ' },
  ar: { brand: 'جودة فاخرة', selling: 'المزايا الرئيسية', detail: 'تفاصيل الصنع الدقيقة', feature: 'جودة معتمدة', scene: 'لكل لحظة يومية', reason: 'اختيار مطمئن', spec: 'المواصفات الفنية', guide: 'دليل الاستخدام' },
};

  return chosenSegments.map((seg, i) => {
    const isCertPanel = seg.id === 'feature';
    const isSpecPanel = seg.id === 'spec' || seg.id === 'detail';
    const baseLang = String(lang || 'en').toLowerCase().split('-')[0];
    const aiPanel = aiPanels && typeof aiPanels === 'object' ? (aiPanels[seg.id] || null) : null;
    const aiHeadline = String(aiPanel?.headline || '').trim().slice(0, 32);
    const shortHeadline = aiHeadline || (
      isChineseTarget
        ? String(seg.headZh(safeProduct) || '').slice(0, 14)
        : baseLang === 'en'
        ? seg.headEn(safeProduct)
        : (DETAIL_HEAD_I18N[baseLang]?.[seg.id] || '')
    );
    const panelContent = buildPanelContent(seg.id, safeProduct, { lang, detailSpecs, aiPanel });
    const cleanBrand = sanitizeBrandName(brandName);
    return {
      id: seg.id,
      index: i + 1,
      title: seg.title,
      copy: shortHeadline,
      panelSummary: isChineseTarget ? panelContent.zh : panelContent.en,
      w,
      h,
      prompt: promptFor('detail', {
        title: displayTitle,
        categoryName: product.analysis?.categoryName || '',
        seg: i + 1,
        segTitle: `${seg.title}：${seg.ask}`,
        segFocus: seg.focus,
        spec: product.visualSpec || {},
        analysis: product.analysis || {},
        platform,
        w,
        h,
        lang: promptLang,
        targetLang: lang,
        copyText: shortHeadline,
        panelContentZh: panelContent.zh,
        panelContentEn: panelContent.en,
        brandName: cleanBrand,
        hasBrandLogo,
        detailSpecsText: isSpecPanel ? specsText : '',
        certNote: isCertPanel ? certNote : '',
        hasCertImages: isCertPanel ? hasCertImages : false,
        isCertPanel,
        isDetail: true,
        stylePreset,
        needModel: seg.id === 'scene' ? needModel : false,
      }),
    };
  });
}

/** 默认建议询问模特的类目 */
export const MODEL_CATEGORIES = new Set(['apparel', 'beauty', 'home', 'sport', 'jewel']);
