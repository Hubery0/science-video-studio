/**
 * 参考样片分析（半自动）。
 *
 * 明确的能力边界：没有 ffmpeg / 解码器时，本模块只读容器元数据（时长、分辨率），
 * 不做抽帧、OCR、镜头切分或节奏检测。抽帧与听感分析必须由能解码的执行器完成，
 * 其结果再写进 fingerprint 交回这里。
 *
 * 这样做是为了不假装"上传样片就全自动复刻"——三家参考项目也都没做到端到端。
 */
import {z} from 'zod';
import {mp4Info} from './io.mjs';
import {STYLE_PACKS, STYLE_IDS, getStylePack} from '../styles/packs.mjs';

export const fingerprintSchema = z.object({
  version: z.literal(1),
  source: z.object({
    file: z.string().min(1),
    title: z.string().max(120).default(''),
    measured: z.object({
      durationSeconds: z.number().positive().nullable().default(null),
      width: z.number().int().positive().nullable().default(null),
      height: z.number().int().positive().nullable().default(null),
    }).strict().default({durationSeconds: null, width: null, height: null}),
  }).strict(),
  /** 以下由能看片/听片的一方填写，不填就保持 null，不要编。 */
  observed: z.object({
    cutsPerMinute: z.number().min(0).max(120).nullable().default(null),
    averageShotSeconds: z.number().positive().nullable().default(null),
    captionStyle: z.enum(['boxed', 'bare', 'karaoke', 'none', 'unknown']).default('unknown'),
    captionPosition: z.enum(['bottom', 'center', 'lower-third', 'unknown']).default('unknown'),
    motionVerbs: z.array(z.string().max(24)).max(12).default([]),
    dominantColors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(6).default([]),
    textureGuess: z.string().max(24).default('unknown'),
    audioDensity: z.enum(['sparse', 'medium', 'high', 'unknown']).default('unknown'),
    notes: z.string().max(600).default(''),
  }).strict().default({}),
  /** 观测不到的字段留空即可；deriveStyle 只在有值时覆盖。 */
  derivedFrom: z.enum(['metadata-only', 'full-observation']).default('metadata-only'),
}).strict();

/** 读容器信息，产出一份待补全的指纹骨架。 */
export async function analyzeReference(file, {title = ''} = {}) {
  const info = await mp4Info(file);
  const fingerprint = fingerprintSchema.parse({
    version: 1,
    source: {
      file,
      title,
      measured: {
        durationSeconds: info?.durationSeconds ?? null,
        width: info?.width ?? null,
        height: info?.height ?? null,
      },
    },
    observed: {},
    derivedFrom: 'metadata-only',
  });
  const aspect = info?.width && info?.height ? (info.height > info.width ? '9:16' : info.width > info.height ? '16:9' : '1:1') : null;
  return {
    ok: true,
    fingerprint,
    aspect,
    capabilities: {
      containerMetadata: info !== null,
      frameSampling: false,
      cutDetection: false,
      ocr: false,
      audioAnalysis: false,
    },
    nextSteps: [
      '用能解码的执行器抽帧（1fps 缩略图 + 切点前后各 3 帧），把观察结果填进 fingerprint.observed。',
      '切点、字幕形态、主色、质感、音频密度都必须来自实际观看与试听，不能凭标题推测。',
      '填好后运行 reference derive 生成可直接用于项目的 style 覆盖。',
      '提取通用设计规律，不复制原片脚本、配音、音乐或独特素材。',
    ],
    limitations: [
      ...(info ? [] : ['未能读取容器元数据（文件可能不是 MP4 或已损坏）。']),
      '本工具不下载或解码视频，因此不能自动识别镜头节奏与配色。',
    ],
  };
}

/**
 * 指纹 → 项目 style 覆盖。
 *
 * 只做三件事：选最接近的内置风格包、用观测到的主色覆盖、按观测到的节奏改 motion。
 * 不生成新的视觉组件，也不复制原片素材。
 */
export function deriveStyle(fingerprint) {
  const parsed = fingerprintSchema.parse(fingerprint);
  const observed = parsed.observed;
  const duration = parsed.source.measured.durationSeconds;
  const cuts = observed.cutsPerMinute;
  const density = observed.audioDensity;

  // 节奏优先按观测到的切点密度判断，没有观测就退回中等。
  const tempo = cuts === null ? 'balanced' : cuts >= 18 ? 'energetic' : cuts <= 8 ? 'calm' : 'balanced';

  const scored = STYLE_IDS.map(id => {
    const pack = STYLE_PACKS[id];
    let score = 0;
    if (pack.motion.tempo === tempo) score += 3;
    if (observed.textureGuess !== 'unknown' && pack.surface.texture === observed.textureGuess) score += 4;
    if (density !== 'unknown' && pack.sound.density === density) score += 2;
    if (observed.captionStyle === 'boxed' && pack.caption.boxed) score += 1;
    if (observed.captionStyle === 'bare' && !pack.caption.boxed) score += 1;
    if (observed.captionPosition !== 'unknown' && pack.caption.position === observed.captionPosition) score += 2;
    return {id, pack, score};
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const best = scored[0];
  const style = {
    pack: best.id,
    motion: tempo,
  };
  if (observed.dominantColors.length) {
    style.colors = {
      background: observed.dominantColors[0],
      ...(observed.dominantColors[1] ? {foreground: observed.dominantColors[1]} : {}),
      ...(observed.dominantColors[2] ? {accent: observed.dominantColors[2]} : {}),
      ...(observed.dominantColors[3] ? {secondary: observed.dominantColors[3]} : {}),
    };
  }
  if (observed.textureGuess !== 'unknown' && best.pack.surface.texture !== observed.textureGuess) style.texture = observed.textureGuess;
  if (observed.captionStyle === 'boxed' || observed.captionStyle === 'bare') style.caption = {boxed: observed.captionStyle === 'boxed'};

  return {
    ok: true,
    style,
    matchedPack: {id: best.pack.id, label: best.pack.label, score: best.score},
    alternatives: scored.slice(1, 4).map(({id, pack, score}) => ({id, label: pack.label, score})),
    reasoning: [
      `节奏判定：${cuts === null ? '未观测到切点密度，取中等' : `每分钟 ${cuts} 个切点 → ${tempo}`}`,
      `风格包匹配：${best.pack.label}（得分 ${best.score}）`,
      observed.dominantColors.length ? `主色取自样片观测值，共 ${observed.dominantColors.length} 个` : '未提供主色，沿用风格包配色',
    ],
    guardrails: [
      '风格可以学，内容不能抄：脚本、配音、音乐、标识与独特素材一律重新创作。',
      '样本量小，结论只作起点；上线前仍需人工看片确认。',
    ],
  };
}

/** 让 Agent 知道有哪些风格可选，便于人工改判。 */
export function fingerprintOptions() {
  return {
    ok: true,
    textureCandidates: [...new Set(STYLE_IDS.map(id => STYLE_PACKS[id].surface.texture))],
    tempoCandidates: ['calm', 'balanced', 'energetic'],
    audioDensityCandidates: ['sparse', 'medium', 'high'],
    packs: STYLE_IDS.map(id => ({id, label: getStylePack(id).label, tempo: STYLE_PACKS[id].motion.tempo})),
  };
}
