import type {CSSProperties} from 'react';
import {ENTRANCE_ORDER, primitiveStyle, toCss} from '../../engine/grammar.mjs';
import type {ThemeTokens} from './theme';

export type Entrance = {t: number; css: CSSProperties; primitive: string};

/** 入场最多占用镜头时长的这个比例，剩下的时间必须留给"看"。 */
const ENTRANCE_BUDGET = 0.35;

export type EntrancePlan = {
  /** 实际使用的错峰帧数（可能被压缩）。 */
  stagger: number;
  /** 实际使用的单元素入场帧数。 */
  frames: number;
  /** 压缩系数：1 表示原样，小于 1 表示为了塞进镜头而加快。 */
  scale: number;
  entries: {name: string; startFrame: number; frames: number; primitive: string; ease: string}[];
};

/**
 * 入场编排表。
 *
 * 关键约束：整组入场必须在镜头前 35% 内完成，否则短镜头（2 秒）里最后一个元素
 * 会拖到片尾才出现——表现为"这个镜头没有画面"。这是实际踩过的坑。
 */
export function entrancePlan(theme: ThemeTokens, durationInFrames: number): EntrancePlan {
  const rawStagger = Math.max(1, theme.motion?.staggerFrames ?? 6);
  const rawFrames = Math.max(4, theme.tempo?.entranceFrames ?? 12);
  const count = ENTRANCE_ORDER.length;
  const total = rawStagger * (count - 1) + rawFrames;
  const budget = Math.max(rawFrames, durationInFrames * ENTRANCE_BUDGET);
  const scale = total > budget ? budget / total : 1;
  const stagger = Math.max(1, rawStagger * scale);
  const frames = Math.max(3, rawFrames * scale);
  const primitive = theme.motion?.entrance ?? 'fade-up';
  const ease = theme.motion?.ease ?? 'out-cubic';
  return {
    stagger,
    frames,
    scale,
    entries: ENTRANCE_ORDER.map((name, index) => ({name, startFrame: index * stagger, frames, primitive, ease})),
  };
}

/** 逐元素样式表；时序完全来自风格包 + 压缩后的编排，组件不写死帧数。 */
export function entranceMap(theme: ThemeTokens, frame: number, durationInFrames: number): Record<string, Entrance> {
  const plan = entrancePlan(theme, durationInFrames);
  const map: Record<string, Entrance> = {};
  for (const spec of plan.entries) {
    const style = primitiveStyle({primitive: spec.primitive, frame, startFrame: spec.startFrame, frames: spec.frames, ease: spec.ease});
    map[spec.name] = {t: style.t ?? 0, css: toCss(style) as CSSProperties, primitive: spec.primitive};
  }
  return map;
}

/** 要点逐条入场：在编排表基础上再加一层错峰，但同样要落在预算内。 */
export function staggerStyle(theme: ThemeTokens, frame: number, plan: EntrancePlan, index: number): CSSProperties {
  const style = primitiveStyle({
    primitive: theme.motion.entrance,
    frame,
    startFrame: plan.frames + index * plan.stagger,
    frames: plan.frames,
    ease: theme.motion.ease,
  });
  return toCss(style) as CSSProperties;
}

/** 场景整体的入场/出场包络：让切点之间不是硬跳，但也不拖慢信息节奏。 */
export function sceneEnvelope(theme: ThemeTokens, frame: number, durationInFrames: number, transitionFrames = 0) {
  const inFrames = Math.max(1, transitionFrames || Math.round(theme.tempo.entranceFrames * 0.6));
  const outFrames = Math.max(1, Math.round(theme.tempo.entranceFrames * 0.5));
  const enter = Math.min(1, frame / inFrames);
  const exit = Math.min(1, Math.max(0, (durationInFrames - frame) / outFrames));
  return {enter, exit, opacity: Math.min(enter, exit)};
}
