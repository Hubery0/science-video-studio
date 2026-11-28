import React from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {alpha, safeArea, type ThemeTokens} from '../kit/theme';

export type VerticalSceneProps = {
  theme: ThemeTokens;
  /** 满幅画面（插画/表格/媒体），铺在最底层。 */
  visual: ReactNode;
  /** 横排字幕节点，仍留在底部安全区以保证可读性。 */
  caption: ReactNode;
  eyebrow: string;
  heading: string;
  emphasis?: string;
  description: string;
  keyPoints: string[];
  caveat: string;
  sources: string;
  index: number;
  total: number;
  progress: number;
  width: number;
  height: number;
  /** 入场进度 0..1，由调用方按风格包的入场编排给出。 */
  entrance: number;
};

/**
 * 竖排古文版式。
 *
 * 与 editorial 的根本区别不是配色，而是**文字方向与画面结构**：
 *  - 文字右起竖排，像题在画上的跋；
 *  - 没有页眉横幅，只有右侧一条细进度线；
 *  - 标题旁落一枚朱红印章；
 *  - 画面满幅，文字压在留白处，不切成"左文右图"的格子。
 */
export const VerticalScene: React.FC<VerticalSceneProps> = ({
  theme, visual, caption, eyebrow, heading, emphasis, description, keyPoints,
  caveat, sources, index, total, progress, width, height, entrance,
}) => {
  const area = safeArea(true);
  const right = width * 0.12;
  const top = height * 0.12;
  const columnHeight = height * 0.64;
  const sealChar = [...heading][0] ?? '';
  const highlight = (text: string): ReactNode => {
    if (!emphasis || !text.includes(emphasis)) return text;
    return text.split(emphasis).map((part, i) => (
      <React.Fragment key={i}>{i > 0 && <span style={{color: theme.accent}}>{emphasis}</span>}{part}</React.Fragment>
    ));
  };

  const verticalText: CSSProperties = {
    writingMode: 'vertical-rl',
    textOrientation: 'upright',
    fontFamily: theme.fonts.heading,
  };

  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', color: theme.foreground, fontFamily: theme.fonts.body}}>
      <div style={{position: 'absolute', inset: 0, opacity: 0.35 + 0.65 * Math.min(1, entrance * 1.4)}}>{visual}</div>
      {/* 纸面压光：让竖排文字所在的一侧更亮，读起来像画上的题跋 */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        background: `linear-gradient(255deg, ${alpha(theme.background, 0.92)} 0%, ${alpha(theme.background, 0.72)} 38%, ${alpha(theme.background, 0.16)} 66%, transparent 100%)`,
      }}/>

      {/* 右侧细进度线，替代横条页眉 */}
      <div style={{position: 'absolute', right: width * 0.055, top: height * 0.1, width: Math.max(2, theme.composition.ruleWeight), height: height * 0.8, background: alpha(theme.muted, 0.22)}}>
        <div style={{width: '100%', height: `${Math.min(100, Math.max(0, progress * 100))}%`, background: theme.accent}}/>
      </div>

      <div style={{position: 'absolute', top: right * 0.18, right: width * 0.055 + 14, ...verticalText, fontSize: 12, letterSpacing: 6, color: alpha(theme.muted, 0.9), writingMode: 'vertical-rl'}}>
        {`${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`}
      </div>

      {/* 竖排正文：用真正的竖排流（<br> 分栏），不要用 flex 逐块摆——逐块摆一定会互相压叠 */}
      <div style={{
        position: 'absolute', top, right, height: columnHeight, maxWidth: width * 0.62,
        writingMode: 'vertical-rl', textOrientation: 'upright',
        fontFamily: theme.fonts.heading,
        opacity: 0.2 + 0.8 * Math.min(1, entrance * 1.3),
        overflow: 'hidden',
      }}>
        <span style={{fontSize: 16, letterSpacing: 5, color: theme.accent}}>{eyebrow}</span>
        <br/>
        <span style={{fontSize: Math.round(width * 0.078), fontWeight: theme.type.headingWeight, letterSpacing: 4, lineHeight: 1.3}}>{highlight(heading)}</span>
        <br/>
        {description ? <><span style={{fontSize: 18, letterSpacing: 1.5, lineHeight: 1.9, color: theme.muted}}>{description}</span><br/></> : null}
        {keyPoints.map(point => <React.Fragment key={point}><span style={{fontSize: 15, letterSpacing: 1, color: alpha(theme.foreground, 0.86)}}>{point}</span><br/></React.Fragment>)}
      </div>

      {/* 朱红印章：落在画面左下角的空白处，像题跋的落款，不压正文 */}
      <div style={{
        position: 'absolute', left: width * 0.13, bottom: height * 0.42,
        width: width * 0.068, height: width * 0.068,
        background: alpha(theme.accent, 0.9), color: theme.background,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: theme.fonts.heading, fontSize: Math.round(width * 0.04), fontWeight: 700,
        borderRadius: 2, opacity: 0.55 + 0.45 * Math.min(1, entrance * 1.6),
        transform: 'rotate(-2deg)',
      }}>{sealChar}</div>

      <div style={{
        position: 'absolute', left: width * area.side, right: width * area.side, bottom: height * (area.captionBand + 0.075),
        fontFamily: theme.fonts.caption, fontSize: 11, lineHeight: 1.6, color: alpha(theme.muted, 0.85),
      }}>
        <div>{caveat}</div>
        {sources ? <div style={{marginTop: 2, opacity: 0.85}}>{sources}</div> : null}
      </div>

      {caption}
    </div>
  );
};
