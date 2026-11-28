import React from 'react';
import type {ReactNode} from 'react';
import {alpha, safeArea, type ThemeTokens} from '../kit/theme';

export type CinematicSceneProps = {
  theme: ThemeTokens;
  visual: ReactNode;
  caption: ReactNode;
  eyebrow: string;
  heading: string;
  emphasis?: string;
  caveat: string;
  sources: string;
  progress: number;
  width: number;
  height: number;
  entrance: number;
  /** 背景是视频/图片素材时，文字需要更强的压光，否则会被亮部吃掉。 */
  hasMedia?: boolean;
};

/**
 * 电影版式。
 *
 * 规则只有一条：**画面是主体，字是字幕**。
 * 没有页眉、没有要点列表、没有标题块；只在画面下三分之一压一行短句，
 * 字距拉开、字重变轻，像片头字幕而不是信息卡。
 */
export const CinematicScene: React.FC<CinematicSceneProps> = ({
  theme, visual, caption, eyebrow, heading, emphasis, caveat, sources, progress, width, height, entrance, hasMedia = false,
}) => {
  const area = safeArea(true);
  const t = Math.min(1, entrance * 1.2);
  const size = Math.round(width * (heading.length > 12 ? 0.052 : 0.064));
  const highlight = (text: string): ReactNode => {
    if (!emphasis || !text.includes(emphasis)) return text;
    return text.split(emphasis).map((part, i) => (
      <React.Fragment key={i}>{i > 0 && <span style={{color: theme.accent}}>{emphasis}</span>}{part}</React.Fragment>
    ));
  };

  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', color: theme.foreground}}>
      <div style={{position: 'absolute', inset: 0, opacity: 0.5 + 0.5 * t}}>{visual}</div>

      {/* 素材背景再压一层：视频的亮部会吃掉文字，必须给一条实心带 */}
      {hasMedia ? (
        <div style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.46, pointerEvents: 'none',
          background: `linear-gradient(to top, ${alpha(theme.background, 0.97)} 0%, ${alpha(theme.background, 0.9)} 55%, ${alpha(theme.background, 0.4)} 82%, transparent 100%)`,
        }}/>
      ) : null}

      {/* 字幕带压光：只压下三分之一，画面主体保持干净 */}
      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.42, pointerEvents: 'none',
        background: `linear-gradient(to top, ${alpha(theme.background, 0.94)} 0%, ${alpha(theme.background, 0.6)} 42%, transparent 100%)`,
      }}/>

      <div style={{
        position: 'absolute', left: width * 0.1, right: width * 0.1, bottom: height * (area.captionBand + 0.1),
        opacity: t, transform: `translateY(${(1 - t) * 14}px)`,
      }}>
        <div style={{fontFamily: theme.fonts.caption, fontSize: 12, letterSpacing: 8, color: theme.accent, marginBottom: height * 0.016}}>{eyebrow}</div>
        <div style={{
          fontFamily: theme.fonts.heading, fontSize: size, fontWeight: theme.type.headingWeight,
          letterSpacing: 3, lineHeight: 1.42, textWrap: 'balance',
          textShadow: `0 2px ${size * 0.5}px ${alpha(theme.background, 0.9)}`,
        }}>{highlight(heading)}</div>
      </div>

      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, bottom: height * (area.captionBand + 0.055), display: 'flex', justifyContent: 'space-between', gap: 16, fontFamily: theme.fonts.caption, fontSize: 10.5, color: alpha(theme.muted, 0.75)}}>
        <span style={{flex: 1}}>{caveat}</span>
        <span>{sources}</span>
      </div>

      <div style={{position: 'absolute', left: 0, bottom: 0, height: 1.5, width: `${Math.min(100, Math.max(0, progress * 100))}%`, background: alpha(theme.accent, 0.7)}}/>

      {caption}
    </div>
  );
};
