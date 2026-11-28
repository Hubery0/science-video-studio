/**
 * 竖屏 / 横屏安全区。
 *
 * 放在 engine 侧是为了让交付体检（deliver）与渲染层（video/kit）读同一份数值；
 * 两边各写一套常量，迟早会出现"检查通过但画面被遮挡"的情况。
 *
 * captionBand：字幕底边距画面底部的比例。抖音底部有文案与操作按钮，
 * 0.26 表示字幕底边停在距底部 26% 的位置，字幕上方仍留给画面。
 */
export const SAFE_AREA = Object.freeze({
  portrait: Object.freeze({top: 0.13, bottom: 0.22, side: 0.07, captionBand: 0.26}),
  landscape: Object.freeze({top: 0.06, bottom: 0.06, side: 0.04, captionBand: 0.06}),
});

export function safeArea(portrait) {
  return portrait ? SAFE_AREA.portrait : SAFE_AREA.landscape;
}
