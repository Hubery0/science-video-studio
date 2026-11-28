import React from 'react';
import type {ReactNode} from 'react';
import {alpha, safeArea, type ThemeTokens} from '../kit/theme';

export type PosterSceneProps = {
  theme: ThemeTokens;
  visual: ReactNode;
  caption: ReactNode;
  eyebrow: string;
  heading: string;
  emphasis?: string;
  description: string;
  caveat: string;
  sources: string;
  progress: number;
  width: number;
  height: number;
  entrance: number;
};

/**
 * 海报版式。
 *
 * 与 editorial 的差别在层级关系：这里**标题就是画面**。
 * 忽略要点列表，把标题放到巨大，压在满幅图像上，其他地方全部留空。
 * 适合一句结论就能立住的题材（数据结论、金句、案件定名）。
 */
export const PosterScene: React.FC<PosterSceneProps> = ({
  theme, visual, caption, eyebrow, heading, emphasis, description, caveat, sources, progress, width, height, entrance,
}) => {
  const area = safeArea(true);
  const t = Math.min(1, entrance * 1.4);
  const lines = heading.split('\n');
  const titleSize = Math.round(width * (0.105 + Math.max(0, 3 - [...heading].length / 6) * 0.012));
  const highlight = (text: string): ReactNode => {
    if (!emphasis || !text.includes(emphasis)) return text;
    return text.split(emphasis).map((part, i) => (
      <React.Fragment key={i}>{i > 0 && <span style={{color: theme.accent}}>{emphasis}</span>}{part}</React.Fragment>
    ));
  };

  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', color: theme.foreground}}>
      <div style={{position: 'absolute', inset: 0, opacity: 0.42 + 0.58 * t}}>{visual}</div>
      {/* 上暗下暗的压光，让巨字在任何画面上都立得住 */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        background: `linear-gradient(180deg, ${alpha(theme.background, 0.55)} 0%, ${alpha(theme.background, 0.12)} 26%, ${alpha(theme.background, 0.12)} 54%, ${alpha(theme.background, 0.72)} 82%, ${alpha(theme.background, 0.94)} 100%)`,
      }}/>

      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, top: height * 0.3, textAlign: 'center'}}>
        <div style={{
          fontFamily: theme.fonts.caption, fontSize: 14, letterSpacing: 6,
          color: theme.accent, marginBottom: height * 0.022,
          opacity: t, transform: `translateY(${(1 - t) * 12}px)`,
        }}>{eyebrow}</div>
        <h1 style={{
          margin: 0,
          fontFamily: theme.fonts.heading,
          fontSize: titleSize,
          fontWeight: theme.type.headingWeight,
          lineHeight: 1.1,
          letterSpacing: theme.type.tracking,
          whiteSpace: 'pre-line',
          textWrap: 'balance',
          opacity: t,
          transform: `translateY(${(1 - t) * 18}px) scale(${0.98 + 0.02 * t})`,
          textShadow: theme.surface.glow > 0.4 ? `0 0 ${titleSize * 0.5}px ${alpha(theme.accent, 0.35)}` : undefined,
        }}>{lines.map((line, i) => <div key={i}>{highlight(line)}</div>)}</h1>
        {description ? <p style={{
          margin: `${height * 0.026}px auto 0`, maxWidth: width * 0.72,
          fontFamily: theme.fonts.body, fontSize: 19, lineHeight: 1.7,
          color: alpha(theme.foreground, 0.82), opacity: t,
        }}>{description}</p> : null}
      </div>

      {/* 上下两道细线当作海报边框 */}
      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, top: height * 0.16, height: 1, background: alpha(theme.muted, 0.35)}}/>
      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, bottom: height * (area.captionBand + 0.1), height: 1, background: alpha(theme.muted, 0.35)}}/>

      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, bottom: height * (area.captionBand + 0.135), display: 'flex', justifyContent: 'space-between', gap: 16, fontFamily: theme.fonts.caption, fontSize: 11, color: alpha(theme.muted, 0.9)}}>
        <span style={{flex: 1}}>{caveat}</span>
        <span>{sources}</span>
      </div>

      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: Math.max(2, theme.composition.ruleWeight), background: alpha(theme.muted, 0.18)}}>
        <div style={{height: '100%', width: `${Math.min(100, Math.max(0, progress * 100))}%`, background: theme.accent}}/>
      </div>

      {caption}
    </div>
  );
};
