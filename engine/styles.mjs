/**
 * 风格包的校验、解析与导出。
 *
 * 约定：渲染层只消费 `resolveTheme()` 返回的 token，不判断"是哪个风格"。
 * 因此新增风格不需要改动任何 React 组件，也不需要新增 if 分支。
 */
import {z} from 'zod';
import {
  STYLE_PACKS, STYLE_IDS, DEFAULT_STYLE_ID, PRESET_ALIASES, TEXTURES, ENTRANCES, TRANSITIONS,
  getStylePack, findStyles,
} from '../styles/packs.mjs';

export {STYLE_PACKS, STYLE_IDS, DEFAULT_STYLE_ID, TEXTURES, ENTRANCES, TRANSITIONS, getStylePack, findStyles};

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const stylePackSchema = z.object({
  version: z.literal(1),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  label: z.string().min(1).max(40),
  tags: z.array(z.string().min(1).max(24)).min(1).max(8),
  description: z.string().min(1).max(200),
  useWhen: z.string().min(1).max(200),
  palette: z.object({background: hex, foreground: hex, muted: hex, accent: hex, secondary: hex}).strict(),
  fonts: z.object({heading: z.string().min(1), body: z.string().min(1), caption: z.string().min(1)}).strict(),
  type: z.object({
    headingWeight: z.number().int().min(100).max(900),
    bodyWeight: z.number().int().min(100).max(900),
    tracking: z.number().min(-8).max(12),
    headingScale: z.number().min(0.6).max(1.8),
    lineHeight: z.number().min(1).max(2.2),
    uppercaseEyebrow: z.boolean(),
  }).strict(),
  surface: z.object({
    texture: z.enum(TEXTURES), textureOpacity: z.number().min(0).max(0.6),
    corners: z.number().min(0).max(40), border: z.enum(['none', 'hairline', 'thick']),
    shadow: z.number().min(0).max(60), vignette: z.number().min(0).max(0.8), blur: z.number().min(0).max(40),
    /** 发光强度 0–1：给光源、金币、光束叠辉光，是"华丽感"的主要来源。 */
    glow: z.number().min(0).max(1),
    /** 调色：cinematic 会加青橙分离调色、halation 与强暗角，是"电影感"的总开关。 */
    grade: z.enum(['none', 'cinematic']),
  }).strict(),
  composition: z.object({
    /** 版式原型：决定整条片是"杂志分栏"、"竖排古文"、"海报压字"还是"电影下三分之一"。改它才叫换风格，只改颜色只是换皮肤。 */
    archetype: z.enum(['editorial', 'vertical', 'poster', 'cinematic']),
    anchor: z.enum(['split', 'stack', 'overlay', 'full']),
    margin: z.number().min(24).max(120), density: z.enum(['sparse', 'balanced', 'dense']),
    titleScale: z.number().min(0.6).max(1.6), ruleWeight: z.number().min(0).max(8), posterTitle: z.boolean(),
  }).strict(),
  motion: z.object({
    tempo: z.enum(['calm', 'balanced', 'energetic']),
    entrance: z.enum(ENTRANCES), exit: z.enum(ENTRANCES),
    ease: z.string().min(1).max(60), staggerFrames: z.number().int().min(0).max(24),
    drift: z.number().min(0).max(1), beatFrames: z.number().int().min(6).max(72),
  }).strict(),
  transition: z.object({type: z.enum(TRANSITIONS), frames: z.number().int().min(0).max(48)}).strict(),
  sound: z.object({
    density: z.enum(['sparse', 'medium', 'high']),
    bgmLevelDb: z.number().min(-40).max(-6), duckDb: z.number().min(-24).max(0),
  }).strict(),
  caption: z.object({
    position: z.enum(['bottom', 'center', 'lower-third']),
    boxed: z.boolean(), maxCharsPerLine: z.number().int().min(8).max(60),
    uppercase: z.boolean(), radius: z.number().min(0).max(24),
    weight: z.number().int().min(300).max(900), tracking: z.number().min(-4).max(8),
    karaoke: z.boolean(),
  }).strict(),
  preferredVisuals: z.array(z.enum(['orbit', 'cannon', 'diagram', 'measurement', 'steps', 'chart', 'media', 'blender', 'aivideo', 'kinetic', 'illustration', 'allocation'])).max(8),
}).strict();

/** 启动时自检：注册表里任何包不合规都直接失败，避免坏 token 流到渲染层。 */
export function validateRegistry() {
  const errors = [];
  for (const id of STYLE_IDS) {
    const result = stylePackSchema.safeParse(STYLE_PACKS[id]);
    if (!result.success) errors.push(`${id}: ${result.error.issues.map(i => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    else if (result.data.id !== id) errors.push(`${id}: 包 id 与注册键不一致`);
  }
  if (!STYLE_PACKS[DEFAULT_STYLE_ID]) errors.push(`默认风格 ${DEFAULT_STYLE_ID} 不存在`);
  for (const [preset, id] of Object.entries(PRESET_ALIASES)) if (!STYLE_PACKS[id]) errors.push(`预设别名 ${preset} 指向不存在的风格 ${id}`);
  if (errors.length) throw new Error(`风格包注册表无效:\n${errors.join('\n')}`);
  return {count: STYLE_IDS.length};
}

/** 风格覆盖项：项目级最小可控面，不暴露任意 token。 */
export const styleOverrideSchema = z.object({
  pack: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
  preset: z.enum(['midnight', 'editorial', 'paper']).default('midnight'),
  colors: z.object({background: hex.optional(), foreground: hex.optional(), muted: hex.optional(), accent: hex.optional(), secondary: hex.optional()}).strict().default({}),
  fontFamily: z.string().max(200).optional(),
  motion: z.enum(['calm', 'balanced', 'energetic']).default('balanced'),
  texture: z.enum(TEXTURES).optional(),
  transition: z.enum(TRANSITIONS).optional(),
  caption: z.object({
    position: z.enum(['bottom', 'center', 'lower-third']).optional(),
    boxed: z.boolean().optional(),
    uppercase: z.boolean().optional(),
    karaoke: z.boolean().optional(),
  }).strict().optional(),
}).strict();

export const TEMPO = Object.freeze({
  calm: Object.freeze({entranceFrames: 20, stagger: 8, beat: 40}),
  balanced: Object.freeze({entranceFrames: 12, stagger: 6, beat: 24}),
  energetic: Object.freeze({entranceFrames: 7, stagger: 3, beat: 14}),
});

export function resolveStyleId(style) {
  if (style?.pack) return style.pack;
  if (style?.preset && PRESET_ALIASES[style.preset]) return PRESET_ALIASES[style.preset];
  return DEFAULT_STYLE_ID;
}

/**
 * 把项目 style 覆盖项合并到风格包，得到渲染层唯一需要的主题对象。
 * 顶层颜色键保持 1.x 兼容；新增 token 都在嵌套字段里。
 */
export function resolveTheme(style = {}) {
  const packId = resolveStyleId(style);
  const pack = getStylePack(packId);
  const tempo = style.motion ?? pack.motion.tempo;
  const fontFamily = style.fontFamily;
  // 只有项目显式指定字体栈时才覆盖风格包；否则尊重风格包的三级字体层级。
  const fonts = fontFamily
    ? {heading: fontFamily, body: fontFamily, caption: fontFamily}
    : {...pack.fonts};
  const colors = {...pack.palette, ...(style.colors ?? {})};
  const caption = {...pack.caption, ...(style.caption ?? {})};
  return {
    packId,
    packLabel: pack.label,
    packTags: pack.tags,
    ...colors,
    colors,
    palette: colors,
    fonts,
    packFonts: pack.fonts,
    type: pack.type,
    surface: {...pack.surface, ...(style.texture ? {texture: style.texture} : {})},
    composition: pack.composition,
    motion: {...pack.motion, tempo},
    tempo: TEMPO[tempo],
    transition: {...pack.transition, ...(style.transition ? {type: style.transition} : {})},
    sound: pack.sound,
    caption,
    preferredVisuals: pack.preferredVisuals,
  };
}

/** 早期版本只有三个配色预设；保留导出以免外部脚本失效。 */
export const palettes = Object.freeze({
  midnight: STYLE_PACKS.midnight.palette,
  editorial: STYLE_PACKS.editorial.palette,
  paper: STYLE_PACKS.paper.palette,
});

export function styleCatalog({tag, search} = {}) {
  const packs = findStyles({tag, search});
  return {
    ok: true,
    count: packs.length,
    total: STYLE_IDS.length,
    styles: packs.map(p => ({
      id: p.id, label: p.label, tags: p.tags, useWhen: p.useWhen,
      palette: p.palette, tempo: p.motion.tempo, texture: p.surface.texture,
      density: p.composition.density, preferredVisuals: p.preferredVisuals,
    })),
  };
}

export function showStyle(id) {
  const pack = getStylePack(id);
  return {ok: true, style: pack};
}
