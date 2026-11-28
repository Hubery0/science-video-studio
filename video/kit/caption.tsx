import React from 'react';
import {alpha, safeArea, type ThemeTokens} from './theme';

export type CaptionProps = {
  theme: ThemeTokens;
  text: string;
  emphasis?: string;
  frame: number;
  startFrame: number;
  durationInFrames: number;
  /** 项目级字号，风格包的字宽上限会再收一次。 */
  fontSize: number;
  portrait: boolean;
  canvasWidth: number;
  canvasHeight: number;
};

/**
 * 字幕排版。
 *
 * 两个真实约束：
 *  1. 竖屏必须避开底部 22% 的评论区与右侧按钮，所以字幕不贴底，而是落在安全带。
 *  2. 卡拉 OK 高亮是"按句内时间线性分配"，不是词级强制对齐——换 TTS 或改稿时不会假装精准。
 */
export const Caption: React.FC<CaptionProps> = ({theme, text, emphasis, frame, startFrame, durationInFrames, fontSize, portrait, canvasWidth, canvasHeight}) => {
  const area = safeArea(portrait);
  const progress = durationInFrames <= 0 ? 1 : Math.max(0, Math.min(1, (frame - startFrame) / durationInFrames));
  const chars = [...text];
  const revealed = Math.round(chars.length * progress);
  const available = canvasWidth * (1 - area.side * 2);
  const widthFromChars = theme.caption.maxCharsPerLine * fontSize * 1.02;
  const width = Math.min(available, widthFromChars);
  // 位置 token 必须在渲染层真正生效，否则风格包里写了也等于没写。
  const defaultBottom = portrait ? canvasHeight * area.captionBand : canvasHeight * (area.bottom + 0.02);
  const bottom = theme.caption.position === 'center'
    ? canvasHeight * 0.5 - fontSize
    : theme.caption.position === 'lower-third'
      ? canvasHeight * (portrait ? 0.34 : 0.2)
      : defaultBottom;
  // 只有声明了 karaoke 的风格才逐字点亮；否则整句统一色，避免出现"半句变色"的怪异感。
  const karaoke = theme.caption.karaoke === true && progress > 0 && progress < 1;

  return (
    <div style={{position: 'absolute', left: 0, right: 0, bottom, display: 'flex', justifyContent: 'center', pointerEvents: 'none'}}>
      <div style={{
        maxWidth: width,
        fontFamily: theme.fonts.caption,
        fontSize,
        fontWeight: theme.caption.weight,
        letterSpacing: theme.caption.tracking,
        textTransform: theme.caption.uppercase ? 'uppercase' : 'none',
        lineHeight: 1.5,
        textAlign: 'center',
        color: theme.foreground,
        padding: theme.caption.boxed ? `${Math.round(fontSize * 0.24)}px ${Math.round(fontSize * 0.7)}px` : '2px 6px',
        background: theme.caption.boxed ? alpha(theme.background, 0.86) : undefined,
        borderRadius: theme.caption.radius,
        textShadow: theme.caption.boxed ? undefined : `0 2px 12px ${alpha(theme.background, 0.9)}`,
        overflowWrap: 'anywhere',
      }}>
        {karaoke
          ? chars.map((char, i) => (
            <span key={i} style={{color: i < revealed ? theme.accent : theme.foreground, transition: 'none'}}>{char}</span>
          ))
          : <Highlighted text={text} emphasis={emphasis} theme={theme}/>}
      </div>
    </div>
  );
};

const Highlighted: React.FC<{text: string; emphasis?: string; theme: ThemeTokens}> = ({text, emphasis, theme}) => {
  if (!emphasis || !text.includes(emphasis)) return <>{text}</>;
  return <>{text.split(emphasis).map((part, i) => <React.Fragment key={i}>{i > 0 && <span style={{color: theme.accent}}>{emphasis}</span>}{part}</React.Fragment>)}</>;
};
