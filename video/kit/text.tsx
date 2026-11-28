import React from 'react';
import type {CSSProperties} from 'react';
import {alpha, densityGap, type ThemeTokens} from './theme';

export const Highlight: React.FC<{text: string; word?: string; color: string}> = ({text, word, color}) => {
  if (!word || !text.includes(word)) return <>{text}</>;
  return <>{text.split(word).map((part, i) => <React.Fragment key={i}>{i > 0 && <span style={{color}}>{word}</span>}{part}</React.Fragment>)}</>;
};

export const Eyebrow: React.FC<{theme: ThemeTokens; text: string; portrait: boolean; style?: CSSProperties}> = ({theme, text, portrait, style}) => (
  <div style={{
    fontFamily: theme.fonts.heading,
    fontSize: portrait ? 16 : 14,
    letterSpacing: theme.type.uppercaseEyebrow ? 3 : 2,
    textTransform: theme.type.uppercaseEyebrow ? 'uppercase' : 'none',
    color: theme.accent,
    marginBottom: portrait ? 22 : 26,
    ...style,
  }}>{text}</div>
);

export const Headline: React.FC<{theme: ThemeTokens; text: string; emphasis?: string; portrait: boolean; style?: CSSProperties}> = ({theme, text, emphasis, portrait, style}) => {
  const scale = theme.type.headingScale * theme.composition.titleScale * (theme.composition.posterTitle ? 1.28 : 1);
  const size = Math.round((portrait ? 52 : 59) * scale);
  return (
    <h1 style={{
      fontFamily: theme.fonts.heading,
      fontSize: size,
      fontWeight: theme.type.headingWeight,
      lineHeight: theme.type.lineHeight,
      letterSpacing: theme.type.tracking,
      whiteSpace: 'pre-line',
      textWrap: 'balance',
      margin: 0,
      ...style,
    }}><Highlight text={text} word={emphasis} color={theme.accent}/></h1>
  );
};

export const Body: React.FC<{theme: ThemeTokens; text: string; portrait: boolean; style?: CSSProperties}> = ({theme, text, portrait, style}) => (
  <p style={{
    fontFamily: theme.fonts.body,
    fontSize: 20,
    fontWeight: theme.type.bodyWeight,
    lineHeight: 1.75,
    color: theme.muted,
    margin: portrait ? '18px 0 16px' : '25px 0 23px',
    ...style,
  }}>{text}</p>
);

export const KeyPoints: React.FC<{
  theme: ThemeTokens;
  points: string[];
  styles: CSSProperties[];
  portrait: boolean;
}> = ({theme, points, styles, portrait}) => (
  <div style={{display: 'flex', flexDirection: 'column', gap: densityGap(theme.composition.density), fontFamily: theme.fonts.body}}>
    {points.map((point, i) => (
      <div key={point} style={{fontSize: portrait ? 17 : 16, color: theme.foreground, display: 'flex', alignItems: 'center', gap: 12, ...styles[i]}}>
        <span style={{display: 'inline-block', flex: '0 0 auto', width: theme.composition.ruleWeight > 2 ? 18 : 16, height: Math.max(2, theme.composition.ruleWeight), background: i % 2 ? theme.secondary : theme.accent}}/>
        {point}
      </div>
    ))}
  </div>
);

/** 视觉区容器：统一圆角、描边、投影与磨砂，让不同材质风格有可预测的边界。 */
export const VisualFrame: React.FC<{theme: ThemeTokens; children: React.ReactNode; style?: CSSProperties}> = ({theme, children, style}) => (
  <div style={{
    width: '100%',
    height: '100%',
    borderRadius: theme.surface.corners,
    overflow: 'hidden',
    border: theme.surface.border === 'none' ? undefined : `${theme.surface.border === 'thick' ? 3 : 1}px solid ${alpha(theme.muted, 0.4)}`,
    boxShadow: theme.surface.shadow ? `0 ${theme.surface.shadow / 3}px ${theme.surface.shadow}px ${alpha(theme.background, 0.55)}` : undefined,
    backdropFilter: theme.surface.blur ? `blur(${theme.surface.blur}px)` : undefined,
    ...style,
  }}>{children}</div>
);
