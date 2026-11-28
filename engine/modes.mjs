/**
 * 叙事模式（narrative modes）。
 *
 * 一个模式 = 一份可执行的结构预算：段落角色、时长配比、镜头数、语速、钩子句式、收尾方式。
 * 它回答"这条视频怎么讲"，风格包回答"它长什么样"，动效语法回答"画面怎么动"。三者正交。
 */
import {z} from 'zod';

const role = (role, share, purpose, o = {}) => ({
  role, share, purpose,
  visualHint: o.visualHint ?? '',
  evidence: o.evidence ?? ['fact', 'analogy', 'question', 'transition'],
  required: o.required ?? true,
  grammar: o.grammar ?? null,
});

const mode = (id, label, tags, o) => ({
  version: 1,
  id,
  label,
  tags: [...tags],
  premise: o.premise,
  useWhen: o.useWhen,
  structure: o.structure.map(s => ({visualHint: '', evidence: ['fact', 'analogy', 'question', 'transition'], required: true, grammar: null, ...s})),
  pacing: {
    sceneSecondsRange: [3, 12],
    cutsPerMinute: 14,
    sceneCountRange: [4, 14],
    ...o.pacing,
  },
  duration: {minSeconds: 15, maxSeconds: 180, idealSeconds: 45, ...o.duration},
  defaults: {
    stylePack: 'editorial',
    narrationPreset: 'neutral',
    aspect: '9:16',
    ...o.defaults,
  },
  caption: {maxCharsPerLine: 16, maxLines: 2, ...o.caption},
  hookPatterns: [...(o.hookPatterns ?? [])],
  ending: {type: 'callback', hint: '', ...o.ending},
  avoid: [...(o.avoid ?? [])],
  preferredStyles: [...(o.preferredStyles ?? [])],
});

const MODE_LIST = [
  mode('nocturne', '夜曲', ['slow', 'atmospheric', 'literary', 'vertical'], {
    premise: '把一个概念放在夜色里慢慢展开：先给氛围，再给问题，只在结尾给出安静的答案。',
    useWhen: '抽象概念、哲思、宇宙与时间、需要"余味"的单点内容。',
    structure: [
      role('atmosphere', 0.15, '用一个可凝视的画面建立情绪，不解释任何东西', {visualHint: '单一大画面，运动极慢，字幕最多一行', evidence: ['transition'], grammar: 'reveal'}),
      role('question', 0.15, '提出一个具体、能回答的问题', {visualHint: '问题本身成为画面主体', evidence: ['question'], grammar: 'emphasis'}),
      role('unfold', 0.42, '分 2–3 步展开机制，每步只推进一个变量', {visualHint: '同一对象连续变化，不换主体', grammar: 'scale'}),
      role('turn', 0.16, '给出反直觉的转折或边界条件', {visualHint: '对照画面：直觉 vs 实际', grammar: 'compare'}),
      role('linger', 0.12, '回到开头的画面，用一句话收束', {visualHint: '复现首镜构图', evidence: ['transition'], grammar: 'reveal'}),
    ],
    pacing: {sceneSecondsRange: [6, 16], cutsPerMinute: 7, sceneCountRange: [4, 8]},
    duration: {minSeconds: 30, maxSeconds: 180, idealSeconds: 70},
    defaults: {stylePack: 'ink-wash', narrationPreset: 'documentary', aspect: '9:16'},
    caption: {maxCharsPerLine: 14, maxLines: 2},
    hookPatterns: [
      '如果{subject}不是你想的那样呢？',
      '{subject}，是宇宙留给我们的一个慢镜头。',
      '先别急着理解{subject}，先看着它。',
      '关于{subject}，有个细节几乎没人提。',
    ],
    ending: {type: 'callback', hint: '回到开场的画面或句子，不要加总结陈词，不要加行动号召。'},
    avoid: ['快速剪辑', '连续感叹号', '每句都抛结论', '结尾强行升华'],
    preferredStyles: ['ink-wash', 'aurora', 'film', 'zen', 'celadon', 'noir'],
  }),
  mode('fable', '寓言', ['story', 'allegory', 'character', 'moral'], {
    premise: '用一个短故事承载一个道理：主角、选择、后果，最后点破但不说教。',
    useWhen: '社会现象、人性、决策与博弈、需要"好记"的观点。',
    structure: [
      role('once', 0.12, '设定主角与处境，一句话说清', {visualHint: '角色以剪影或象征物出现', evidence: ['transition'], grammar: 'reveal'}),
      role('turn', 0.20, '出现变化或诱惑，打破平衡', {visualHint: '新增一个元素改变构图', grammar: 'compare'}),
      role('complication', 0.28, '选择被执行，代价开始显现', {visualHint: '同一场景内累积变化，不切走', grammar: 'sequence'}),
      role('consequence', 0.22, '结果落地，与预期不同', {visualHint: '回到开场构图但状态已变', grammar: 'compare'}),
      role('moral', 0.18, '点破道理，但保留一句不确定', {visualHint: '画面留白，文字极简', evidence: ['analogy'], grammar: 'emphasis'}),
    ],
    pacing: {sceneSecondsRange: [4, 11], cutsPerMinute: 12, sceneCountRange: [5, 10]},
    duration: {minSeconds: 25, maxSeconds: 150, idealSeconds: 55},
    defaults: {stylePack: 'paper', narrationPreset: 'documentary', aspect: '9:16'},
    caption: {maxCharsPerLine: 15, maxLines: 2},
    hookPatterns: [
      '有个地方，{subject}是反过来的。',
      '他做对了一切，除了{subject}。',
      '假设你只有一次机会，你会选{subject}吗？',
      '{subject}这件事，古人早就讲明白了。',
    ],
    ending: {type: 'moral', hint: '道理用一句陈述句给出；可以留一个反问，但不要给三个结论。'},
    avoid: ['说教式排比', '主角没有具体动作', '结局与铺垫无关'],
    preferredStyles: ['paper', 'woodcut', 'ukiyo-e', 'collage', 'gongbi', 'dossier'],
  }),
  mode('documentary', '纪录', ['evidence', 'serious', 'longform'], {
    premise: '用可核验的证据推进：现象、资料、机制、不确定性，最后收束到可检验的结论。',
    useWhen: '科学、历史、调查、需要出处与严谨性的内容。',
    structure: [
      role('hook', 0.10, '给一个反直觉但真实的现象', {visualHint: '真实数据或影像，不用装饰', grammar: 'reveal'}),
      role('setup', 0.16, '交代范围、时间、已知条件', {visualHint: '地图/时间轴/参数表', grammar: 'sequence'}),
      role('mechanism', 0.34, '用对照或拆解解释成因', {visualHint: '控制变量、逐层拆解', grammar: 'explode'}),
      role('evidence', 0.22, '给出来源与不确定性', {visualHint: '引用卡与数据来源同屏', grammar: 'data'}),
      role('payoff', 0.12, '回答开场的问题', {visualHint: '回扣首镜', grammar: 'emphasis'}),
      role('recap', 0.06, '一句话复述核心结论与边界', {visualHint: '极简文字页', evidence: ['fact'], grammar: 'emphasis'}),
    ],
    pacing: {sceneSecondsRange: [5, 13], cutsPerMinute: 10, sceneCountRange: [5, 14]},
    duration: {minSeconds: 30, maxSeconds: 240, idealSeconds: 75},
    defaults: {stylePack: 'editorial', narrationPreset: 'science', aspect: '9:16'},
    caption: {maxCharsPerLine: 18, maxLines: 2},
    hookPatterns: [
      '{subject}，比我们以为的要复杂。',
      '先说结论：{subject}不是单一原因造成的。',
      '这个数字看起来很小，但它解释了很多事。',
    ],
    ending: {type: 'callback', hint: '回答开场提出的问题，并明确说清哪部分仍是未知。'},
    avoid: ['无出处的精确数字', '把相关当因果', '用情绪代替证据'],
    preferredStyles: ['editorial', 'blueprint', 'tectonic', 'anatomy', 'newspaper', 'midnight', 'dossier'],
  }),
  mode('punch', '爆点', ['fast', 'hook', 'vertical', 'growth'], {
    premise: '前三秒制造信息缺口，然后快速给结论与三条支撑，结尾给可执行动作。',
    useWhen: '观点输出、技巧盘点、争议话题、追求完播与转发的短视频。',
    structure: [
      role('hook', 0.08, '一句话打破预期，3 秒内建立冲突', {visualHint: '巨大字重 + 单一图形，禁止信息墙', evidence: ['question'], grammar: 'emphasis'}),
      role('claim', 0.14, '直接给出结论，不铺垫', {visualHint: '结论占满画面', grammar: 'emphasis'}),
      role('support', 0.46, '给 2–3 条支撑，每条一个画面', {visualHint: '逐条累积，前一条保持可见', grammar: 'sequence'}),
      role('counter', 0.16, '主动回应最强反驳', {visualHint: '对照两组条件', grammar: 'compare'}),
      role('payoff', 0.16, '给一句能带走的话或一个动作', {visualHint: '大字收尾，留 CTA 位置', evidence: ['transition'], grammar: 'emphasis'}),
    ],
    pacing: {sceneSecondsRange: [2, 7], cutsPerMinute: 22, sceneCountRange: [5, 12]},
    duration: {minSeconds: 15, maxSeconds: 60, idealSeconds: 28},
    defaults: {stylePack: 'mg-brutalist', narrationPreset: 'conversational', aspect: '9:16'},
    caption: {maxCharsPerLine: 12, maxLines: 1},
    hookPatterns: [
      '关于{subject}，你很可能想反了。',
      '{subject}，九成人都搞反了。',
      '如果你只记一件事，记这个：{subject}。',
      '30 秒讲清{subject}，省下你自己翻资料的时间。',
    ],
    ending: {type: 'cta', hint: '给一个具体动作（保存/评论提问/试一次），不要空洞口号。'},
    avoid: ['开场自我介绍', '两秒以上空镜', '同一画面堆三段文字'],
    preferredStyles: ['mg-brutalist', 'mg-neon', 'mg-kinetic', 'cyberpunk', 'pixel', 'mg-retro-scan'],
  }),
  mode('listicle', '清单', ['countdown', 'practical', 'saveable'], {
    premise: '明确报出数量，逐条给一个独立成立的信息，每条都能被截图保存。',
    useWhen: '清单、方法、误区、工具、书籍、要点盘点。',
    structure: [
      role('hook', 0.10, '报出数量与收益，让人知道看下去值多少', {visualHint: '数字巨大 + 一句收益', evidence: ['question'], grammar: 'emphasis'}),
      role('items', 0.72, 'N 条并列内容，每条结构一致', {visualHint: '统一版式，仅编号与内容变化', grammar: 'sequence'}),
      role('recap', 0.18, '一屏汇总所有条目', {visualHint: '网格总览，便于截图', grammar: 'reveal'}),
    ],
    pacing: {sceneSecondsRange: [2, 8], cutsPerMinute: 18, sceneCountRange: [4, 12]},
    duration: {minSeconds: 15, maxSeconds: 90, idealSeconds: 40},
    defaults: {stylePack: 'mg-glass', narrationPreset: 'conversational', aspect: '9:16'},
    caption: {maxCharsPerLine: 14, maxLines: 2},
    hookPatterns: [
      '{n} 个{subject}，最后一个我用了三年。',
      '把{subject}拆成 {n} 步，照着做就行。',
      '关于{subject}的 {n} 个常见误区。',
    ],
    ending: {type: 'cta', hint: '给出汇总画面，方便观众截图保存。'},
    avoid: ['条目长度不一', '某条只有标题没有内容', '数量与实际不符'],
    preferredStyles: ['mg-glass', 'swiss-grid', 'manual', 'mg-isometric', 'weather', 'risograph'],
  }),
  mode('essay', '散文', ['reflective', 'personal', 'quiet'], {
    premise: '从个人观察出发，用意象与类比推进，最后回到一个更普遍的问题。',
    useWhen: '生活、情感、阅读、城市观察、第一人称表达。',
    structure: [
      role('scene', 0.18, '一个具体的日常瞬间', {visualHint: '细节特写，不要全景', evidence: ['transition'], grammar: 'reveal'}),
      role('drift', 0.30, '由这个瞬间引出更大的问题', {visualHint: '同一意象被放大或重复', grammar: 'scale'}),
      role('anchor', 0.32, '用一个外部参照（数据、历史、他人）锚定', {visualHint: '加入第二种视觉体系，冷暖区分', grammar: 'compare'}),
      role('return', 0.20, '回到最初那个瞬间，但理解已变', {visualHint: '复现首镜，色调微调', evidence: ['transition'], grammar: 'reveal'}),
    ],
    pacing: {sceneSecondsRange: [5, 14], cutsPerMinute: 9, sceneCountRange: [4, 9]},
    duration: {minSeconds: 30, maxSeconds: 180, idealSeconds: 65},
    defaults: {stylePack: 'watercolor', narrationPreset: 'documentary', aspect: '9:16'},
    caption: {maxCharsPerLine: 15, maxLines: 2},
    hookPatterns: [
      '那年冬天，我第一次注意到{subject}。',
      '有些{subject}，要等到很久以后才看得懂。',
      '我一直以为{subject}是件小事。',
    ],
    ending: {type: 'callback', hint: '回到开头的具体场景，不要总结段。'},
    avoid: ['空泛抒情', '没有具体细节', '情绪转折无铺垫'],
    preferredStyles: ['watercolor', 'film', 'zen', 'solarpunk', 'clay', 'pixel-noir'],
  }),
  mode('deconstruct', '拆解', ['teardown', 'technical', 'system'], {
    premise: '把对象拆成部件，解释每个部件的作用，再重组说明整体为何这样设计。',
    useWhen: '产品原理、系统架构、机械结构、商业模型。',
    structure: [
      role('hook', 0.10, '展示完整对象并抛出"它为什么这样"', {visualHint: '完整对象全貌', grammar: 'reveal'}),
      role('parts', 0.40, '逐个部件与它承担的功能', {visualHint: '同一对象上高亮局部', grammar: 'explode'}),
      role('interaction', 0.28, '部件之间如何配合产生整体行为', {visualHint: '连线/箭头表达因果', grammar: 'path'}),
      role('tradeoff', 0.14, '设计取舍与代价', {visualHint: '对照方案 A/B', grammar: 'compare'}),
      role('rebuild', 0.08, '重组回整体，回答开场问题', {visualHint: '回到全貌', grammar: 'emphasis'}),
    ],
    pacing: {sceneSecondsRange: [4, 10], cutsPerMinute: 13, sceneCountRange: [5, 11]},
    duration: {minSeconds: 25, maxSeconds: 150, idealSeconds: 60},
    defaults: {stylePack: 'manual', narrationPreset: 'science', aspect: '9:16'},
    caption: {maxCharsPerLine: 16, maxLines: 2},
    hookPatterns: [
      '{subject}，答案藏在最后一步。',
      '把{subject}倒过来看，结论完全不一样。',
      '{subject}看起来简单，但要一步一步推。',
    ],
    ending: {type: 'callback', hint: '重组后的整体要能解释开场提出的"为什么"。'},
    avoid: ['部件与功能不对应', '只列清单不讲配合'],
    preferredStyles: ['manual', 'blueprint', 'mg-isometric', 'tectonic', 'anatomy', 'swiss-grid'],
  }),
];

export const MODES = Object.freeze(Object.fromEntries(MODE_LIST.map(m => [m.id, Object.freeze(m)])));
export const MODE_IDS = Object.freeze(MODE_LIST.map(m => m.id));

export const modeSchema = z.object({
  version: z.literal(1),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  label: z.string().min(1).max(20),
  tags: z.array(z.string()).min(1),
  premise: z.string().min(1),
  useWhen: z.string().min(1),
  structure: z.array(z.object({
    role: z.string().regex(/^[a-z][a-z0-9-]*$/),
    share: z.number().positive().max(1),
    purpose: z.string().min(1),
    visualHint: z.string(),
    evidence: z.array(z.enum(['fact', 'analogy', 'question', 'transition'])).min(1),
    required: z.boolean(),
    grammar: z.enum(['reveal', 'traverse', 'explode', 'scale', 'data', 'path', 'compare', 'sequence', 'emphasis']).nullable(),
  }).strict()).min(2),
  pacing: z.object({
    sceneSecondsRange: z.tuple([z.number(), z.number()]),
    cutsPerMinute: z.number().min(1).max(60),
    sceneCountRange: z.tuple([z.number().int(), z.number().int()]),
  }).strict(),
  duration: z.object({minSeconds: z.number(), maxSeconds: z.number(), idealSeconds: z.number()}).strict(),
  defaults: z.object({
    stylePack: z.string(),
    narrationPreset: z.enum(['neutral', 'science', 'documentary', 'conversational']),
    aspect: z.enum(['9:16', '16:9', '1:1']),
  }).strict(),
  caption: z.object({maxCharsPerLine: z.number().int().min(8).max(40), maxLines: z.number().int().min(1).max(3)}).strict(),
  hookPatterns: z.array(z.string()),
  ending: z.object({type: z.enum(['callback', 'moral', 'cta', 'reveal']), hint: z.string()}).strict(),
  avoid: z.array(z.string()),
  preferredStyles: z.array(z.string()),
}).strict();

export function getMode(id) {
  const found = MODES[id];
  if (!found) throw new Error(`未知叙事模式: ${id}；可选: ${MODE_IDS.join(', ')}`);
  return found;
}

export function validateModes() {
  const errors = [];
  for (const id of MODE_IDS) {
    const result = modeSchema.safeParse(MODES[id]);
    if (!result.success) errors.push(`${id}: ${result.error.issues.map(i => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    const sum = MODES[id].structure.reduce((n, s) => n + s.share, 0);
    if (Math.abs(sum - 1) > 1e-6) errors.push(`${id}: structure.share 之和为 ${sum.toFixed(4)}，必须为 1`);
  }
  if (errors.length) throw new Error(`叙事模式自检失败:\n${errors.join('\n')}`);
  return {modes: MODE_IDS.length};
}

/**
 * 把模式展开成可执行的段落预算：每条给出目标秒数、帧数、允许的出处类型与建议动效。
 * 这是"给定选题 → 分镜骨架"的确定性部分，Agent 负责往每个格子里填内容。
 */
export function planMode(modeId, {durationSeconds, fps = 30, sceneCount} = {}) {
  const mode = getMode(modeId);
  if (durationSeconds === undefined) durationSeconds = mode.duration.idealSeconds;
  if (durationSeconds < mode.duration.minSeconds || durationSeconds > mode.duration.maxSeconds) {
    throw new Error(`${modeId}: 目标 ${durationSeconds} 秒超出该模式 ${mode.duration.minSeconds}–${mode.duration.maxSeconds} 秒范围`);
  }
  if (sceneCount !== undefined && (sceneCount < mode.pacing.sceneCountRange[0] || sceneCount > mode.pacing.sceneCountRange[1])) {
    throw new Error(`${modeId}: 镜头数 ${sceneCount} 超出 ${mode.pacing.sceneCountRange.join('–')} 范围`);
  }
  const scenes = mode.structure.map((section, index) => {
    const rawSeconds = durationSeconds * section.share;
    const frames = Math.max(2 * fps, Math.round(rawSeconds * fps));
    return {
      index,
      role: section.role,
      purpose: section.purpose,
      visualHint: section.visualHint,
      allowedEvidence: section.evidence,
      grammar: section.grammar,
      targetSeconds: Math.round((frames / fps) * 100) / 100,
      targetFrames: frames,
    };
  });
  const totalFrames = scenes.reduce((n, s) => n + s.targetFrames, 0);
  return {
    ok: true,
    mode: modeId,
    label: mode.label,
    premise: mode.premise,
    durationSeconds: Math.round((totalFrames / fps) * 100) / 100,
    fps,
    sceneCount: scenes.length,
    scenes,
    caption: mode.caption,
    defaults: mode.defaults,
    hookPatterns: mode.hookPatterns,
    ending: mode.ending,
    avoid: mode.avoid,
    preferredStyles: mode.preferredStyles,
    checks: [
      `每条段落只能使用 ${mode.structure.map(s => s.role).join('/')} 中对应角色的证据类型`,
      `段落时长由 share 决定，改写文案后需重新分配而不是截断配音`,
    ],
  };
}

export function modeCatalog() {
  return {
    ok: true,
    count: MODE_IDS.length,
    total: MODE_IDS.length,
    modes: MODE_IDS.map(id => ({
      id, label: MODES[id].label, tags: MODES[id].tags,
      premise: MODES[id].premise, useWhen: MODES[id].useWhen,
      duration: MODES[id].duration,
      roles: MODES[id].structure.map(s => s.role),
      preferredStyles: MODES[id].preferredStyles,
    })),
  };
}
