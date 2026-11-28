/**
 * 风格提示词卡。
 *
 * 吸收自 code-animation-prompts 的做法：每个风格不只存成 token，还输出一份
 * **可直接复制给任何模型/协作者的自然语言说明**。token 管渲染，提示词管沟通。
 *
 * 卡片结构固定六段：一句话 / 取景 / 材质 / 颜色 / 字 / 运动 / 禁止 / 骨架。
 * 全部由风格包推导，不手写，保证与渲染层永远一致。
 */
import {getStylePack} from '../styles/packs.mjs';

const f = (label, value) => `- **${label}**：${value}`;

const FONT_TONE = {
  'serif-en': '衬线（编辑感、有观点）',
  'serif-cn': '中文衬线（书卷气）',
  'serif-display': '展示级衬线（典礼感）',
  'sans-clean': '无衬线（信息、克制）',
  'sans-condensed': '窄体无衬线（力量、标题张力）',
  heavy: '超粗黑（口号感）',
  display: '标题体（视觉冲击优先）',
  rounded: '圆体（亲和）',
  mono: '等宽（数据、仪表）',
  kai: '楷体（手写感）',
};

const toneOf = stack => {
  const key = Object.keys(FONT_TONE).find(name => stack.includes({mono: 'monospace', display: 'Impact', heavy: 'Source Han Sans Heavy', rounded: 'Nunito', kai: 'Kaiti', ['serif-display']: 'Playfair', ['serif-cn']: 'Songti', ['serif-en']: 'Georgia', ['sans-condensed']: 'Bebas'}[name] ?? '__none__'));
  return key ? FONT_TONE[key] : '系统无衬线';
};

const AVOID = {
  premium: ['彩色渐变发光（除非 glow 已开）', '多于一个强调色', '满屏元素'],
  showcase: ['纯白底', '低对比灰字', '静止不动的整镜'],
  dark: ['大面积纯白', '细字压暗背景'],
  chinese: ['英文标点混排', '简体与繁体混用'],
  print: ['柔边模糊的硬边印刷元素混用'],
  paper: ['高饱和荧光色'],
};

/** 从 preferredVisuals 生成一段可直接落地的画面骨架。 */
function skeleton(pack) {
  const first = pack.preferredVisuals[0];
  if (first === 'allocation') {
    return {
      type: 'allocation',
      columns: ['第一号', '第二号', '第三号'],
      rows: [{label: '第一轮', values: [100, 0, 0]}],
      highlight: 0,
    };
  }
  if (first === 'chart') {
    return {type: 'chart', labels: ['A', 'B', 'C'], values: [1, 2.6, 5.9], unit: ''};
  }
  const layers = [{kind: 'mist', y: 0.62, thickness: 0.1, color: pack.palette.background, opacity: 0.5}];
  if (pack.surface.glow > 0.5) layers.unshift({kind: 'sun', x: 0.5, y: 0.3, r: 0.08, color: pack.palette.accent, glow: pack.surface.glow});
  layers.push({kind: 'mountain', x: 0.5, y: 0.72, width: 1.1, height: 0.2, peaks: 3, color: pack.palette.muted, opacity: 0.55});
  return {type: 'illustration', layers};
}

export function stylePromptCard(id) {
  const pack = getStylePack(id);
  const p = pack.palette;
  const avoids = [...new Set([...(AVOID[pack.motion.tempo] ?? []), ...pack.tags.flatMap(tag => AVOID[tag] ?? [])])];

  return [
    `# ${pack.label}（${pack.id}）`,
    '',
    `> ${pack.description}`,
    '',
    '## 什么时候用',
    pack.useWhen,
    '',
    '## 取景',
    f('构图锚点', `\`${pack.composition.anchor}\`（split 左文右图 / stack 上下 / overlay 满幅浮层 / full 满幅）`),
    f('页边距', `${pack.composition.margin}（设计画布 720 宽为基准）`),
    f('信息密度', pack.composition.density),
    f('标题缩放', `${pack.composition.titleScale}；分隔线粗细 ${pack.composition.ruleWeight}`),
    '',
    '## 材质',
    f('纹理', `\`${pack.surface.texture}\`，强度 ${pack.surface.textureOpacity}`),
    f('圆角 / 描边 / 投影', `${pack.surface.corners}px / ${pack.surface.border} / ${pack.surface.shadow}`),
    f('暗角 / 辉光', `${pack.surface.vignette} / ${pack.surface.glow}${pack.surface.glow > 0.4 ? '（已开启 bloom、舞台光池与调色层）' : ''}`),
    '',
    '## 颜色',
    f('底色', `\`${p.background}\``),
    f('主文字', `\`${p.foreground}\``),
    f('次要文字', `\`${p.muted}\``),
    f('强调', `\`${p.accent}\``),
    f('二次强调', `\`${p.secondary}\``),
    '强调色面积控制在 5% 以内：只给数字、一个关键词或一条下划线。',
    '',
    '## 字',
    f('标题', `${toneOf(pack.fonts.heading)}，字重 ${pack.type.headingWeight}，字距 ${pack.type.tracking}，行高 ${pack.type.lineHeight}`),
    f('正文', `${toneOf(pack.fonts.body)}，字重 ${pack.type.bodyWeight}`),
    f('字幕', `${toneOf(pack.fonts.caption)}，${pack.caption.boxed ? '带底框' : '无底框'}，每行 ≤${pack.caption.maxCharsPerLine} 字，${pack.caption.karaoke ? '逐字高亮' : '整句同色'}`),
    '',
    '## 运动',
    f('节奏', `${pack.motion.tempo}（拍长 ${pack.motion.beatFrames} 帧）`),
    f('入场', `\`${pack.motion.entrance}\`，缓动 \`${pack.motion.ease}\`，错峰 ${pack.motion.staggerFrames} 帧`),
    f('镜头漂移', pack.motion.drift > 0 ? `${pack.motion.drift}（持续运镜开启）` : '0（画面保持静止，便于读图）'),
    f('转场', `\`${pack.transition.type}\`，${pack.transition.frames} 帧`),
    f('声音密度', pack.sound.density),
    '',
    '## 禁止',
    ...(avoids.length ? avoids : ['没有额外限制，但仍要避免元素互相遮挡']).map(item => `- ${item}`),
    '',
    '## 可直接用的画面骨架',
    '```json',
    JSON.stringify(skeleton(pack), null, 2),
    '```',
    '',
    '---',
    `渲染时不要手写这些数值：项目里写 \`"style": {"pack": "${pack.id}"}\` 即可，其余由 token 层保证一致。`,
    '',
  ].join('\n');
}

export function promptCatalog() {
  return {
    ok: true,
    note: '每个风格一份可复制的自然语言提示词；与渲染 token 同源，不会漂移。',
    usage: 'node engine/cli.mjs prompts <style-id>，或 --out <dir> 批量导出',
  };
}
