import React from 'react';
import {AbsoluteFill} from 'remotion';
import {alpha, type ThemeTokens} from './theme';

/**
 * 程序化材质层。
 *
 * 全部用 CSS 渐变或内联 SVG 滤镜生成：不依赖任何图片素材，不读取随机数，
 * 因此同一帧在任何机器上渲染结果一致（确定性是渲染契约的一部分）。
 */

const NOISE_SVG = (frequency: number, contrast: number) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/><feComponentTransfer><feFuncA type='linear' slope='${contrast}'/></feComponentTransfer></filter><rect width='120' height='120' filter='url(%23n)'/></svg>`,
  )}")`;

/** 确定性星空：固定种子 LCG，模块加载时算一次，不参与逐帧渲染。 */
const starField = (count: number) => {
  let seed = 20260101;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({length: count}, () => ({
    x: next() * 100,
    y: next() * 100,
    size: 1 + Math.floor(next() * 2.4),
    opacity: 0.18 + next() * 0.5,
  }));
};

const STARS = starField(90);

const layer = (style: React.CSSProperties, key: string) => (
  <div key={key} style={{position: 'absolute', inset: 0, pointerEvents: 'none', ...style}}/>
);

function textureLayers(texture: string, theme: ThemeTokens) {
  const {muted, accent, secondary, background, foreground} = theme;
  const o = theme.surface.textureOpacity;
  switch (texture) {
    case 'paper':
      return [
        layer({opacity: o, backgroundImage: `repeating-linear-gradient(0deg, ${alpha(foreground, 0.05)} 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, ${alpha(foreground, 0.03)} 0 1px, transparent 1px 4px)`}, 'paper'),
        layer({opacity: o * 0.9, backgroundImage: NOISE_SVG(0.9, 0.35), mixBlendMode: 'multiply'}, 'paper-noise'),
      ];
    case 'newsprint':
      return [
        layer({opacity: o, backgroundImage: `radial-gradient(${alpha(foreground, 0.22)} 0.6px, transparent 0.7px)`, backgroundSize: '4px 4px'}, 'news-dot'),
        layer({opacity: o * 0.8, backgroundImage: NOISE_SVG(1.4, 0.28), mixBlendMode: 'multiply'}, 'news-noise'),
      ];
    case 'grain':
    case 'noise':
      return [layer({opacity: o, backgroundImage: NOISE_SVG(texture === 'grain' ? 0.75 : 1.6, 0.42), mixBlendMode: 'overlay'}, 'grain')];
    case 'scanline':
      return [layer({opacity: o, backgroundImage: `repeating-linear-gradient(0deg, ${alpha(foreground, 0.5)} 0 1px, transparent 1px 3px)`}, 'scan')];
    case 'grid':
      return [layer({opacity: o, backgroundImage: `repeating-linear-gradient(0deg, ${alpha(muted, 0.55)} 0 1px, transparent 1px 40px), repeating-linear-gradient(90deg, ${alpha(muted, 0.55)} 0 1px, transparent 1px 40px)`}, 'grid')];
    case 'blueprint':
      return [
        layer({opacity: o, backgroundImage: `repeating-linear-gradient(0deg, ${alpha(secondary, 0.5)} 0 1px, transparent 1px 24px), repeating-linear-gradient(90deg, ${alpha(secondary, 0.5)} 0 1px, transparent 1px 24px)`}, 'bp-fine'),
        layer({opacity: o * 0.7, backgroundImage: `repeating-linear-gradient(0deg, ${alpha(secondary, 0.7)} 0 1px, transparent 1px 120px), repeating-linear-gradient(90deg, ${alpha(secondary, 0.7)} 0 1px, transparent 1px 120px)`}, 'bp-coarse'),
      ];
    case 'stars':
      return [
        <div key="stars" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
          {STARS.map((s, i) => (
            <div key={i} style={{position: 'absolute', left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, borderRadius: '50%', background: theme.foreground, opacity: s.opacity * Math.min(1, o / 0.14)}}/>
          ))}
        </div>,
      ];

    case 'halftone':
      return [layer({opacity: o * 1.6, backgroundImage: `radial-gradient(${alpha(accent, 0.5)} 1.4px, transparent 1.5px)`, backgroundSize: '9px 9px'}, 'halftone')];
    case 'woodcut':
      return [
        layer({opacity: o, backgroundImage: NOISE_SVG(0.35, 0.9), mixBlendMode: 'multiply'}, 'wood'),
        layer({opacity: o * 0.5, backgroundImage: `repeating-linear-gradient(38deg, ${alpha(foreground, 0.4)} 0 2px, transparent 2px 7px)`}, 'wood-line'),
      ];
    case 'chalk':
      return [layer({opacity: o, backgroundImage: NOISE_SVG(1.1, 0.55), mixBlendMode: 'screen'}, 'chalk')];
    case 'risograph':
      return [
        layer({opacity: o, backgroundImage: `radial-gradient(${alpha(accent, 0.55)} 1px, transparent 1.1px)`, backgroundSize: '7px 7px'}, 'riso-a'),
        layer({opacity: o * 0.7, backgroundImage: `radial-gradient(${alpha(secondary, 0.5)} 1px, transparent 1.1px)`, backgroundSize: '11px 11px', backgroundPosition: '3px 5px'}, 'riso-b'),
      ];
    case 'glass':
      return [
        layer({opacity: 1, background: `radial-gradient(60% 45% at 18% 12%, ${alpha(secondary, 0.3)}, transparent 70%), radial-gradient(55% 40% at 84% 82%, ${alpha(accent, 0.26)}, transparent 70%)`}, 'glass-grad'),
      ];
    case 'vignette':
      return [];
    case 'crt':
      return [
        layer({opacity: o, backgroundImage: `repeating-linear-gradient(0deg, ${alpha(foreground, 0.6)} 0 1px, transparent 1px 4px)`}, 'crt-scan'),
        layer({opacity: 0.18, background: `radial-gradient(70% 55% at 50% 50%, transparent 55%, ${background} 100%)`}, 'crt-curve'),
      ];
    default:
      return [];
  }
}

export const Texture: React.FC<{theme: ThemeTokens}> = ({theme}) => {
  const {texture, vignette} = theme.surface;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {textureLayers(texture, theme)}
      {vignette > 0 && layer({opacity: vignette, background: `radial-gradient(ellipse at 50% 46%, transparent 42%, ${theme.background} 100%)`}, 'vignette')}
    </AbsoluteFill>
  );
};
