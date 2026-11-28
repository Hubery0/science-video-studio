import React from 'react';
import {alpha, safeArea, type ThemeTokens} from './theme';

/** 顶部信息条 + 进度线。竖屏把进度线放到最顶端，避免和字幕带抢空间。 */
export const HeaderBar: React.FC<{
  theme: ThemeTokens;
  domain: string;
  mode?: string;
  index: number;
  total: number;
  portrait: boolean;
  width: number;
  height: number;
}> = ({theme, domain, mode, index, total, portrait, width, height}) => {
  const area = safeArea(portrait);
  const top = height * (portrait ? area.top * 0.58 : 0.055);
  const side = width * area.side;
  return (
    <>
      <div style={{
        position: 'absolute', top, left: side, right: side,
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
        fontFamily: theme.fonts.caption, fontSize: 12.5,
        letterSpacing: theme.type.uppercaseEyebrow ? 3 : 2.4,
        textTransform: theme.type.uppercaseEyebrow ? 'uppercase' : 'none',
        color: theme.muted,
      }}>
        <span>{[mode, domain].filter(Boolean).join(' · ')}</span>
        <span>{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>
      </div>
      <div style={{position: 'absolute', top: top + 24, left: side, right: side, height: theme.composition.ruleWeight, background: alpha(theme.muted, 0.28)}}/>
    </>
  );
};

/** 播放进度：竖屏贴顶，横屏贴底，厚度取风格包的 ruleWeight。 */
export const ProgressLine: React.FC<{theme: ThemeTokens; progress: number; portrait: boolean}> = ({theme, progress, portrait}) => (
  <div style={{position: 'absolute', left: 0, right: 0, top: portrait ? 0 : undefined, bottom: portrait ? undefined : 0, height: Math.max(2, theme.composition.ruleWeight), background: alpha(theme.muted, 0.18)}}>
    <div style={{height: '100%', width: `${Math.min(100, Math.max(0, progress * 100))}%`, background: theme.accent}}/>
  </div>
);

/** 出处与免责说明：竖屏放到页眉下方，彻底避开图形与底部交互区；横屏放在字幕上方。 */
export const Footnote: React.FC<{
  theme: ThemeTokens;
  caveat: string;
  sources: string;
  portrait: boolean;
  width: number;
  placement: 'top' | 'bottom';
  offset: number;
}> = ({theme, caveat, sources, portrait, width, placement, offset}) => {
  const area = safeArea(portrait);
  const side = width * area.side;
  return (
    <div style={{
      position: 'absolute', left: side, right: side,
      ...(placement === 'top' ? {top: offset} : {bottom: offset}),
      fontFamily: theme.fonts.caption, fontSize: portrait ? 11 : 12, lineHeight: 1.45, color: theme.muted,
      textAlign: placement === 'top' ? 'right' : 'left',
    }}>
      <div>{caveat}</div>
      {sources ? <div style={{marginTop: 3, opacity: 0.85}}>资料 · {sources}</div> : null}
    </div>
  );
};
