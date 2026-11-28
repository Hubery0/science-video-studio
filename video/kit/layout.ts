import {safeArea, type ThemeTokens} from './theme';

export type Region = {x: number; y: number; width: number; height: number};

export type SceneLayout = {
  text: Region;
  visual: Region;
  captionBottom: number;
  /** 竖屏把出处/合规说明放到页眉下方，横屏放到字幕上方。 */
  footnote: {placement: 'top' | 'bottom'; offset: number};
  headerTop: number;
  textHeight: number;
};

/**
 * 四种构图锚点。竖屏与横屏的数值分开给：
 * 竖屏的可用高度被页眉、字幕安全带切成三段，图形必须停在字幕带之上；
 * 横屏则是标准的左文右图。
 */
export function sceneLayout(theme: ThemeTokens, portrait: boolean, width: number, height: number, captionFontSize: number, anchorOverride?: 'split' | 'stack' | 'overlay' | 'full'): SceneLayout {
  const area = safeArea(portrait);
  const side = width * area.side;
  const captionBottom = height * (portrait ? area.captionBand : 0.05);
  const captionHeight = captionFontSize * 1.5 * 2 + (theme.caption.boxed ? captionFontSize * 0.5 : 0);
  const headerTop = height * (portrait ? area.top * 0.58 : 0.055);
  const textTop = height * (portrait ? 0.135 : 0.125);
  const anchor = anchorOverride ?? theme.composition.anchor;

  if (portrait) {
    // 图形底边必须停在字幕"顶边"之上：字幕带 + 两行字幕高度 + 一个小间隙。
    const contentBottom = height * (1 - area.captionBand) - captionHeight - height * 0.01;
    if (anchor === 'overlay' || anchor === 'full') {
      return {
        text: {x: side, y: textTop, width: width - side * 2, height: height * 0.28},
        visual: {x: 0, y: 0, width, height},
        captionBottom,
        footnote: {placement: 'top', offset: headerTop + height * 0.028},
        headerTop,
        textHeight: height * 0.28,
      };
    }
    const textHeight = anchor === 'stack' ? height * 0.2 : height * 0.26;
    const visualTop = textTop + textHeight + height * 0.025;
    return {
      text: {x: side, y: textTop, width: width - side * 2, height: textHeight},
      visual: {x: side, y: visualTop, width: width - side * 2, height: Math.max(140, contentBottom - visualTop)},
      captionBottom,
      footnote: {placement: 'top', offset: headerTop + height * 0.028},
      headerTop,
      textHeight,
    };
  }

  const footnoteBottom = captionBottom + captionHeight + height * 0.012;
  if (anchor === 'overlay' || anchor === 'full') {
    return {
      text: {x: side, y: height * 0.24, width: width * 0.46, height: height * 0.56},
      visual: {x: 0, y: 0, width, height},
      captionBottom,
      footnote: {placement: 'bottom', offset: footnoteBottom},
      headerTop,
      textHeight: height * 0.56,
    };
  }
  if (anchor === 'stack') {
    return {
      text: {x: side, y: height * 0.16, width: width - side * 2, height: height * 0.32},
      visual: {x: side, y: height * 0.5, width: width - side * 2, height: height * 0.3},
      captionBottom,
      footnote: {placement: 'bottom', offset: footnoteBottom},
      headerTop,
      textHeight: height * 0.32,
    };
  }
  return {
    text: {x: side, y: height * 0.13, width: width * 0.4, height: height * 0.76},
    visual: {x: width * 0.485, y: height * 0.105, width: width * 0.465, height: height * 0.76},
    captionBottom,
    footnote: {placement: 'bottom', offset: footnoteBottom},
    headerTop,
    textHeight: height * 0.76,
  };
}
