/**
 * 批量变体。
 *
 * 一次基准片 + 若干轴 → N 个可独立渲染的规格 + 一份批次清单。
 * 两条硬规矩：
 *  1. 内容指纹去重：同样文案/风格/节奏/画幅只产出一次，重跑不会重复造片；
 *  2. 变体只改被声明的轴，其余字段逐字节继承基准片，避免"批量"把审校过的内容冲掉。
 */
import path from 'node:path';
import {readFile, writeFile, mkdir, readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {projectSchema} from './schema.mjs';
import {parseJson} from './io.mjs';
import {STYLE_IDS} from '../styles/packs.mjs';

export const variantAxesSchema = z.object({
  /** 只替换首镜标题，用来测钩子。长度受 schema 限制。 */
  hooks: z.array(z.string().min(1).max(32)).max(20).optional(),
  styles: z.array(z.enum(STYLE_IDS)).max(20).optional(),
  tempos: z.array(z.enum(['calm', 'balanced', 'energetic'])).max(3).optional(),
  captions: z.array(z.boolean()).max(2).optional(),
  /** 时长缩放系数；帧数重新取整后再算总时长，不允许出现"目标时长对不上"。 */
  durationScales: z.array(z.number().min(0.6).max(1.6)).max(5).optional(),
}).strict();

const LIMIT = 100;

/** 内容指纹：不含 id 与生成时间，只含会影响画面的字段。 */
export function contentHash(project) {
  const payload = {
    title: project.title,
    mode: project.mode ?? null,
    width: project.width,
    height: project.height,
    fps: project.fps,
    timing: project.timing ?? null,
    style: project.style,
    subtitles: project.subtitles,
    voice: project.voice,
    sources: project.sources.map(s => s.id),
    scenes: project.scenes.map(scene => ({
      heading: scene.heading,
      eyebrow: scene.eyebrow,
      description: scene.description,
      keyPoints: scene.keyPoints,
      caveat: scene.caveat,
      durationSeconds: scene.durationSeconds,
      narration: scene.narration.map(cue => cue.text),
      visual: scene.visual,
      motion: scene.motion ?? null,
      role: scene.direction?.role ?? null,
    })),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

function scaleDurations(scene, factor, fps) {
  const frames = Math.max(2 * fps, Math.round(scene.durationSeconds * factor * fps));
  return frames / fps;
}

function applyVariant(base, choice, index) {
  const variant = structuredClone(base);
  const changes = {};
  if (choice.hook !== undefined) {
    variant.scenes[0].heading = choice.hook;
    if (variant.scenes[0].emphasis && !choice.hook.includes(variant.scenes[0].emphasis)) delete variant.scenes[0].emphasis;
    changes.hook = choice.hook;
  }
  if (choice.style !== undefined) {variant.style = {...variant.style, pack: choice.style}; changes.style = choice.style;}
  if (choice.tempo !== undefined) {variant.style = {...variant.style, motion: choice.tempo}; changes.tempo = choice.tempo;}
  if (choice.caption !== undefined) {variant.subtitles = {...variant.subtitles, enabled: choice.caption}; changes.caption = choice.caption;}
  if (choice.scale !== undefined && choice.scale !== 1) {
    for (const scene of variant.scenes) scene.durationSeconds = scaleDurations(scene, choice.scale, variant.fps);
    variant.targetDurationSeconds = variant.scenes.reduce((n, scene) => n + scene.durationSeconds, 0);
    changes.scale = choice.scale;
  }
  variant.id = `${base.id}-v${String(index + 1).padStart(3, '0')}`;
  return {variant, changes};
}

/** 展开笛卡尔积；先按内容指纹去重，再截断到上限。 */
export function expandVariants(baseProject, axes, {limit = LIMIT} = {}) {
  const base = projectSchema.parse(baseProject);
  const parsed = variantAxesSchema.parse(axes);
  const hooks = parsed.hooks?.length ? parsed.hooks : [undefined];
  const styles = parsed.styles?.length ? parsed.styles : [undefined];
  const tempos = parsed.tempos?.length ? parsed.tempos : [undefined];
  const captions = parsed.captions?.length ? parsed.captions : [undefined];
  const scales = parsed.durationScales?.length ? parsed.durationScales : [undefined];

  const seen = new Set();
  const variants = [];
  const totalCombinations = hooks.length * styles.length * tempos.length * captions.length * scales.length;
  outer: for (const hook of hooks) for (const style of styles) for (const tempo of tempos) for (const caption of captions) for (const scale of scales) {
    const built = applyVariant(base, {hook, style, tempo, caption, scale}, variants.length);
    const hash = contentHash(built.variant);
    if (seen.has(hash)) continue;
    seen.add(hash);
    variants.push({
      id: built.variant.id,
      hash,
      changes: built.changes,
      durationSeconds: built.variant.targetDurationSeconds,
      project: projectSchema.parse(built.variant),
    });
    if (variants.length >= limit) break outer;
  }
  return {
    ok: true,
    baseId: base.id,
    baseHash: contentHash(base),
    requested: totalCombinations,
    deduped: totalCombinations - variants.length,
    count: variants.length,
    capped: variants.length >= limit,
    variants: variants.map(({project, ...rest}) => rest),
    _projects: variants.map(v => v.project),
  };
}

/** 把变体落到磁盘，并生成 batch 可直接消费的清单。重跑时跳过已存在的同内容变体。 */
export async function materializeVariants(basePath, axes, outputDirectory, {limit = LIMIT} = {}) {
  const baseProject = projectSchema.parse(parseJson(await readFile(basePath, 'utf8')));
  const expanded = expandVariants(baseProject, axes, {limit});
  await mkdir(outputDirectory, {recursive: true});
  const ledgerPath = path.join(outputDirectory, 'variants.json');
  let ledger = {version: 1, baseId: baseProject.id, entries: []};
  try {
    ledger = parseJson(await readFile(ledgerPath, 'utf8'));
  } catch {
    // 首次运行没有账本，按空账本处理。
  }
  const known = new Map(ledger.entries.map(entry => [entry.hash, entry]));
  const created = [];
  const reused = [];
  const jobs = [];
  for (const [index, project] of expanded._projects.entries()) {
    const meta = expanded.variants[index];
    const existing = known.get(meta.hash);
    if (existing) {
      reused.push({id: existing.id, hash: meta.hash, file: existing.file});
      jobs.push({spec: existing.file});
      continue;
    }
    const file = `${project.id}.json`;
    await writeFile(path.join(outputDirectory, file), JSON.stringify(project, null, 2));
    const entry = {id: project.id, hash: meta.hash, file, changes: meta.changes, durationSeconds: project.targetDurationSeconds};
    ledger.entries.push(entry);
    known.set(meta.hash, entry);
    created.push(entry);
    jobs.push({spec: file});
  }
  const manifestPath = path.join(outputDirectory, 'manifest.json');
  await writeFile(manifestPath, JSON.stringify({version: 1, jobs}, null, 2));
  await writeFile(ledgerPath, JSON.stringify(ledger, null, 2));
  return {
    ok: true,
    baseId: baseProject.id,
    requested: expanded.requested,
    deduped: expanded.deduped,
    created: created.length,
    reused: reused.length,
    total: jobs.length,
    output: outputDirectory,
    manifest: manifestPath,
    ledger: ledgerPath,
    entries: [...reused, ...created],
    next: `node engine/cli.mjs batch "${manifestPath}" --quality preview`,
  };
}

/** 列出已有账本，便于判断哪些已经渲过。 */
export async function inspectVariants(outputDirectory) {
  try {
    const ledger = JSON.parse(await readFile(path.join(outputDirectory, 'variants.json'), 'utf8'));
    const files = new Set(await readdir(outputDirectory));
    return {
      ok: true,
      baseId: ledger.baseId,
      count: ledger.entries.length,
      entries: ledger.entries.map(entry => ({...entry, specPresent: files.has(entry.file)})),
    };
  } catch {
    return {ok: false, error: `${outputDirectory} 没有可读的 variants.json；先运行 variants 生成。`};
  }
}
