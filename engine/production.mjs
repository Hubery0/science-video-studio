import path from 'node:path';
import {readFile, writeFile, mkdir, mkdtemp, cp, rename} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {projectSchema, alignTrackCues} from './schema.mjs';
import {safeAsset, exists, wavDuration, parseJson} from './io.mjs';
import {reviewProject} from './review.mjs';
import {speechSchema, speechBatches, synthesizeSpeech, speechStatus} from './local_speech.mjs';
import {narrationProfileSchema, speakerSchema, resolveNarration, resolveSpeaker, speechIdentity} from './narration_profiles.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const digest = data => createHash('sha256').update(data).digest('hex');
const relativeJson = z.string().regex(/\.json$/i).refine(s => !s.includes('..') && !/^(?:[a-z]+:|[\\/])/i.test(s), '必须使用目录内的相对JSON路径');
export const recipeSchema = z.object({
  version: z.literal(1),
  project: relativeJson,
  narrationProfile: narrationProfileSchema.optional(),
  durationRange: z.object({minSeconds: z.number().min(2), maxSeconds: z.number().max(600)}).strict().refine(v => v.maxSeconds >= v.minSeconds, '时长范围无效'),
  scenes: z.array(z.object({
    id: z.string().min(1),
    engine: z.literal('local-neural'),
    speaker: speakerSchema.optional(),
    speed: z.number().min(0.8).max(1.3).optional(),
    offsetSeconds: z.number().min(0).max(2).optional(),
    tailSeconds: z.number().min(0.1).max(3).optional(),
    events: z.array(z.object({
      target: z.string().regex(/^(?:launch-[123]|comparison|diagram-event-(?:[1-9]|1[0-9]|20)|measurement-(?:compare|standardize|conclude))$/),
      cue: z.number().int().nonnegative(),
      edge: z.enum(['start', 'end']).default('start'),
      offsetSeconds: z.number().min(-3).max(3).default(0),
    }).strict()).default([]),
  }).strict()).min(1).max(60),
}).strict();

export function timingTargets(visual) {
  if (visual.type === 'cannon') return ['launch-1', 'launch-2', 'launch-3', 'comparison'];
  if (visual.type === 'diagram') return visual.events.map((_, i) => `diagram-event-${i + 1}`);
  if (visual.type === 'measurement') return visual.events.map(event => `measurement-${event.action}`);
  return [];
}

export function validateRecipe(project, recipe) {
  const review = reviewProject(project);
  if (!review.readyForProduction) throw new Error(`制作计划缺项: ${review.findings.filter(f => f.severity === 'blocker').map(f => f.code).join(', ')}`);
  if (recipe.scenes.length !== project.scenes.length || new Set(recipe.scenes.map(s => s.id)).size !== recipe.scenes.length) throw new Error('制作清单必须为每个镜头提供且仅提供一项设置');
  for (const scene of project.scenes) {
    const settings = recipe.scenes.find(s => s.id === scene.id);
    if (!settings) throw new Error(`缺少镜头制作设置: ${scene.id}`);
    const text = scene.narration.map(c => c.text).join('');
    const {speed, speaker} = resolveNarration(recipe, settings);
    speechSchema.parse({text, speed, speaker});
    const batches = speechBatches(text);
    if (JSON.stringify(batches) !== JSON.stringify(scene.narration.map(c => c.text))) throw new Error(`${scene.id}: 每条字幕须对应模型的两个标点分句（末条可为一个）；请按批次调整文稿，不按字数猜时间`);
    const targets = timingTargets(scene.visual);
    if (JSON.stringify(settings.events.map(e => e.target).sort()) !== JSON.stringify([...targets].sort())) throw new Error(`${scene.id}: 必须且仅绑定这些动作时间: ${targets.join(', ') || '无'}`);
    if (settings.events.some(e => e.cue >= batches.length)) throw new Error(`${scene.id}: 动作引用了不存在的字幕`);
  }
}

export function verifySpeech(wav, metadata, input) {
  const duration = wavDuration(wav);
  const job = speechSchema.parse(input);
  const identity = speechIdentity(job);
  if (metadata.text !== job.text || metadata.speed !== job.speed || Object.entries(identity).some(([key, value]) => metadata[key] !== value) || metadata.audioSha256 !== digest(wav)) throw new Error('语音缓存内容或来源校验失败；请保留损坏文件并重新生成到新的缓存目录');
  if (!Number.isFinite(metadata.durationSeconds) || !Number.isInteger(metadata.sampleRate) || metadata.sampleRate <= 0 || !Number.isInteger(metadata.samples) || metadata.samples <= 0 || Math.abs(metadata.samples / metadata.sampleRate - duration) > 1e-8 || Math.abs(metadata.durationSeconds - duration) > 1e-8) throw new Error('语音采样数量与WAV时长不一致');
  const batches = speechBatches(input.text);
  if (!Array.isArray(metadata.cues) || metadata.cues.length !== batches.length) throw new Error('语音字幕批次不一致');
  let end = 0;
  metadata.cues.forEach((cue, i) => {
    if (cue.text !== batches[i] || !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) || Math.abs(cue.startSeconds - end) > 1e-8 || cue.endSeconds <= cue.startSeconds || cue.endSeconds > duration + 1e-8) throw new Error('语音字幕时间或文本不一致');
    end = cue.endSeconds;
  });
  if (Math.abs(end - duration) > 1e-8) throw new Error('语音字幕没有覆盖完整音轨');
  return duration;
}

export function retimeProject(project, recipe, records) {
  const result = structuredClone(project);
  const speakers = [...new Set(result.scenes.map(scene => records[scene.id].speaker))];
  result.voice = {...result.voice, mode: 'imported', name: speakers.length === 1 ? resolveSpeaker(speakers[0]).label : '本地混合音色'};
  for (const scene of result.scenes) {
    const settings = recipe.scenes.find(s => s.id === scene.id);
    const narration = resolveNarration(recipe, settings);
    const record = records[scene.id];
    const offset = Math.round(narration.offsetSeconds * result.fps) / result.fps;
    const frames = Math.max(2 * result.fps, Math.round(offset * result.fps) + Math.ceil(record.durationSeconds * result.fps - 1e-9) + Math.ceil(narration.tailSeconds * result.fps));
    scene.durationSeconds = frames / result.fps;
    scene.narration = record.cues.map((cue, i) => ({...cue, evidence: scene.narration[i].evidence}));
    scene.narrationTrack = {audio: `audio/${scene.id}.wav`, offsetSeconds: offset};
    for (const event of settings.events) {
      const cue = record.cues[event.cue];
      const seconds = Math.round((offset + cue[event.edge === 'start' ? 'startSeconds' : 'endSeconds'] + event.offsetSeconds) * result.fps) / result.fps;
      if (seconds < 0 || seconds >= scene.durationSeconds) throw new Error(`${scene.id}: 动作 ${event.target} 超出实测镜头时间`);
      if (event.target === 'comparison') scene.visual.comparisonAtSeconds = seconds;
      else if (event.target.startsWith('launch-')) scene.visual.launches[Number(event.target.slice(7)) - 1].atSeconds = seconds;
      else if (event.target.startsWith('diagram-event-')) scene.visual.events[Number(event.target.slice(14)) - 1].atSeconds = seconds;
      else scene.visual.events.find(item => item.action === event.target.slice(12)).atSeconds = seconds;
    }
    alignTrackCues(scene.narration, result.fps, frames, record.durationSeconds, offset);
  }
  result.targetDurationSeconds = result.scenes.reduce((frames, scene) => frames + Math.round(scene.durationSeconds * result.fps), 0) / result.fps;
  if (result.targetDurationSeconds < recipe.durationRange.minSeconds || result.targetDurationSeconds > recipe.durationRange.maxSeconds) throw new Error(`实测成片 ${result.targetDurationSeconds.toFixed(2)} 秒不在 ${recipe.durationRange.minSeconds}–${recipe.durationRange.maxSeconds} 秒范围；请改稿或显式调整范围，不截断配音`);
  return projectSchema.parse(result);
}

export async function loadRecipe(recipePath) {
  const recipe = recipeSchema.parse(parseJson(await readFile(recipePath, 'utf8')));
  const specPath = await safeAsset(path.dirname(recipePath), recipe.project);
  const project = projectSchema.parse(parseJson(await readFile(specPath, 'utf8')));
  validateRecipe(project, recipe);
  const media = {};
  for (const scene of project.scenes) if (scene.visual.type === 'media' || scene.visual.type === 'aivideo') media[scene.id] = await safeAsset(path.dirname(specPath), scene.visual.asset);
  if (project.mix?.bgm) await safeAsset(path.dirname(specPath), project.mix.bgm.audio);
  return {recipe, specPath, project, media};
}

export function productionNarration(recipe, options = {}) {
  const scenes = recipe.scenes.map(scene => ({id: scene.id, ...resolveNarration(recipe, scene)}));
  const modelIds = [...new Set(scenes.map(scene => resolveSpeaker(scene.speaker).modelId))];
  if (options.model && modelIds.length > 1) throw new Error('混合模型制作不能使用单一 --model 目录；请将各模型放入各自的默认缓存目录');
  return {scenes, modelIds};
}

export async function productionSpeechStatus(recipe, options = {}) {
  const {scenes, modelIds} = productionNarration(recipe, options);
  const models = await Promise.all(modelIds.map(id => speechStatus(options, id)));
  return {available: models.every(model => model.available), missing: [...new Set(models.flatMap(model => model.missing))], models, scenes, check: 'file-presence-only; no synthesis, downloads or timing validation'};
}

export async function produceProject(recipePath, options = {}, synthesize = synthesizeSpeech) {
  const {recipe, project, media, specPath: sourceSpec} = await loadRecipe(recipePath);
  const narration = productionNarration(recipe, options);
  const parent = options.output ? path.resolve(options.output) : path.join(root, 'output', project.id);
  const cache = options.cache || path.join(root, '.cache/speech');
  await mkdir(parent, {recursive: true});
  const output = await mkdtemp(path.join(parent, 'production-'));
  const reportPath = path.join(output, 'production-report.json');
  const report = {ok: false, phase: 'synthesizing', output, scenes: [], humanReview: [...reviewProject(project).humanReview, '逐批核对声音与字幕；回调数量和采样总数匹配不代表语义边界已通过听觉验证。']};
  const writeReport = () => writeFile(reportPath, JSON.stringify(report, null, 2));
  try {
    await writeFile(path.join(output, 'input.json'), JSON.stringify({recipe, project}, null, 2));
    await mkdir(path.join(output, 'audio'));
    await mkdir(cache, {recursive: true});
    const implementation = await readFile(new URL('./local_speech.mjs', import.meta.url));
    const records = {};
    for (const scene of project.scenes) {
      const settings = narration.scenes.find(s => s.id === scene.id);
      const input = speechSchema.parse({text: scene.narration.map(c => c.text).join(''), speed: settings.speed, speaker: settings.speaker});
      const identity = speechIdentity(input);
      const key = digest(JSON.stringify({input, identity, implementation: digest(implementation)}));
      const location = path.join(cache, key);
      const cached = await exists(location);
      let wav, metadata;
      if (cached) {
        wav = await readFile(path.join(location, 'audio.wav'));
        metadata = JSON.parse(await readFile(path.join(location, 'timing.json'), 'utf8'));
      } else {
        ({wav, metadata} = await synthesize(input, options));
        verifySpeech(wav, metadata, input);
        const staging = path.join(cache, `${key}-${randomUUID()}`);
        await mkdir(staging);
        await writeFile(path.join(staging, 'audio.wav'), wav, {flag: 'wx'});
        await writeFile(path.join(staging, 'timing.json'), JSON.stringify(metadata, null, 2), {flag: 'wx'});
        await rename(staging, location);
      }
      verifySpeech(wav, metadata, input);
      await writeFile(path.join(output, 'audio', `${scene.id}.wav`), wav, {flag: 'wx'});
      await writeFile(path.join(output, 'audio', `${scene.id}.timing.json`), JSON.stringify(metadata, null, 2), {flag: 'wx'});
      records[scene.id] = metadata;
      report.scenes.push({id: scene.id, cached, durationSeconds: metadata.durationSeconds, audioSha256: metadata.audioSha256, narration: {...settings, ...identity}});
      await writeReport();
    }
    const ready = retimeProject(project, recipe, records);
    for (const scene of ready.scenes) if (media[scene.id]) {
      await mkdir(path.join(output, 'media'), {recursive: true});
      scene.visual.asset = `media/${scene.id}${path.extname(media[scene.id])}`;
      await cp(media[scene.id], path.join(output, scene.visual.asset));
    }
    if (ready.mix?.bgm) {
      const bgm = await safeAsset(path.dirname(sourceSpec), project.mix.bgm.audio);
      await mkdir(path.join(output, 'media'), {recursive: true});
      ready.mix.bgm.audio = `media/bgm${path.extname(bgm)}`;
      await cp(bgm, path.join(output, ready.mix.bgm.audio));
    }
    const specPath = path.join(output, 'project.spec.json');
    await writeFile(specPath, JSON.stringify(ready, null, 2), {flag: 'wx'});
    Object.assign(report, {ok: true, phase: 'prepared', spec: specPath, durationSeconds: ready.targetDurationSeconds});
    await writeReport();
    return {...report, report: reportPath};
  } catch (error) {
    Object.assign(report, {ok: false, phase: 'failed', error: error.message});
    await writeReport();
    throw new Error(`${error.message}; 已保留进度: ${reportPath}`);
  }
}
