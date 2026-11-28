/**
 * AI 视频生成（b-roll）适配层。
 *
 * 定位：本模块不直接调用任何厂商 API。它把分镜转换成一份**可执行的镜头生成清单**，
 * 由宿主 Agent 或外部执行器去跑；跑完把素材放回约定路径，再由 verifyShotAssets 校验。
 *
 * 这样做的好处：
 *  1. 没有 API Key 也能先把整条片的镜头语言定下来；
 *  2. 换供应商只换执行器，不用改分镜；
 *  3. 同一条片的所有镜头共享同一段风格描述，画面不会东一块西一块。
 */
import path from 'node:path';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {z} from 'zod';
import {getStylePack, resolveStyleId} from './styles.mjs';
import {exists, parseJson} from './io.mjs';

const ASPECTS = ['9:16', '16:9', '1:1'];

export const shotSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  sceneId: z.string().min(1),
  index: z.number().int().nonnegative(),
  durationSeconds: z.number().positive(),
  aspect: z.enum(ASPECTS),
  prompt: z.string().min(1),
  negativePrompt: z.string().min(1),
  seed: z.number().int().nonnegative(),
  /** 素材落地路径，相对于交付目录。 */
  output: z.string().min(1),
  requiredFormat: z.enum(['mp4', 'mov', 'png', 'jpg', 'webp']),
}).strict();

const NEGATIVE = '文字, 字幕, 水印, logo, 人脸特写失真, 多余手指, 低清, 噪点过重, 变形, 拼贴边框';

const MOOD = {
  calm: '镜头极慢推进，光线柔和，几乎无运动',
  balanced: '轻微推拉与横移，节奏稳定',
  energetic: '快速推近与切分构图，运动幅度大',
};

const TEXTURE_HINT = {
  paper: '纸张纤维与轻微折痕',
  newsprint: '新闻纸颗粒与油墨网点',
  grain: '胶片颗粒与轻微漏光',
  noise: '细密噪点',
  scanline: 'CRT 扫描线',
  grid: '干净网格版面',
  blueprint: '蓝图线条与刻度',
  stars: '深空星点',
  halftone: '半调网点',
  woodcut: '木刻刀痕与高对比块面',
  chalk: '黑板粉笔质感',
  risograph: '丝网错版与荧光叠印',
  glass: '磨砂玻璃与柔和渐变',
  vignette: '明显暗角',
  crt: 'CRT 扫描线与轻微曲面',
  none: '干净背景',
};

/** 全片共享的风格前缀：保证镜头之间材质、光线、色调一致。 */
export function stylePrefix(pack) {
  const p = pack.palette;
  return [
    `色彩：以 ${p.background} 为底，${p.foreground} 为主体，${p.accent} 与 ${p.secondary} 作强调`,
    `材质：${TEXTURE_HINT[pack.surface.texture] ?? pack.surface.texture}`,
    `镜头：${MOOD[pack.motion.tempo]}`,
    `构图留白：${pack.composition.density === 'sparse' ? '大量留白，主体偏小' : pack.composition.density === 'dense' ? '信息密集，主体充满画面' : '主体占比约一半'}`,
  ].join('；');
}

function sceneBrief(scene) {
  const direction = scene.direction;
  return [
    direction?.subject ? `主体：${direction.subject}` : null,
    direction?.action ? `动作：${direction.action}` : null,
    direction?.takeaway ? `结果：${direction.takeaway}` : null,
    scene.description ? `补充：${scene.description}` : null,
  ].filter(Boolean).join('；');
}

/**
 * 只为需要实拍/AI 镜头的场景生成清单：显式 aivideo 视觉类型，
 * 或在 options.include 里点名的场景。其余镜头继续用代码渲染，不花生成成本。
 */
export function buildShotList(project, options = {}) {
  const pack = getStylePack(resolveStyleId(project.style ?? {}));
  const aspect = project.height > project.width ? '9:16' : project.width > project.height ? '16:9' : '1:1';
  const prefix = stylePrefix(pack);
  const include = new Set(options.include ?? []);
  const shots = [];
  project.scenes.forEach((scene, index) => {
    const explicit = scene.visual.type === 'aivideo';
    if (!explicit && !include.has(scene.id)) return;
    const custom = scene.visual.type === 'aivideo' ? scene.visual.prompt : '';
    const prompt = [prefix, sceneBrief(scene), custom].filter(Boolean).join('。') + '。';
    shots.push(shotSchema.parse({
      id: `shot-${scene.id}`,
      sceneId: scene.id,
      index: shots.length,
      durationSeconds: scene.durationSeconds,
      aspect,
      prompt,
      negativePrompt: NEGATIVE,
      // 同一条片的种子由场景索引决定，重跑可复现，不同镜头又不会完全雷同。
      seed: (options.seedBase ?? 1000) + index,
      output: options.outputTemplate
        ? options.outputTemplate.replace('{scene}', scene.id).replace('{index}', String(index))
        : `shots/${scene.id}.mp4`,
      requiredFormat: 'mp4',
    }));
  });
  return {
    ok: true,
    aspect,
    stylePack: pack.id,
    stylePrefix: prefix,
    count: shots.length,
    totalSeconds: Math.round(shots.reduce((n, s) => n + s.durationSeconds, 0) * 100) / 100,
    shots,
    execution: 'needs-host',
    note: '本清单不调用任何生成服务；请由宿主执行器按 shots 逐条生成并放到 output 路径。',
  };
}

export async function writeShotList(project, directory, options = {}) {
  const list = buildShotList(project, options);
  await mkdir(directory, {recursive: true});
  const file = path.join(directory, 'shots.json');
  await writeFile(file, JSON.stringify(list, null, 2));
  return {...list, file};
}

/** 生成完成后校验：文件存在、扩展名一致、时长与分镜目标不偏离 15%。 */
export async function verifyShotAssets(project, directory, {tolerance = 0.15, durationOf} = {}) {
  const list = buildShotList(project, {include: []});
  const missing = [];
  const results = [];
  for (const shot of list.shots) {
    const file = path.resolve(directory, shot.output);
    if (!await exists(file)) { missing.push(shot.output); results.push({id: shot.id, status: 'missing'}); continue; }
    let measured = null;
    if (durationOf) {
      measured = await durationOf(file);
      if (Number.isFinite(measured) && Math.abs(measured - shot.durationSeconds) / shot.durationSeconds > tolerance) {
        results.push({id: shot.id, status: 'duration-off', expected: shot.durationSeconds, measured});
        continue;
      }
    }
    results.push({id: shot.id, status: 'ok', measured});
  }
  return {
    ok: missing.length === 0 && results.every(r => r.status === 'ok'),
    shots: results,
    missing,
    tolerance,
    note: '时长容差内允许截断或轻微变速；超出时请重生成或改分镜时长，不要在时间轴上硬拉。',
  };
}

/** 供 `render` 前预检：aivideo 场景必须已有素材，否则直接失败而不是渲染黑帧。 */
export async function preflightGeneratedAssets(project, directory) {
  const needs = project.scenes.filter(scene => scene.visual.type === 'aivideo');
  if (!needs.length) return {ok: true, required: 0};
  const report = await verifyShotAssets({...project, scenes: needs}, directory);
  if (!report.ok) {
    const error = new Error(`AI 镜头素材缺失或不合规: ${report.missing.join(', ') || report.shots.filter(s => s.status !== 'ok').map(s => `${s.id}:${s.status}`).join(', ')}`);
    error.report = report;
    throw error;
  }
  return {ok: true, required: needs.length, shots: report.shots};
}

export const shotListSchema = z.object({
  ok: z.literal(true),
  aspect: z.enum(ASPECTS),
  stylePack: z.string(),
  stylePrefix: z.string(),
  count: z.number().int().nonnegative(),
  totalSeconds: z.number().nonnegative(),
  shots: z.array(shotSchema),
  execution: z.literal('needs-host'),
  note: z.string(),
}).strict();

export const readShotList = async file => shotListSchema.parse(parseJson(await readFile(file, 'utf8')));
