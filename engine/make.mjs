/**
 * 自然语言 → 可渲染的项目骨架。
 *
 * 目标不是"凭空生成文案"，而是把一句话翻译成**结构正确、风格正确、运镜正确**的骨架：
 *   时长 → 镜头数；关键词 → 风格包；题材 → 叙事模式；模式 → 段落角色；
 *   角色 → 运镜与转场。文案留空位，由人或 agent 填。
 *
 * 这样即使没有 API key，也能把"我想做一条赛博朋克风格的 40 秒视频"变成能跑的东西。
 */

/** 关键词 → 风格包 id（与 styles/packs.mjs 对齐） */
const STYLE_RULES = [
  ['赛博朋克', 'cyberpunk'],
  ['赛博', 'cyberpunk'], ['霓虹', 'cyberpunk'], ['科技', 'cyberpunk'],
  ['水墨', 'ink-wash'], ['国风', 'ink-wash'], ['古诗', 'ink-wash'], ['山水', 'ink-wash'],
  ['像素', 'pixel'], ['8bit', 'pixel'], ['复古游戏', 'pixel'],
  ['动漫', 'anime-cel'], ['二次元', 'anime-cel'], ['青春', 'anime-cel'],
  ['电影', 'dusk-teal'], ['影视', 'dusk-teal'], ['叙事', 'dusk-teal'],
  ['黏土', 'clay'], ['手作', 'clay'], ['可爱', 'clay'],
  ['木刻', 'woodcut'], ['版画', 'woodcut'], ['印刷', 'risograph'], ['丝网', 'risograph'],
  ['高级', 'atelier'], ['简洁', 'atelier'], ['编辑', 'atelier'], ['claude', 'atelier'],
];

/** 题材 → 叙事模式 */
const MODE_RULES = [
  [/故事|寓言|从前|一个人/, 'fable'],
  [/悬念|夜|孤独|诗/, 'nocturne'],
  [/拆解|为什么|原理|机制|讲清楚|科普/, 'deconstruct'],
  [/观点|看法|评论|我认为/, 'essay'],
];

/** 模式 → 段落角色顺序（与 modes.mjs 的结构预算一致） */
const ROLE_PLAN = {
  deconstruct: ['hook', 'question', 'unfold', 'evidence', 'turn', 'answer', 'limits'],
  essay: ['scene', 'drift', 'anchor', 'return'],
  nocturne: ['atmosphere', 'question', 'unfold', 'turn', 'linger'],
  fable: ['setting', 'turn', 'escalate', 'twist', 'moral'],
};

/** 每种角色配一个运镜 + 转场，符合"一个镜头只做一件事" */
const ROLE_CAMERA = {
  hook: ['冲击入画，立刻定住', 'cut'],
  atmosphere: ['缓慢横摇，扫过整片空间', 'dissolve'],
  setting: ['固定机位缓慢推近，从全景收到中景', 'dissolve'],
  question: ['固定机位，只做极轻的浮动', 'cut'],
  unfold: ['缓慢横移跟拍，前景掠过', 'cut'],
  evidence: ['机位不动，焦点从前移到后', 'cut'],
  turn: ['机位缓慢升起，视角转为轻微俯视', 'cut'],
  escalate: ['快速推近，情绪抬高', 'cut'],
  twist: ['冲击入画，接一次定格', 'flash'],
  answer: ['缓慢拉远，露出全貌', 'dissolve'],
  limits: ['固定机位，几乎不动', 'dissolve'],
  moral: ['缓慢拉远，主体渐小', 'dissolve'],
  drift: ['缓慢横摇', 'dissolve'],
  anchor: ['缓慢推近', 'cut'],
  return: ['缓慢拉远', 'dissolve'],
  linger: ['固定机位，几乎不动', 'dissolve'],
};

export function parsePrompt(prompt) {
  const text = String(prompt ?? '').trim();
  if (!text) throw new Error('请给一句话描述，例如：做一条 40 秒的赛博朋克视频，讲清楚短视频前三秒为什么重要');

  const secondsMatch = text.match(/(\d+)\s*秒/);
  const minutesMatch = text.match(/(\d+)\s*分钟/);
  let seconds = secondsMatch ? Number(secondsMatch[1]) : minutesMatch ? Number(minutesMatch[1]) * 60 : 45;
  seconds = Math.max(12, Math.min(180, seconds));

  const style = STYLE_RULES.find(([keyword]) => text.toLowerCase().includes(keyword.toLowerCase()))?.[1] ?? 'atelier';
  const mode = MODE_RULES.find(([pattern]) => pattern.test(text))?.[1] ?? 'deconstruct';

  // 主题：去掉风格词、时长词、指令词，剩下的当标题
  let topic = text.replace(/(\d+)\s*(秒|分钟)/g, '');
  // 只删指令词，别删"短视频"这类主题词
  topic = topic.replace(/做一条|做一个|帮我|生成一条|生成|讲清楚|讲讲|讲一下|关于|这个|风格/g, ' ');
  // 风格词按长度倒序剥，避免"赛博朋克"被"赛博"切掉一半
  const keywords = [...STYLE_RULES].map(([keyword]) => keyword).sort((a, b) => b.length - a.length);
  for (const keyword of keywords) topic = topic.replaceAll(keyword, '');
  topic = topic.replace(/[，,。；;]+/g, ' ').replace(/视频|一条|的/g, ' ').replace(/\s+/g, ' ').trim() || '未命名主题';

  return {prompt: text, seconds, style, mode, topic};
}

/**
 * 生成项目 JSON。文案是占位句，结构、风格、运镜、转场都是真的。
 */
export function makeProject(prompt, {fps = 30} = {}) {
  const {seconds, style, mode, topic} = parsePrompt(prompt);
  const roles = ROLE_PLAN[mode] ?? ROLE_PLAN.deconstruct;
  const perScene = Math.max(3, Math.round(seconds / roles.length));
  const scenes = roles.map((role, index) => {
    const [action, transition] = ROLE_CAMERA[role] ?? ['固定机位', 'cut'];
    return {
      id: `${role}-${index + 1}`,
      durationSeconds: perScene,
      eyebrow: `第 ${index + 1} 段`,
      heading: `${topic}：${roleLabel(role)}`,
      emphasis: roleLabel(role),
      description: '这里写这一段的结论句（一句话说完）。',
      keyPoints: [],
      caveat: '占位内容，请替换为真实信息与来源。',
      sourceIds: ['placeholder'],
      motion: 'reveal',
      anchor: 'overlay',
      direction: {role, subject: topic, action, takeaway: '这一段要让观众记住什么'},
      narration: [{text: `这里是第${numberToHan(index + 1)}段的讲解，请替换成真实内容。`, evidence: {kind: 'transition', sourceIds: []}}],
      visual: {type: 'illustration', layers: [{kind: 'ground', y: 0.72, color: '#1B1B18', opacity: 0.9}]},
    };
  });

  return {
    version: 1,
    id: `make-${Date.now().toString(36)}`,
    title: topic,
    domain: '自建选题',
    audience: '目标观众',
    mode,
    style: {pack: style, motion: 'calm'},
    width: 1080,
    height: 1920,
    fps,
    targetDurationSeconds: perScene * scenes.length,
    voice: {mode: 'none'},
    subtitles: {enabled: true, fontSize: 32},
    sources: [{id: 'placeholder', title: '待补来源', url: 'https://example.com', supports: '占位来源，替换成真实出处。'}],
    scenes,
  };
}

function roleLabel(role) {
  const map = {
    hook: '开场钩子', question: '提出问题', unfold: '展开', evidence: '证据', turn: '转折',
    answer: '给出答案', limits: '边界', scene: '场景', drift: '游移', anchor: '落点', return: '回收',
    atmosphere: '氛围', linger: '余韵', setting: '背景', escalate: '升级', twist: '反转', moral: '寓意',
  };
  return map[role] ?? role;
}

function numberToHan(n) {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  return digits[n] ?? String(n);
}
