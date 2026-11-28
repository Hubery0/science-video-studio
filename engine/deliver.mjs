/**
 * 竖屏交付层。
 *
 * 输出的是"发布前需要人工确认的那张单子"：标题候选、话题、封面选帧、竖屏安全区体检。
 * 它不预测播放量，也不生成点击诱饵——只把可以做对的部分做对，把需要人决定的标出来。
 */
import path from 'node:path';
import {writeFile, mkdir} from 'node:fs/promises';
import {z} from 'zod';
import {MODES} from './modes.mjs';
import {getStylePack, resolveStyleId} from './styles.mjs';
import {SAFE_AREA} from './safe_area.mjs';

const MAX_TITLE = 30;

const fillPattern = (pattern, {subject, n}) => pattern
  .replaceAll('{subject}', subject)
  .replaceAll('{n}', String(n));

/** 标题候选：来自叙事模式的钩子句式，只做主语替换，不堆感叹号。 */
export function titleCandidates(project, {limit = 5, n = 3} = {}) {
  // 优先用短名词短语；退而用标题本身。用整句标题去套句式会造出病句。
  const subject = project.creative?.subject ?? project.title;
  const mode = project.mode ? MODES[project.mode] : null;
  const patterns = mode?.hookPatterns ?? [];
  const candidates = patterns.map(pattern => fillPattern(pattern, {subject, n}));
  candidates.push(project.title);
  if (project.creative?.question) candidates.push(project.creative.question);
  const seen = new Set();
  return candidates
    .map(text => text.trim())
    .filter(text => text.length > 0 && text.length <= MAX_TITLE)
    .filter(text => {if (seen.has(text)) return false; seen.add(text); return true;})
    .slice(0, limit);
}

/** 话题：优先中文标签（抖音话题基本是中文），风格/模式的英文元数据只在不足时兜底。 */
export function hashtags(project, pack, mode) {
  const raw = [project.domain, ...(mode?.tags ?? []), ...(pack?.tags ?? [])]
    .map(tag => String(tag).trim().replace(/^#/, ''))
    .filter(Boolean)
    .filter(tag => /^[\u4e00-\u9fa5a-zA-Z0-9-]{1,12}$/.test(tag));
  const unique = [...new Set(raw)];
  const cjk = unique.filter(tag => /[\u4e00-\u9fa5]/.test(tag));
  const ascii = unique.filter(tag => !/[\u4e00-\u9fa5]/.test(tag));
  const chosen = [...cjk, ...ascii].slice(0, 6);
  return chosen.map(tag => `#${tag}`);
}

/** 封面：优先用 hook 段，其次用最长的标题镜头；取该镜头 30% 处作为静帧。 */
export function coverSpec(project) {
  const scenes = project.scenes;
  const hook = scenes.find(scene => scene.direction?.role === 'hook');
  const chosen = hook ?? scenes.reduce((best, scene) => (scene.heading.length > best.heading.length ? scene : best), scenes[0]);
  const approximate = scenes.slice(0, scenes.indexOf(chosen)).reduce((n, scene) => n + scene.durationSeconds, 0);
  return {
    sceneId: chosen.id,
    frameSeconds: Math.round((approximate + chosen.durationSeconds * 0.3) * 100) / 100,
    headline: chosen.heading,
    emphasis: chosen.emphasis ?? null,
    note: '封面文字建议不超过 12 个汉字；不要与视频内标题完全重复，留一点信息缺口。',
  };
}

/**
 * 竖屏体检。只报确定的事实与其后果，不给审美分数。
 */
export function auditDelivery(project, pack, layoutMetrics) {
  const findings = [];
  const portrait = project.height > project.width;
  const ratio = project.width / project.height;
  const mode = project.mode ? MODES[project.mode] : null;

  if (!portrait) {
    findings.push({code: 'NOT_PORTRAIT', severity: 'blocker', message: '当前不是 9:16 竖屏；抖音主feed 需要 1080×1920 或等效比例。'});
  } else if (Math.abs(ratio - 9 / 16) > 0.001) {
    findings.push({code: 'RATIO_OFF', severity: 'warning', message: `当前比例为 ${project.width}:${project.height}，不是精确 9:16；上传后可能被加边或裁切。`});
  }
  if (portrait && project.subtitles.enabled && project.subtitles.fontSize < 30) {
    findings.push({code: 'CAPTION_TOO_SMALL', severity: 'warning', message: '竖屏字幕小于 30px 时，在手机上的可读性会明显下降。'});
  }
  if (portrait && project.subtitles.enabled && layoutMetrics && layoutMetrics.captionBottomRatio < SAFE_AREA.portrait.bottom) {
    findings.push({code: 'CAPTION_IN_UI_ZONE', severity: 'blocker', message: '字幕落进底部交互区，会被评论区与按钮遮挡。'});
  }
  if (project.targetDurationSeconds > 180) {
    findings.push({code: 'TOO_LONG', severity: 'warning', message: '超过 180 秒的竖屏内容完播压力很大；考虑拆成系列。'});
  }
  if (mode) {
    if (project.targetDurationSeconds > mode.duration.maxSeconds) {
      findings.push({code: 'MODE_OVERLONG', severity: 'warning', message: `${mode.label}模式建议不超过 ${mode.duration.maxSeconds} 秒。`});
    }
    const hook = project.scenes[0];
    if (hook && [...hook.heading].length > 12) {
      findings.push({code: 'HOOK_TOO_LONG', severity: 'info', sceneId: hook.id, message: '首镜标题超过 12 个汉字，3 秒内可能读不完。'});
    }
  }
  const first = project.scenes[0];
  if (first && first.durationSeconds > 5) {
    findings.push({code: 'SLOW_HOOK', severity: 'warning', sceneId: first.id, message: '首镜超过 5 秒，开头信息密度偏低。'});
  }
  if (pack && portrait && pack.caption.position !== 'bottom') {
    findings.push({
      code: 'CAPTION_OFF_SAFE_BAND', severity: 'info',
      message: `风格 ${pack.label} 把字幕放在 ${pack.caption.position}；竖屏的默认安全带是按底部字幕调的，居中或下三分之一会压到主要画面，需人工看帧确认。`,
    });
  }
  if (pack && pack.caption.boxed === false && portrait) {
    findings.push({code: 'CAPTION_UNBOXED', severity: 'info', message: `风格 ${pack.label} 的字幕没有底色，叠在复杂画面上可读性会下降。`});
  }
  return {
    ok: !findings.some(f => f.severity === 'blocker'),
    findings,
    checks: ['aspect-ratio', 'caption-safe-area', 'caption-legibility', 'hook-length', 'duration-vs-mode'],
  };
}

/** 交付清单：标题、话题、封面、体检结果、仍需人工决定的事项。 */
export async function buildDelivery(project, {outputDirectory, layoutMetrics} = {}) {
  const packId = resolveStyleId(project.style ?? {});
  const pack = getStylePack(packId);
  const mode = project.mode ? MODES[project.mode] : null;
  const delivery = {
    ok: true,
    id: project.id,
    platform: 'douyin',
    format: {width: project.width, height: project.height, fps: project.fps, portrait: project.height > project.width},
    stylePack: {id: pack.id, label: pack.label},
    mode: mode ? {id: mode.id, label: mode.label, ending: mode.ending} : null,
    titles: titleCandidates(project),
    hashtags: hashtags(project, pack, mode),
    cover: coverSpec(project),
    audit: auditDelivery(project, pack, layoutMetrics),
    manualReview: [
      '标题与封面是否与内容一致；不得承诺视频里没有给到的东西。',
      '来源与数据是否仍支持片中断言（本工具不联网核验）。',
      '整片听觉验收：发音、衔接、音量。',
      '素材版权与肖像权；AI 生成镜头是否需要标注。',
      '平台规则：医疗、金融、未成年人等题材有额外限制。',
    ],
    notProvided: ['完播率预测', '爆款概率', '自动发布', '自动转载他人素材'],
  };
  if (outputDirectory) {
    await mkdir(outputDirectory, {recursive: true});
    const file = path.join(outputDirectory, 'delivery.json');
    await writeFile(file, JSON.stringify(delivery, null, 2));
    return {...delivery, file};
  }
  return delivery;
}

export const deliverySchema = z.object({
  ok: z.literal(true),
  id: z.string(),
  platform: z.literal('douyin'),
  format: z.object({width: z.number(), height: z.number(), fps: z.number(), portrait: z.boolean()}).strict(),
  stylePack: z.object({id: z.string(), label: z.string()}).strict(),
  mode: z.object({id: z.string(), label: z.string(), ending: z.object({type: z.string(), hint: z.string()}).strict()}).nullable(),
  titles: z.array(z.string().min(1).max(MAX_TITLE)).min(1),
  hashtags: z.array(z.string()),
  cover: z.object({sceneId: z.string(), frameSeconds: z.number(), headline: z.string(), emphasis: z.string().nullable(), note: z.string()}).strict(),
  audit: z.object({ok: z.boolean(), findings: z.array(z.object({code: z.string(), severity: z.string(), message: z.string()}).loose()), checks: z.array(z.string())}).loose(),
  manualReview: z.array(z.string()),
  notProvided: z.array(z.string()),
}).loose();
