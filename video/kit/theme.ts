import type {CSSProperties} from 'react';

/** resolveTheme() 的返回结构；渲染层只依赖这些 token，不判断"当前是哪个风格"。 */
export type ThemeTokens = {
  packId: string;
  packLabel: string;
  packTags: string[];
  background: string;
  foreground: string;
  muted: string;
  accent: string;
  secondary: string;
  colors: Record<string, string>;
  fonts: {heading: string; body: string; caption: string};
  type: {
    headingWeight: number; bodyWeight: number; tracking: number;
    headingScale: number; lineHeight: number; uppercaseEyebrow: boolean;
  };
  surface: {
    texture: string; textureOpacity: number; corners: number;
    border: string; shadow: number; vignette: number; blur: number; glow: number;
    grade: 'none' | 'cinematic';
  };
  composition: {
    archetype: 'editorial' | 'vertical' | 'poster' | 'cinematic';
    anchor: 'split' | 'stack' | 'overlay' | 'full';
    margin: number;
    density: 'sparse' | 'balanced' | 'dense';
    titleScale: number;
    ruleWeight: number;
    posterTitle: boolean;
  };
  motion: {
    tempo: 'calm' | 'balanced' | 'energetic';
    entrance: string; exit: string; ease: string;
    staggerFrames: number; drift: number; beatFrames: number;
  };
  tempo: {entranceFrames: number; stagger: number; beat: number};
  transition: {type: string; frames: number};
  sound: {density: string; bgmLevelDb: number; duckDb: number};
  caption: {
    position: 'bottom' | 'center' | 'lower-third';
    boxed: boolean; maxCharsPerLine: number; uppercase: boolean;
    radius: number; weight: number; tracking: number; karaoke: boolean;
  };
  preferredVisuals: string[];
};

/** 9:16 竖屏安全区：与应用交付体检共用一份常量，避免两边数值漂移。 */
export {SAFE_AREA, safeArea} from '../../engine/safe_area.mjs';

/** 虚拟画布统一宽度：竖屏 720，横屏 1280；渲染时整体等比缩放。 */
export function virtualCanvas(width: number, height: number) {
  const portrait = height > width;
  const baseWidth = portrait ? 720 : 1280;
  return {portrait, baseWidth, baseHeight: (height / width) * baseWidth, scale: width / baseWidth};
}

export const densityGap = (density: string) => (density === 'dense' ? 10 : density === 'sparse' ? 26 : 16);

export const borderCss = (border: string, color: string): CSSProperties => {
  if (border === 'hairline') return {border: `1px solid ${color}`};
  if (border === 'thick') return {border: `3px solid ${color}`};
  return {};
};

/** 把十六进制颜色加透明度，避免各处手写 rgba。 */
export function alpha(hex: string, opacity: number) {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map(c => c + c).join('') : value;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const a = Math.max(0, Math.min(1, opacity));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
