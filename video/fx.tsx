import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {timeline} from '../engine/schema.mjs';
import type {ThemeTokens} from './kit/theme';
import {alpha} from './kit/theme';

/**
 * 全场特效层。
 *
 * 三件事，都要求确定性（同帧同画面）：
 *  1. 尘粒氛围：整片慢速漂浮的微尘，给静止构图一点空气感；
 *  2. 切点火花：镜头交界处从中心炸开的粒子 + 扩散环 + 短暂辉光；
 *  3. 光扫：沿转场方向掠过画面的细光带。
 *
 * 特效只叠在画面上方、不进入字幕安全带，避免影响可读性。
 */

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function prng(seed: number) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

type FxProfile = {
  frames: number;
  sparks: number;
  sparkReach: number;
  bloom: number;
  ring: boolean;
  sweep: boolean;
};

/** 转场类型决定特效的"性格"：快切短促、溶解绵长、闪光更亮。 */
function profileFor(type: string): FxProfile {
  switch (type) {
    case 'flash': return {frames: 14, sparks: 26, sparkReach: 62, bloom: 0.5, ring: true, sweep: false};
    case 'wipe': return {frames: 16, sparks: 14, sparkReach: 40, bloom: 0.22, ring: false, sweep: true};
    case 'iris': return {frames: 20, sparks: 18, sparkReach: 34, bloom: 0.28, ring: true, sweep: false};
    case 'dissolve': return {frames: 24, sparks: 16, sparkReach: 44, bloom: 0.2, ring: false, sweep: false};
    case 'slide': return {frames: 14, sparks: 10, sparkReach: 30, bloom: 0.16, ring: false, sweep: true};
    default: return {frames: 12, sparks: 20, sparkReach: 52, bloom: 0.3, ring: true, sweep: false};
  }
}

const MOTE_COUNT = 26;

/** 尘粒：固定种子，位置只随帧缓慢上浮并循环。 */
const Motes: React.FC<{theme: ThemeTokens; frame: number; width: number; height: number}> = ({theme, frame, width, height}) => {
  const random = prng(90210);
  const motes = Array.from({length: MOTE_COUNT}, (_, i) => {
    const baseX = random() * 100;
    const baseY = random() * 100;
    const speed = 0.006 + random() * 0.012;
    const size = 1 + random() * 2.2;
    const sway = Math.sin(frame * 0.012 + i) * 1.2;
    return {
      key: i,
      left: `${(baseX + sway + 100) % 100}%`,
      top: `${(baseY - frame * speed * 100 + 1000) % 100}%`,
      size,
      opacity: 0.1 + random() * 0.22,
    };
  });
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {motes.map(mote => (
        <div key={mote.key} style={{
          position: 'absolute', left: mote.left, top: mote.top,
          width: mote.size, height: mote.size, borderRadius: '50%',
          background: theme.foreground, opacity: mote.opacity,
          filter: 'blur(0.4px)',
        }}/>
      ))}
    </AbsoluteFill>
  );
};

type BurstProps = {theme: ThemeTokens; age: number; profile: FxProfile; width: number; height: number; seed: number};

/** 切点火花：从画面中心向外炸开，按 easeOut 扩散并淡出。 */
const Burst: React.FC<BurstProps> = ({theme, age, profile, width, height, seed}) => {
  const t = clamp01(age / profile.frames);
  if (t >= 1) return null;
  const random = prng(seed);
  const fade = 1 - t;
  const cx = width / 2;
  const cy = height * 0.42;
  const reach = (Math.min(width, height) / 100) * profile.sparkReach * easeOut(t);
  const sparks = Array.from({length: profile.sparks}, (_, i) => {
    const angle = (i / profile.sparks) * Math.PI * 2 + random() * 0.5;
    const distance = reach * (0.55 + random() * 0.75);
    const size = 2 + random() * 4;
    return {
      key: i,
      x: cx + Math.cos(angle) * distance,
      y: cy + Math.sin(angle) * distance,
      size: size * (0.5 + fade * 0.8),
      opacity: fade * (0.5 + random() * 0.5),
    };
  });
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {profile.bloom > 0 ? (
        <div style={{
          position: 'absolute', left: cx - width * 0.34, top: cy - width * 0.34,
          width: width * 0.68, height: width * 0.68, borderRadius: '50%',
          background: `radial-gradient(circle, ${theme.accent} 0%, transparent 62%)`,
          opacity: profile.bloom * fade * fade,
          filter: 'blur(18px)',
        }}/>
      ) : null}
      {profile.ring ? (
        <div style={{
          position: 'absolute', left: cx - reach, top: cy - reach, width: reach * 2, height: reach * 2,
          borderRadius: '50%', border: `1.5px solid ${theme.accent}`,
          opacity: fade * 0.55,
        }}/>
      ) : null}
      {sparks.map(spark => (
        <div key={spark.key} style={{
          position: 'absolute', left: spark.x, top: spark.y,
          width: spark.size, height: spark.size, borderRadius: '50%',
          background: spark.key % 3 === 0 ? theme.secondary : theme.accent,
          opacity: spark.opacity,
          boxShadow: `0 0 ${spark.size * 2}px ${theme.accent}`,
        }}/>
      ))}
    </AbsoluteFill>
  );
};

/** 光扫：一条柔和的斜向光带快速掠过。 */
const Sweep: React.FC<{theme: ThemeTokens; age: number; profile: FxProfile; width: number; height: number}> = ({theme, age, profile, width, height}) => {
  const t = clamp01(age / profile.frames);
  if (t >= 1) return null;
  const x = -width * 0.4 + t * width * 1.8;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden'}}>
      <div style={{
        position: 'absolute', left: x, top: -height * 0.2, width: width * 0.28, height: height * 1.4,
        transform: 'rotate(14deg)',
        background: `linear-gradient(90deg, transparent, ${theme.foreground}22, transparent)`,
        opacity: (1 - t) * 0.9,
      }}/>
    </AbsoluteFill>
  );
};

export type FxLayerProps = {project: {scenes: {durationSeconds: number}[]; fps: number}; theme: ThemeTokens};

/**
 * 根据时间线计算当前帧附近是否有镜头交界，并叠加对应特效。
 * 只在切点前后非常短的时间内出现，避免整片都在发光。
 */
export const FxLayer: React.FC<FxLayerProps> = ({project, theme}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const scenes = timeline(project as never) as unknown as {start: number}[];
  const profile = profileFor(theme.transition.type);

  let active: {age: number; seed: number} | null = null;
  for (const [index, scene] of scenes.entries()) {
    if (index === 0) continue;
    const age = frame - scene.start;
    if (age >= 0 && age < profile.frames) {
      active = {age, seed: 4096 + index * 7919};
      break;
    }
  }

  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {/* 电影调色：青橙分离 + halation + 强暗角。这是"像电影"的最后一道工序，
          不是简单调饱和度：暖调压在高光区、冷调压在阴影区，中间加一层中心透明的暗角。 */}
      {theme.surface.grade === 'cinematic' ? (
        <>
          <AbsoluteFill style={{background: `radial-gradient(120% 85% at 76% 20%, ${alpha(theme.accent, 0.2)} 0%, transparent 58%)`, mixBlendMode: 'screen'}}/>
          <AbsoluteFill style={{background: `radial-gradient(130% 95% at 14% 88%, ${alpha(theme.secondary, 0.24)} 0%, transparent 62%)`, mixBlendMode: 'screen'}}/>
          <AbsoluteFill style={{background: `radial-gradient(115% 95% at 50% 48%, transparent 38%, ${alpha(theme.background, 0.62)} 100%)`}}/>
          <AbsoluteFill style={{background: alpha(theme.accent, 0.05), mixBlendMode: 'soft-light'}}/>
        </>
      ) : null}
      {/* 一般的暖冷补光：非电影调色时使用 */}
      {theme.surface.glow > 0.4 && theme.surface.grade !== 'cinematic' ? (
        <AbsoluteFill style={{
          background: `radial-gradient(120% 80% at 16% 6%, ${alpha(theme.accent, 0.1 + theme.surface.glow * 0.06)} 0%, transparent 58%), radial-gradient(130% 90% at 88% 96%, ${alpha(theme.secondary, 0.07)} 0%, transparent 60%)`,
          mixBlendMode: 'screen',
        }}/>
      ) : null}
      <Motes theme={theme} frame={frame} width={width} height={height}/>
      {active ? <Burst theme={theme} age={active.age} profile={profile} width={width} height={height} seed={active.seed}/> : null}
      {active && profile.sweep ? <Sweep theme={theme} age={active.age} profile={profile} width={width} height={height}/> : null}
    </AbsoluteFill>
  );
};
