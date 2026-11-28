/**
 * 程序化插画（illustration）。
 *
 * 问题背景：把要点写成 steps/chart，画面上仍然是文字，观感就是"会动的 PPT"。
 * 这个模块提供一组可组合的画面原语（天空/太阳/光束/散射粒子/星球/地面/光环），
 * 全部用 SVG 与确定性数学生成：不依赖任何图片素材，不读随机数，任意帧可复现。
 *
 * 这里的 resolver 是纯函数，可在 Node 里断言几何与时间；组件只负责把结果画出来。
 */
import {z} from 'zod';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** 归一化坐标：0..1，渲染时映射到 0..100 的 viewBox。 */
const unit = z.number().min(0).max(1);
const point = z.tuple([unit, unit]);

const sky = z.object({kind: z.literal('sky'), top: hex, bottom: hex}).strict();
const sun = z.object({
  kind: z.literal('sun'),
  x: unit, y: unit, r: z.number().min(0.01).max(0.6),
  color: hex,
  glow: z.number().min(0).max(1).default(0.6),
  rise: z.number().min(0).max(1).default(1),
}).strict();
const beam = z.object({
  kind: z.literal('beam'),
  from: point, to: point,
  color: hex,
  width: z.number().min(0.2).max(6).default(1.4),
  bend: z.number().min(-0.6).max(0.6).default(0),
  arrow: z.boolean().default(true),
}).strict();
const scatter = z.object({
  kind: z.literal('scatter'),
  origin: point,
  direction: point,
  count: z.number().int().min(1).max(80).default(24),
  spread: z.number().min(0.02).max(1).default(0.35),
  color: hex,
  size: z.number().min(0.2).max(3).default(0.9),
}).strict();
const particles = z.object({
  kind: z.literal('particles'),
  count: z.number().int().min(1).max(120).default(30),
  color: hex,
  size: z.number().min(0.1).max(3).default(0.6),
  speed: z.number().min(0).max(3).default(0.4),
  opacity: z.number().min(0).max(1).default(0.7),
}).strict();
const sphere = z.object({
  kind: z.literal('sphere'),
  x: unit, y: unit, r: z.number().min(0.02).max(0.6),
  color: hex,
  rim: hex.optional(),
}).strict();
const ring = z.object({
  kind: z.literal('ring'),
  x: unit, y: unit, r: z.number().min(0.02).max(0.8),
  color: hex,
  width: z.number().min(0.1).max(3).default(0.4),
  dash: z.number().min(0).max(20).default(0),
}).strict();
const ground = z.object({
  kind: z.literal('ground'),
  y: unit,
  color: hex,
  opacity: z.number().min(0).max(1).default(0.9),
}).strict();
/**
 * 人物剪影。y 是脚底基线，height 是身高（相对画面宽度），保证不同场景里人一样高。
 * raise 表示举手（投票），hat 画三角帽，强调色用于帽带与腰带。
 */
const figure = z.object({
  kind: z.literal('figure'),
  x: unit,
  y: unit,
  height: z.number().min(0.05).max(0.8).default(0.3),
  color: hex,
  accent: hex,
  raise: z.boolean().default(false),
  hat: z.boolean().default(true),
  flip: z.boolean().default(false),
  /** 粗描边颜色：卡通/动漫的轮廓线，没有它就只是剪影。 */
  outline: hex.optional(),
  /** 人物造型：silhouette 通用剪影；cyber 赛博角色（长大衣/面罩光）。 */
  variant: z.enum(['silhouette', 'cyber']).default('silhouette'),
  /** 轮廓光颜色：沿受光一侧描一圈亮边，剪影靠它才立起来。 */
  rim: hex.optional(),
  rimSide: z.enum(['left', 'right']).default('right'),
}).strict();
/** 金币堆。count 是枚数，按金字塔堆叠，越往上越少。 */
const coins = z.object({
  kind: z.literal('coins'),
  x: unit,
  y: unit,
  count: z.number().int().min(1).max(24).default(6),
  size: z.number().min(0.3).max(4).default(1.1),
  color: hex,
  rim: hex.optional(),
}).strict();

/** 远山：水墨最核心的画面元素，峰数可调，按种子生成轮廓。 */
const mountain = z.object({
  kind: z.literal('mountain'),
  x: unit,
  y: unit,
  width: z.number().min(0.2).max(1.6).default(0.9),
  height: z.number().min(0.03).max(0.65).default(0.22),
  peaks: z.number().int().min(2).max(7).default(3),
  color: hex,
  opacity: z.number().min(0).max(1).default(0.75),
  /** 模糊半径（viewBox 单位）：远山虚、近山实，用来做景深。 */
  blur: z.number().min(0).max(12).default(0),
}).strict();
/** 霓虹城市天际线：赛博/都市题材的画法，楼体 + 窗光 + 顶部霓虹。 */
const city = z.object({
  kind: z.literal('city'),
  y: unit,
  buildings: z.number().int().min(3).max(26).default(14),
  color: hex,
  accent: hex,
  /** 顶部霓虹与窗光的辉光强度（赛博必须有）。 */
  glow: z.number().min(0).max(1).default(0.8),
  /** 湿地反光：地面上的竖向光痕。 */
  wet: z.boolean().default(true),
  /** 视差强度：同一场景叠三层城市、给不同值，就有了纵深。 */
  parallax: z.number().min(0).max(2).default(0.35),
  opacity: z.number().min(0).max(1).default(0.95),
}).strict();
/** 漫画放射线：以一点为中心的集中线，动漫/热血节奏的标准画法。 */
const speedlines = z.object({
  kind: z.literal('speedlines'),
  x: unit,
  y: unit,
  count: z.number().int().min(6).max(48).default(22),
  color: hex,
  opacity: z.number().min(0).max(1).default(0.5),
}).strict();
/** 体积光柱：从光源向下扩散的一束光，带渐变与模糊，是电影感的核心元素。 */
const shaft = z.object({
  kind: z.literal('shaft'),
  from: point,
  to: point,
  spread: z.number().min(0.02).max(0.6).default(0.2),
  color: hex,
  opacity: z.number().min(0).max(1).default(0.32),
}).strict();
/** 雾带：横向柔和色带，用来分隔山层、制造纵深。 */
const mist = z.object({
  kind: z.literal('mist'),
  y: unit,
  thickness: z.number().min(0.02).max(0.4).default(0.08),
  color: hex,
  opacity: z.number().min(0).max(1).default(0.5),
}).strict();

export const ILLUSTRATION_LAYER_KINDS = Object.freeze(['sky', 'sun', 'beam', 'shaft', 'scatter', 'particles', 'sphere', 'ring', 'ground', 'figure', 'coins', 'mountain', 'mist', 'city', 'speedlines']);

export const illustrationSchema = z.object({
  type: z.literal('illustration'),
  layers: z.array(z.discriminatedUnion('kind', [sky, sun, beam, shaft, scatter, particles, sphere, ring, ground, figure, coins, mountain, mist, city, speedlines])).min(1).max(16),
}).strict();

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

/** 确定性 PRNG：同一条片每次渲染得到同一张画面。 */
function prng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

const easeOut = t => 1 - (1 - t) ** 3;

/**
 * 把插画展开成"这一帧应该画什么"。
 *
 * 坐标系：x 归一到 0..100；y 归一到 0..(100 × aspect)。
 * 必须按容器宽高比生成 viewBox，否则 `slice` 在竖屏会横向裁掉左右各约 22%，
 * 位于 x<0.22 的太阳、光柱起点会整个跑到画外（这是实际踩过的坑）。
 */
export function illustrationFrame(visual, {seconds = 0, durationSeconds = 1, beatFrames = 24, fps = 30, seed = 7, aspect = 16 / 9} = {}) {
  const parsed = illustrationSchema.parse(visual);
  const total = Math.max(0.001, durationSeconds);
  const progress = clamp01(seconds / total);
  const frame = Math.round(seconds * fps);
  const pulse = 1 + 0.02 * Math.sin((frame / Math.max(1, beatFrames)) * Math.PI * 2);
  const elements = [];
  let background = null;
  const viewW = 100;
  const viewH = Math.max(20, Math.min(400, 100 * (Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9)));
  const X = v => v * viewW;
  const Y = v => v * viewH;

  for (const [index, layer] of parsed.layers.entries()) {
    switch (layer.kind) {
      case 'sky':
        background = {top: layer.top, bottom: layer.bottom};
        break;
      case 'sun': {
        const rise = clamp01(progress * 2.4) * layer.rise;
        elements.push({
          kind: 'sun',
          x: X(layer.x),
          y: lerp(viewH, Y(layer.y), rise),
          r: layer.r * viewW * pulse,
          color: layer.color,
          glow: layer.glow * rise,
          opacity: clamp01(rise * 1.4),
        });
        break;
      }
      case 'beam': {
        const draw = easeOut(clamp01(progress * 1.8));
        const mid = {x: (layer.from[0] + layer.to[0]) / 2, y: (layer.from[1] + layer.to[1]) / 2 + layer.bend};
        elements.push({
          kind: 'beam',
          x1: X(layer.from[0]), y1: Y(layer.from[1]),
          cx: X(mid.x), cy: Y(mid.y),
          x2: X(layer.to[0]), y2: Y(layer.to[1]),
          color: layer.color,
          width: layer.width,
          draw,
          arrow: layer.arrow && draw > 0.85,
          opacity: clamp01(draw * 1.3),
        });
        break;
      }
      case 'shaft': {
        const draw = easeOut(clamp01(progress * 1.6));
        elements.push({
          kind: 'shaft',
          x1: X(layer.from[0]), y1: Y(layer.from[1]),
          x2: X(layer.to[0]), y2: Y(layer.to[1]),
          width: layer.spread * viewW,
          color: layer.color,
          opacity: layer.opacity * draw,
          draw,
        });
        break;
      }
      case 'scatter': {
        const random = prng(seed + index * 131);
        const spawn = easeOut(clamp01(progress * 2.2));
        const ox = X(layer.origin[0]);
        const oy = Y(layer.origin[1]);
        for (let i = 0; i < layer.count; i += 1) {
          const angle = (random() - 0.5) * Math.PI * 2;
          const reach = (0.25 + random() * 0.75) * layer.spread * viewW * spawn;
          const jitter = progress * layer.spread * 6 * (random() - 0.5);
          elements.push({
            kind: 'dot',
            x: ox + layer.direction[0] * reach * 0.6 + Math.cos(angle) * reach * 0.7 + jitter,
            y: oy + layer.direction[1] * reach * 0.6 + Math.sin(angle) * reach * 0.7 - jitter,
            r: layer.size * (0.6 + random() * 0.8),
            color: layer.color,
            opacity: clamp01(spawn) * (0.45 + random() * 0.55),
          });
        }
        break;
      }
      case 'particles': {
        const random = prng(seed + index * 977);
        for (let i = 0; i < layer.count; i += 1) {
          const baseX = random() * viewW;
          const baseY = random() * viewH;
          const drift = layer.speed * progress * viewW;
          elements.push({
            kind: 'dot',
            x: (baseX + drift * (0.3 + random() * 0.7)) % viewW,
            y: (baseY - drift * 0.35 + viewH * 10) % viewH,
            r: layer.size * (0.5 + random() * 1.1),
            color: layer.color,
            opacity: layer.opacity * (0.35 + random() * 0.65),
          });
        }
        break;
      }
      case 'sphere':
        elements.push({
          kind: 'sphere',
          x: X(layer.x), y: Y(layer.y), r: layer.r * viewW,
          color: layer.color, rim: layer.rim ?? null,
        });
        break;
      case 'ring':
        elements.push({
          kind: 'ellipse',
          x: X(layer.x), y: Y(layer.y), r: layer.r * viewW,
          color: layer.color, width: layer.width, dash: layer.dash,
          // 环随时间缓慢自转，给静止构图一点生命。
          phase: progress * 12,
        });
        break;
      case 'ground':
        elements.push({kind: 'ground', y: Y(layer.y), height: viewH - Y(layer.y), color: layer.color, opacity: layer.opacity});
        break;
      case 'mountain': {
        const random = prng(seed + index * 787);
        const baseY = Y(layer.y);
        const width = layer.width * viewW;
        const left = X(layer.x) - width / 2;
        const step = width / layer.peaks;
        const tallest = layer.height * viewW;
        // 尖顶折线：奇数峰高、偶数谷低，再按种子抖动，避免每座山长得一样
        const points = [];
        for (let i = 0; i <= layer.peaks; i += 1) {
          const peak = i % 2 === 1;
          const h = peak ? tallest * (0.65 + random() * 0.45) : tallest * (0.1 + random() * 0.18);
          points.push([left + i * step, baseY - h]);
        }
        const path = `M${left.toFixed(2)},${baseY.toFixed(2)} ` + points.map(([px, py]) => `L${px.toFixed(2)},${py.toFixed(2)}`).join(' ') + ` L${(left + width).toFixed(2)},${baseY.toFixed(2)} Z`;
        elements.push({kind: 'mountain', path, color: layer.color, opacity: layer.opacity * easeOut(clamp01(progress * 2 + 0.35)), blur: layer.blur});
        break;
      }
      case 'mist':
        elements.push({kind: 'mist', y: Y(layer.y), height: layer.thickness * viewH, color: layer.color, opacity: layer.opacity});
        break;
      case 'city': {
        const random = prng(seed + index * 331);
        const baseY = Y(layer.y);
        const skyline = [];
        let cursor = 0;
        for (let i = 0; i < layer.buildings; i += 1) {
          const width = viewW * (0.06 + random() * 0.08);
          const height = viewH * (0.16 + random() * 0.46);
          skyline.push({
            x: cursor,
            width: width * 0.92,
            height,
            depth: Math.max(2, width * 0.22),
            windows: Math.max(2, Math.round(height / 12)),
            lit: 0.3 + random() * 0.5,
          });
          cursor += width;
          if (cursor > viewW) break;
        }
        elements.push({kind: 'city', skyline, groundY: baseY, dx: (progress - 0.5) * viewW * 0.09 * layer.parallax, color: layer.color, accent: layer.accent, opacity: layer.opacity, glow: layer.glow, wet: layer.wet, seed});
        break;
      }
      case 'speedlines': {
        const random = prng(seed + index * 457);
        const lines = [];
        for (let i = 0; i < layer.count; i += 1) {
          const angle = (i / layer.count) * Math.PI * 2 + (random() - 0.5) * 0.12;
          lines.push({angle, inner: 0.18 + random() * 0.16, width: 0.4 + random() * 1.4});
        }
        elements.push({kind: 'speedlines', x: X(layer.x), y: Y(layer.y), lines, color: layer.color, opacity: layer.opacity, reach: Math.max(viewW, viewH)});
        break;
      }
      case 'figure': {
        const h = layer.height * viewW;
        const feetY = Y(layer.y);
        const appear = easeOut(clamp01(progress * 2.6));
        elements.push({
          kind: 'figure',
          x: X(layer.x),
          feetY,
          // 入场时从下方轻微升起，避免人物"啪"地出现
          offsetY: (1 - appear) * h * 0.08,
          height: h,
          headR: h * 0.115,
          headY: feetY - h * 0.86,
          bodyTop: feetY - h * 0.74,
          shoulderW: h * 0.34,
          hipW: h * 0.26,
          color: layer.color,
          accent: layer.accent,
          raise: layer.raise,
          hat: layer.hat,
          flip: layer.flip,
          outline: layer.outline ?? null,
          variant: layer.variant,
          rim: layer.rim ?? null,
          rimDx: layer.rimSide === 'left' ? -0.8 : 0.8,
          opacity: appear,
        });
        break;
      }
      case 'coins': {
        const random = prng(seed + index * 613);
        const appear = easeOut(clamp01(progress * 3));
        const baseY = Y(layer.y);
        const baseX = X(layer.x);
        // 金字塔堆叠：底层最多，逐层减少，整体大致居中
        const perRow = Math.max(1, Math.ceil(Math.sqrt(layer.count * 1.6)));
        let placed = 0;
        let row = 0;
        while (placed < layer.count) {
          const inRow = Math.min(perRow, layer.count - placed);
          for (let i = 0; i < inRow; i += 1) {
            const spread = (i - (inRow - 1) / 2) * layer.size * 2.05;
            elements.push({
              kind: 'coin',
              x: baseX + spread + (random() - 0.5) * layer.size * 0.25,
              y: baseY - row * layer.size * 0.72 - appear * 0 + 0,
              rx: layer.size,
              ry: layer.size * 0.42,
              color: layer.color,
              rim: layer.rim ?? layer.color,
              opacity: appear,
            });
          }
          placed += inRow;
          row += 1;
        }
        break;
      }
      default:
        throw new Error(`未知插画图层: ${layer.kind}`);
    }
  }
  return {viewBox: `0 0 ${viewW} ${viewH.toFixed(2)}`, viewW, viewH, background, elements, progress};
}

/** 自检：每个图层种类都必须产出对应的元素种类（scatter/particles 都产出 dot，ring 产出 ellipse）。 */
export const LAYER_TO_ELEMENT = Object.freeze({
  sky: 'background', sun: 'sun', beam: 'beam', scatter: 'dot',
  particles: 'dot', sphere: 'sphere', ring: 'ellipse', ground: 'ground',
  figure: 'figure', coins: 'coin', mountain: 'mountain', mist: 'mist', shaft: 'shaft', city: 'city', speedlines: 'speedlines',
});

export function validateIllustration() {
  const samples = {
    sky: {kind: 'sky', top: '#000000', bottom: '#ffffff'},
    sun: {kind: 'sun', x: 0.5, y: 0.2, r: 0.1, color: '#ffffff'},
    beam: {kind: 'beam', from: [0, 0], to: [1, 1], color: '#ffffff'},
    scatter: {kind: 'scatter', origin: [0.5, 0.5], direction: [1, 0], color: '#ffffff', count: 3},
    particles: {kind: 'particles', color: '#ffffff', count: 3},
    sphere: {kind: 'sphere', x: 0.5, y: 0.5, r: 0.2, color: '#ffffff'},
    ring: {kind: 'ring', x: 0.5, y: 0.5, r: 0.3, color: '#ffffff'},
    ground: {kind: 'ground', y: 0.7, color: '#ffffff'},
    figure: {kind: 'figure', x: 0.5, y: 0.8, color: '#ffffff', accent: '#000000'},
    coins: {kind: 'coins', x: 0.5, y: 0.8, color: '#ffcc00', count: 4},
    mountain: {kind: 'mountain', x: 0.5, y: 0.7, color: '#333333'},
    mist: {kind: 'mist', y: 0.6, color: '#ffffff'},
    shaft: {kind: 'shaft', from: [0.5, 0.1], to: [0.5, 0.9], color: '#ffffff'},
    city: {kind: 'city', y: 0.8, color: '#111111', accent: '#00ffff'},
    speedlines: {kind: 'speedlines', x: 0.5, y: 0.5, color: '#000000'},
  };
  const missing = [];
  for (const kind of ILLUSTRATION_LAYER_KINDS) {
    const sample = samples[kind];
    if (!sample) { missing.push(kind); continue; }
    const frame = illustrationFrame({type: 'illustration', layers: [sample]}, {seconds: 1, durationSeconds: 2, aspect: 1.6});
    const expected = LAYER_TO_ELEMENT[kind];
    const produced = expected === 'background' ? (frame.background ? 'background' : null) : frame.elements.some(e => e.kind === expected) ? expected : null;
    if (produced !== expected) missing.push(`${kind}→${expected}`);
  }
  if (missing.length) throw new Error(`插画图层缺少 resolver 覆盖: ${missing.join(', ')}`);
  return {kinds: ILLUSTRATION_LAYER_KINDS.length, layerToElement: {...LAYER_TO_ELEMENT}};
}
