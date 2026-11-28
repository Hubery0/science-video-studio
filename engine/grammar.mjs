/**
 * 动画语法（animation grammar）。
 *
 * 分两层，刻意解耦：
 *   1. 语义层 GRAMMAR —— "这个镜头要完成什么知识任务"（对照/拆解/尺度/因果…）。
 *   2. 实现层 PRIMITIVES —— "用什么运动原语表达"，全部是纯数学函数，可在 Node 里断言。
 *
 * 渲染层只调用 primitiveStyle()，不写死任何风格或具体动画；新增运动原语 = 新增一条 PRIMITIVES + 一个测试。
 */

export const EASES = Object.freeze({
  linear: t => t,
  'ease-in': t => t * t,
  'ease-out': t => 1 - (1 - t) ** 2,
  'ease-in-out': t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  'out-cubic': t => 1 - (1 - t) ** 3,
  'out-quart': t => 1 - (1 - t) ** 4,
  'out-expo': t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  'out-back': t => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  'in-out-quart': t => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
});

const clamp01 = value => (value < 0 ? 0 : value > 1 ? 1 : value);

/** 与 CSS cubic-bezier(x1,y1,x2,y2) 等价的求值器（牛顿迭代 + 二分兜底）。 */
export function cubicBezier(x1, y1, x2, y2) {
  const curveX = t => 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3;
  const curveY = t => 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3;
  const slopeX = t => 3 * (1 - t) ** 2 * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t ** 2 * (1 - x2);
  return x => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const error = curveX(t) - x;
      if (Math.abs(error) < 1e-6) return curveY(t);
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 32; i += 1) {
      const current = curveX(t);
      if (Math.abs(current - x) < 1e-6) break;
      if (current < x) low = t; else high = t;
      t = (low + high) / 2;
    }
    return curveY(t);
  };
}

/** 接受 'linear' | 'ease-out' | 'steps(4)' | 'cubic-bezier(a, b, c, d)'，未知值抛错而不是静默退化。 */
export function parseEase(spec = 'ease-out') {
  const text = String(spec).trim().toLowerCase();
  if (EASES[text]) return EASES[text];
  const steps = /^steps\(\s*(\d+)\s*\)$/.exec(text);
  if (steps) {
    const count = Number(steps[1]);
    if (!Number.isInteger(count) || count < 1 || count > 60) throw new Error(`steps() 阶数超出 1–60: ${spec}`);
    return t => Math.floor(clamp01(t) * count) / count;
  }
  const bezier = /^cubic-bezier\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(text);
  if (bezier) {
    const [, a, b, c, d] = bezier.map(Number);
    if (a < 0 || a > 1 || c < 0 || c > 1) throw new Error(`cubic-bezier 的 x 控制点必须位于 0–1: ${spec}`);
    return cubicBezier(a, b, c, d);
  }
  throw new Error(`无法解析缓动函数: ${spec}`);
}

/**
 * 语义层：每个动效必须承担一个知识任务，否则只是装饰。
 * primitive 是实现建议，镜头可用 motion.intent 覆盖。
 */
export const GRAMMAR = Object.freeze({
  reveal: Object.freeze({task: '揭示', whenToUse: '画面中局部细节需要在正确时机被看见', primitive: 'mask-wipe', frames: 18, hint: '不要用于整屏淡入，那会稀释重点'}),
  traverse: Object.freeze({task: '跟踪', whenToUse: '对象沿路径运动且身份不能丢失', primitive: 'slide-left', frames: 24, hint: '保持同一对象连续，不要换皮'}),
  explode: Object.freeze({task: '拆解', whenToUse: '展示内部结构或组成层次', primitive: 'fade-up', frames: 22, hint: '每层给足阅读时间，stagger 不宜小于 4 帧'}),
  scale: Object.freeze({task: '尺度', whenToUse: '建立数量级或跨尺度对比', primitive: 'scale-in', frames: 26, hint: '缩放要连续，不要靠跳切伪造'}),
  data: Object.freeze({task: '映射', whenToUse: '数值变化驱动图形变化', primitive: 'draw', frames: 28, hint: '坐标轴与单位必须同时可见'}),
  path: Object.freeze({task: '因果', whenToUse: '沿一条链路推进原因到结果', primitive: 'draw', frames: 30, hint: '节点先出现，连线后绘制'}),
  compare: Object.freeze({task: '对照', whenToUse: '两组条件只差一个变量', primitive: 'fade-up', frames: 20, hint: '共用同一基准，差异才可信'}),
  sequence: Object.freeze({task: '顺序', whenToUse: '多步骤累积或时间线推进', primitive: 'fade-up', frames: 16, hint: '后一步出现时前一步保持可见'}),
  emphasis: Object.freeze({task: '强调', whenToUse: '关键词或结论需要被记住', primitive: 'pop', frames: 12, hint: '一镜最多强调一次'}),
});

export const GRAMMAR_IDS = Object.freeze(Object.keys(GRAMMAR));

/**
 * 实现层：输入归一化时间 t∈[0,1]，输出与框架无关的样式描述。
 * 组件把这些字段直接映射成 style/transform，保证同一原语在 Remotion 与静态帧里表现一致。
 */
export const PRIMITIVES = Object.freeze({
  none: Object.freeze({apply: () => ({})}),
  fade: Object.freeze({apply: t => ({opacity: t})}),
  'fade-up': Object.freeze({apply: (t, {distance = 24} = {}) => ({opacity: t, translateY: (1 - t) * distance})}),
  'mask-wipe': Object.freeze({apply: (t, {direction = 'left'} = {}) => {
    const remaining = (1 - t) * 100;
    const inset = direction === 'right' ? `0 0 0 ${remaining}%` : direction === 'up' ? `${remaining}% 0 0 0` : `0 ${remaining}% 0 0`;
    return {opacity: 1, clipPath: `inset(${inset})`};
  }}),
  'scale-in': Object.freeze({apply: (t, {from = 0.92} = {}) => ({opacity: t, scale: from + (1 - from) * t})}),
  'slide-left': Object.freeze({apply: (t, {distance = 40} = {}) => ({opacity: t, translateX: (1 - t) * -distance})}),
  pop: Object.freeze({apply: t => ({opacity: clamp01(t * 2.2), scale: 0.86 + 0.14 * EASES['out-back'](t)})}),
  'blur-in': Object.freeze({apply: (t, {blur = 12} = {}) => ({opacity: t, blur: (1 - t) * blur})}),
  typewriter: Object.freeze({apply: t => ({opacity: 1, reveal: t})}),
  draw: Object.freeze({apply: t => ({opacity: 1, stroke: t})}),
});

export const PRIMITIVE_IDS = Object.freeze(Object.keys(PRIMITIVES));

/**
 * 统一入口：算某元素在给定帧的进度，并返回样式描述。
 * frame 可以是负值（尚未入场）或超过总时长（已停住），结果会被夹紧。
 */
export function primitiveStyle({primitive = 'fade-up', frame = 0, startFrame = 0, frames = 12, ease = 'out-cubic', params = {}} = {}) {
  const implementation = PRIMITIVES[primitive];
  if (!implementation) throw new Error(`未知动画原语: ${primitive}`);
  const raw = frames <= 0 ? 1 : (frame - startFrame) / frames;
  const t = parseEase(ease)(clamp01(raw));
  return {t, ...implementation.apply(t, params)};
}

/** 把样式描述转成 React 可用的 style 片段；CSS 属性集中在这里，组件不必重复。 */
export function toCss(style = {}) {
  const {opacity, translateX = 0, translateY = 0, scale = 1, blur = 0, clipPath} = style;
  const result = {};
  if (opacity !== undefined) result.opacity = opacity;
  if (translateX || translateY) result.transform = `translate3d(${translateX}px, ${translateY}px, 0)${scale !== 1 ? ` scale(${scale})` : ''}`;
  else if (scale !== 1) result.transform = `scale(${scale})`;
  if (blur) result.filter = `blur(${blur}px)`;
  if (clipPath) result.clipPath = clipPath;
  return result;
}

/**
 * 入场编排：标题比眉标晚一点，要点逐条入场，图形最后出现。
 * 返回的是"帧偏移表"，渲染层按表取 primitiveStyle，不自行发明时序。
 */
export const ENTRANCE_ORDER = Object.freeze(['eyebrow', 'title', 'body', 'keyPoints', 'visual']);

export function entranceSequence(theme, elements = ENTRANCE_ORDER) {
  const stagger = theme.motion?.staggerFrames ?? 6;
  const frames = theme.tempo?.entranceFrames ?? 12;
  return elements.map((name, index) => ({
    name,
    startFrame: index * stagger,
    frames,
    primitive: theme.motion?.entrance ?? 'fade-up',
    ease: theme.motion?.ease ?? 'out-cubic',
  }));
}

/** 镜头显式声明的 knowledge motion intent 优先于风格包默认入场。 */
export function resolveGrammar(intent, theme) {
  if (!intent) return null;
  const entry = GRAMMAR[intent];
  if (!entry) throw new Error(`未知动画语义: ${intent}；可选: ${GRAMMAR_IDS.join(', ')}`);
  return {
    intent,
    task: entry.task,
    hint: entry.hint,
    primitive: entry.primitive,
    frames: entry.frames,
    ease: theme?.motion?.ease ?? 'out-cubic',
  };
}

/** 节拍强调：按 beatFrames 计算脉冲强度，用于关键词与图表峰值。 */
export function beatPulse(frame, beatFrames) {
  if (!Number.isFinite(beatFrames) || beatFrames <= 0) throw new Error('beatFrames 必须为正数');
  const phase = (frame % beatFrames) / beatFrames;
  return Math.sin(phase * Math.PI) ** 2;
}

/**
 * 持续运动（camera）。
 *
 * 入场动画只解决"元素怎么出现"；镜头若从第 1 帧静止到最后 1 帧，成片就会像课件。
 * 这里给的是贯穿整个镜头的缓慢运动：推近、拉远、横移、漂移、随拍脉冲。
 * 全部是 progress∈[0,1] 的纯函数，幅度由风格包的 motion.drift 决定，
 * 风格为 0 时退化为完全静止（有意为之，例如 blueprint 这类需要稳定读图的风格）。
 */
export const CAMERA = Object.freeze({
  none: Object.freeze({apply: () => ({scale: 1, translateX: 0, translateY: 0})}),
  'push-in': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.07 * amp * p, translateX: 0, translateY: 0})}),
  'push-out': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.07 * amp * (1 - p), translateX: 0, translateY: 0})}),
  'pan-left': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.02 * amp, translateX: (0.5 - p) * 26 * amp, translateY: 0})}),
  'pan-right': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.02 * amp, translateX: (p - 0.5) * 26 * amp, translateY: 0})}),
  drift: Object.freeze({apply: (p, amp) => ({scale: 1 + 0.02 * amp * p, translateX: 0, translateY: Math.sin(p * Math.PI) * 10 * amp})}),
  pulse: Object.freeze({apply: (p, amp) => ({scale: 1 + 0.015 * amp * Math.sin(p * Math.PI * 4), translateX: 0, translateY: 0})}),
  'tilt-down': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.02 * amp, translateX: 0, translateY: (p - 0.5) * 46 * amp})}),
  'crane-up': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.04 * amp * p, translateX: 0, translateY: (0.5 - p) * 52 * amp})}),
  orbit: Object.freeze({apply: (p, amp) => ({scale: 1.03, translateX: (p - 0.5) * 38 * amp, translateY: 0})}),
  'crash-in': Object.freeze({apply: (p, amp) => ({scale: 1 + 0.35 * amp * (1 - p) * (1 - p), translateX: 0, translateY: 0})}),
});

export const CAMERA_IDS = Object.freeze(Object.keys(CAMERA));

/** 动效语义 → 镜头运动。语义已经说明知识任务，这里只补"相机怎么配合"。 */
export const CAMERA_BY_INTENT = Object.freeze({
  reveal: 'push-in',
  traverse: 'pan-left',
  explode: 'push-out',
  scale: 'push-in',
  data: 'none',
  path: 'pan-right',
  compare: 'none',
  sequence: 'drift',
  emphasis: 'pulse',
});

/**
 * @param {{intent?:string, kind?:string, progress:number, amplitude?:number}} input
 * progress 是镜头内进度 0..1；amplitude 通常传风格包 motion.drift。
 */
export function cameraStyle({intent, kind, progress, amplitude = 1} = {}) {
  const resolved = kind ?? (intent ? CAMERA_BY_INTENT[intent] : 'none');
  if (!resolved) throw new Error(`未知动效语义，无法推导镜头运动: ${intent}`);
  const implementation = CAMERA[resolved];
  if (!implementation) throw new Error(`未知镜头运动: ${resolved}`);
  const p = clamp01(progress);
  const amp = Math.max(0, Math.min(1, amplitude));
  const motion = implementation.apply(p, amp);
  return {
    kind: resolved,
    progress: p,
    amplitude: amp,
    ...motion,
    transform: `translate3d(${motion.translateX.toFixed(2)}px, ${motion.translateY.toFixed(2)}px, 0) scale(${motion.scale.toFixed(4)})`,
  };
}


/** 硬性自检：注册表引用的原语必须存在，避免 schema 通过但渲染时崩。 */
export function validateGrammar() {
  const problems = [];
  for (const [id, entry] of Object.entries(GRAMMAR)) if (!PRIMITIVES[entry.primitive]) problems.push(`GRAMMAR.${id} 引用不存在的原语 ${entry.primitive}`);
  for (const [intent, kind] of Object.entries(CAMERA_BY_INTENT)) {
    if (!GRAMMAR[intent]) problems.push(`CAMERA_BY_INTENT.${intent} 不是已注册的动效语义`);
    if (!CAMERA[kind]) problems.push(`CAMERA_BY_INTENT.${intent} 引用不存在的镜头运动 ${kind}`);
  }
  if (problems.length) throw new Error(`动画语法自检失败:\n${problems.join('\n')}`);
  return {intents: GRAMMAR_IDS.length, primitives: PRIMITIVE_IDS.length, cameras: CAMERA_IDS.length};
}
