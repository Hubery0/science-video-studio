#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readFile, writeFile, mkdir, cp, readdir, rename, rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {projectSchema, timeline, alignCues, alignTrackCues, resolveTheme} from './schema.mjs';
import {exists, hash, run, safeAsset, audioDuration, srtTime, readJson, wavDuration} from './io.mjs';
import {reviewProject} from './review.mjs';
import {loadBatch, executeBatch} from './batch.mjs';
import {produceProject, loadRecipe, productionSpeechStatus} from './production.mjs';
import {speechStatus, voiceCatalog} from './local_speech.mjs';
import {applyMix} from './mix.mjs';
import {renderBed, MUSIC_PRESETS} from './music.mjs';
import {stylePromptCard, promptCatalog} from './promptcard.mjs';
import {sampleProject, galleryHtml, artSvgFor} from './gallery.mjs';
import {composeShot, remotionSnippet, MOVES, STYLE_IDS as MOTION_STYLES} from './motion_vocab.mjs';
import {synthSfx, wavFromSamples, SFX_PRESETS} from './sfx.mjs';
import {detectEnvironment, installBlender, environmentAdvice} from './setup_env.mjs';
import {makeProject, parsePrompt} from './make.mjs';
import {buildCatalog, filterCatalog} from './catalog.mjs';

/** fps 参数做一次范围保护，避免用户传 0 或 999 */
const pickFps = values => {
  const n = Number(values.fps ?? 30);
  return n >= 12 && n <= 60 ? n : 30;
};
import {styleCatalog, showStyle, validateRegistry, STYLE_IDS} from './styles.mjs';
import {modeCatalog, planMode, validateModes, MODE_IDS} from './modes.mjs';
import {validateGrammar, GRAMMAR_IDS, PRIMITIVE_IDS} from './grammar.mjs';
import {writeShotList, buildShotList, verifyShotAssets} from './genvideo.mjs';
import {runShots, loadExecutor, describeExecutor} from './executors.mjs';
import {buildDelivery} from './deliver.mjs';
import {analyzeReference, deriveStyle} from './reference.mjs';
import {materializeVariants, inspectVariants} from './variants.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const emit = value => process.stdout.write(`${JSON.stringify(value)}\n`);
const progress = value => process.stderr.write(`${value}\n`);
const json = readJson;
const saveJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2));

async function blenderPath(explicit) {
  if (explicit || process.env.BLENDER_PATH) return path.resolve(explicit || process.env.BLENDER_PATH);
  const tools = path.join(root, '..', '.tools');
  if (await exists(tools)) {
    for (const entry of (await readdir(tools)).sort().reverse()) {
      const candidate = path.join(tools, entry, 'blender.exe');
      if (await exists(candidate)) return candidate;
    }
  }
  return 'blender';
}

async function browserPath(explicit) {
  if (explicit || process.env.BROWSER_PATH) return path.resolve(explicit || process.env.BROWSER_PATH);
  if (process.platform === 'win32') {
    for (const candidate of ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']) {
      if (await exists(candidate)) return candidate;
    }
  }
  return undefined;
}

async function doctor(options) {
  const blender = await blenderPath(options.blender);
  const version = await run(blender, ['--version']).then(s => s.split('\n')[0], () => null);
  const browser = await browserPath(options.browser);
  const voice = process.platform === 'win32' ? await run('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.GetInstalledVoices() | ForEach-Object {$_.VoiceInfo.Name}; $s.Dispose()']).then(s => s.split(/\r?\n/), () => []) : [];
  const localSpeech = await speechStatus(options);
  const {models} = await voiceCatalog({runtime: options.runtime});
  emit({ok: true, node: process.version, blender: {available: Boolean(version), executable: blender, version}, browser: browser || 'Remotion will require a local compatible browser', voices: voice, localSpeech, localSpeechModels: models, importedAudio: 'PCM WAV; supported on all platforms'});
}

async function prepare(project, specPath, output, quality, options) {
  const cache = path.join(root, '.cache');
  const assetsDir = path.join(output, 'assets');
  await mkdir(assetsDir, {recursive: true});
  await mkdir(path.join(cache, 'audio'), {recursive: true});
  const assets = {};
  const pending = [];
  const clips = new Map();
  for (const scene of project.scenes) {
    if (scene.narrationTrack) {
      assets[scene.id] = {cues: scene.narration};
      continue;
    }
    const cues = [];
    for (const [index, cue] of scene.narration.entries()) {
      if (project.voice.mode === 'none') {
        const available = Math.round(scene.durationSeconds * project.fps) - 2 * Math.round(project.fps * 0.25);
        const frames = Math.floor(available / scene.narration.length) + (index < available % scene.narration.length ? 1 : 0);
        cues.push({text: cue.text, durationSeconds: frames / project.fps, durationInFrames: frames});
        continue;
      }
      let file;
      if (project.voice.mode === 'imported') file = await safeAsset(path.dirname(specPath), cue.audio);
      else {
        const key = hash({voice: project.voice, text: cue.text, implementation: await readFile(path.join(root, 'engine/speak.ps1'), 'utf8')});
        file = path.join(cache, 'audio', `${key}.wav`);
        const valid = await audioDuration(file).then(() => true, () => false);
        if (!valid && !clips.has(key)) {
          pending.push({text: cue.text, output: `${file}.${randomUUID()}.partial.wav`, finalFile: file});
          clips.set(key, file);
        }
      }
      cues.push({text: cue.text, file, asset: `audio/${scene.id}-${index}.wav`});
    }
    assets[scene.id] = {cues};
  }
  if (pending.length) {
    if (process.platform !== 'win32') throw new Error('SAPI 仅可在 Windows 使用；请选 imported 并提供每句 PCM WAV 配音');
    const job = path.join(output, 'speech-job.json');
    await saveJson(job, {voice: project.voice.name, rate: project.voice.rate, clips: pending});
    progress(`生成 ${pending.length} 段本地配音`);
    await run('powershell.exe', ['-NoProfile', '-File', path.join(root, 'engine/speak.ps1'), '-JobFile', job]);
    for (const clip of pending) {
      await audioDuration(clip.output);
      await rename(clip.output, clip.finalFile);
    }
  }
  await mkdir(path.join(assetsDir, 'audio'), {recursive: true});
  const scenes = timeline(project);
  const subtitles = [];
  for (const scene of scenes) {
    const record = assets[scene.id];
    for (const cue of record.cues) {
      if (cue.file) {
        cue.durationSeconds = await audioDuration(cue.file);
        if (!project.mix) {
          await cp(cue.file, path.join(assetsDir, cue.asset));
          delete cue.file;
        }
      }
    }
    if (scene.narrationTrack) {
      const offset = scene.narrationTrack.offsetSeconds;
      const file = project.voice.mode === 'none' ? null : await safeAsset(path.dirname(specPath), scene.narrationTrack.audio);
      const seconds = file ? await audioDuration(file) : (scene.durationInFrames - Math.round(offset * project.fps)) / project.fps;
      const aligned = alignTrackCues(record.cues, project.fps, scene.durationInFrames, seconds, offset);
      record.cues = aligned.cues;
      if (file) {
        const asset = `audio/${scene.id}-continuous.wav`;
        await cp(file, path.join(assetsDir, asset));
        record.narration = {asset, start: aligned.start, durationInFrames: aligned.durationInFrames};
      }
    } else record.cues = alignCues(record.cues, project.fps, scene.durationInFrames);
    for (const cue of record.cues) subtitles.push(`${subtitles.length + 1}\n${srtTime(scene.start + cue.start, project.fps)} --> ${srtTime(scene.start + cue.start + cue.durationInFrames, project.fps)}\n${cue.text}\n`);
    if (scene.visual.type === 'media' || scene.visual.type === 'aivideo') {
      const source = await safeAsset(path.dirname(specPath), scene.visual.asset);
      record.media = `media/${scene.id}${path.extname(source)}`;
      await mkdir(path.join(assetsDir, 'media'), {recursive: true});
      await cp(source, path.join(assetsDir, record.media));
    }
  }
  // Validate all narration before spending time on 3D rendering.
  const mix = project.mix ? await applyMix({project, specPath, scenes, assets, assetsDir, cache}) : null;
  const threeD = scenes.filter(s => s.visual.type === 'blender');
  if (threeD.length) {
    const executable = await blenderPath(options.blender);
    const version = await run(executable, ['--version']).catch(() => {throw new Error('找不到 Blender；通过 --blender 绝对路径 或 BLENDER_PATH 指定，不会静默降级为二维');});
    const script = path.join(root, 'blender/render_scene.py');
    const implementation = await readFile(script, 'utf8');
    for (const scene of threeD) {
      const size = quality === 'preview' ? 480 : 960;
      const config = {width: size, height: size, fps: project.fps, frames: scene.durationInFrames, theme: resolveTheme(project.style), scene: scene.visual};
      const key = hash({config, implementation, version});
      const cached = path.join(cache, 'blender', key);
      const expected = Array.from({length: config.frames}, (_, i) => `frame-${String(i + 1).padStart(4, '0')}.png`);
      const marker = path.join(cached, 'complete.json');
      const frameHashes = async () => Promise.all(expected.map(async name => {
        const data = await readFile(path.join(cached, name));
        if (data.length < 32 || !data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || data.toString('ascii', data.length - 8, data.length - 4) !== 'IEND') throw new Error(`PNG不完整: ${name}`);
        return hash(data);
      }));
      const complete = await (async () => {
        try {return await exists(path.join(cached, 'scene.blend')) && JSON.stringify((await json(marker)).hashes) === JSON.stringify(await frameHashes());}
        catch {return false;}
      })();
      if (!complete) {
        await mkdir(cached, {recursive: true});
        await rm(marker, {force: true});
        const configFile = path.join(output, `${scene.id}-blender.json`);
        await saveJson(configFile, {...config, outputDir: cached});
        progress(`Blender 渲染 ${scene.id}: ${config.frames} 帧`);
        const log = await run(executable, ['--background', '--factory-startup', '--python', script, '--', '--config', configFile]);
        await writeFile(path.join(output, `${scene.id}-blender.log`), log);
        const hashes = await frameHashes();
        if (!await exists(path.join(cached, 'scene.blend'))) throw new Error(`Blender ${scene.id} 缺少可编辑场景`);
        await saveJson(marker, {frames: config.frames, hashes});
      } else progress(`复用三维缓存 ${scene.id}`);
      const target = path.join(assetsDir, 'blender', scene.id);
      await cp(cached, target, {recursive: true});
      assets[scene.id].frames = expected.map(f => `blender/${scene.id}/${f}`);
    }
  }
  await writeFile(path.join(output, 'subtitles.srt'), subtitles.join('\n'));
  const props = {project, assets};
  await saveJson(path.join(output, 'project.json'), props);
  const editable = structuredClone(project);
  for (const scene of editable.scenes) {
    const asset = assets[scene.id];
    if (project.mix && asset.narration) {
      scene.narrationTrack = {audio: `assets/${asset.narration.asset}`, offsetSeconds: asset.narration.start / project.fps};
      scene.narration.forEach((cue, i) => {
        const aligned = asset.cues[i];
        cue.startSeconds = (aligned.start - asset.narration.start) / project.fps;
        cue.endSeconds = (aligned.start + aligned.durationInFrames - asset.narration.start) / project.fps;
        delete cue.audio;
      });
    } else if (asset.narration) scene.narrationTrack.audio = `assets/${asset.narration.asset}`;
    else if (project.voice.mode !== 'none') scene.narration.forEach((cue, i) => {cue.audio = `assets/${asset.cues[i].asset}`;});
    if (asset.media) scene.visual.asset = `assets/${asset.media}`;
  }
  if (editable.mix?.bgm) {
    const source = await safeAsset(path.dirname(specPath), project.mix.bgm.audio);
    const asset = `media/bgm${path.extname(source)}`;
    await mkdir(path.join(assetsDir, 'media'), {recursive: true});
    await cp(source, path.join(assetsDir, asset));
    editable.mix.bgm.audio = `assets/${asset}`;
  }
  if (editable.voice.mode === 'sapi') editable.voice.mode = 'imported';
  await saveJson(path.join(output, 'project.spec.json'), editable);
  await saveJson(path.join(output, 'sources.json'), project.sources);
  return {props, assetsDir, mix};
}

async function render(project, specPath, options) {
  const quality = options.quality || 'preview';
  if (!['preview', 'final'].includes(quality)) throw new Error('--quality 仅支持 preview 或 final');
  const outputBase = options.output ? path.resolve(options.output) : path.join(root, 'output', project.id);
  const output = path.join(outputBase, new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(output, {recursive: true});
  const {props, assetsDir, mix} = await prepare(project, specPath, output, quality, options);
  if (options['prepare-only']) return {ok: true, phase: 'prepared', output, props: path.join(output, 'project.json')};
  const {bundle} = await import('@remotion/bundler');
  const {selectComposition, renderMedia, renderStill} = await import('@remotion/renderer');
  const browserExecutable = await browserPath(options.browser);
  if (!browserExecutable) throw new Error('请通过 --browser 或 BROWSER_PATH 指定 Chromium；本工具不会自动下载浏览器');
  progress('编译 Remotion 场景');
  const serveUrl = await bundle({entryPoint: path.join(root, 'video/index.tsx'), rootDir: root, publicDir: assetsDir, outDir: path.join(root, '.cache', 'bundles', path.basename(output))});
  const composition = await selectComposition({serveUrl, id: 'ScienceVideo', inputProps: props, browserExecutable});
  const renderOptions = {serveUrl, composition, inputProps: props, browserExecutable, logLevel: 'error'};
  const scale = quality === 'preview' ? 0.5 : 1;
  const stills = [];
  for (const scene of timeline(project)) {
    const file = path.join(output, `${scene.id}.png`);
    // 取样点放在镜头 62% 处：入场（≤35%）已结束、出场尚未开始，看到的是这一镜的稳态画面。
    // 取中点会让短镜头的图还没入场就被截下，误判成"没有画面"。
    await renderStill({...renderOptions, frame: scene.start + Math.floor(scene.durationInFrames * 0.62), scale, output: file});
    stills.push(file);
  }
  let video = null;
  if (!options['stills-only']) {
    video = path.join(output, `${project.id}.mp4`);
    let last = -1;
    await renderMedia({...renderOptions, codec: 'h264', audioCodec: 'aac', outputLocation: video, scale, concurrency: 2, crf: quality === 'preview' ? 24 : 18, pixelFormat: 'yuv420p', overwrite: false, onProgress: ({progress: p}) => {const step = Math.floor(p * 10); if (step > last) {last = step; progress(`合成 ${step * 10}%`);}}});
  }
  const report = {ok: true, phase: options['stills-only'] ? 'stills' : 'rendered', creativeReview: reviewProject(project), quality, output, video, stills, durationSeconds: composition.durationInFrames / composition.fps, width: Math.round(composition.width * scale), height: Math.round(composition.height * scale), voice: project.voice.mode, style: project.style, sceneCount: project.scenes.length, props: path.join(output, 'project.json'), subtitles: path.join(output, 'subtitles.srt'), ...(mix ? {mix} : {}), checks: ['schema', 'source-references', 'frame-timeline', 'narration-duration', ...(mix ? ['audio-mix'] : []), ...(project.scenes.some(s => s.visual.type === 'blender') ? ['complete-blender-frames'] : []), options['stills-only'] ? 'remotion-stills' : 'remotion-video'], reviewRequired: ['事实与来源是否支持全部论点', '整片听音与音色验收', '画面审美与镜头节奏'], limitations: ['领域通用流程不代表每个领域已有专用视觉组件', '句级字幕对齐，不是逐字强制对齐', ...(project.voice.mode === 'sapi' ? ['本地SAPI配音用于样片验证'] : [])]};
  await saveJson(path.join(output, 'report.json'), report);
  return report;
}

async function produce(recipePath, options) {
  if (options.style || options.scene || options.mute) throw new Error('produce 不接受隐式风格、镜头或静音覆盖；请修改原始制作清单');
  if (options.quality && !['preview', 'final'].includes(options.quality)) throw new Error('--quality 仅支持 preview 或 final');
  if (options['dry-run']) {
    const {project, recipe} = await loadRecipe(path.resolve(recipePath));
    return {ok: true, phase: 'preflight', rendered: false, id: project.id, durationRange: recipe.durationRange, measuredDurationSeconds: null, localSpeech: await productionSpeechStatus(recipe, options), review: reviewProject(project)};
  }
  progress('按完整镜头合成本地配音，并用实测采样排时');
  const production = await produceProject(path.resolve(recipePath), options);
  if (options['prepare-only']) return production;
  const project = projectSchema.parse(await json(production.spec));
  try {
    const result = await render(project, production.spec, {...options, output: path.join(production.output, 'render')});
    const report = {...production, phase: result.phase, render: result};
    await saveJson(production.report, report);
    return report;
  } catch (error) {
    await saveJson(production.report, {...production, ok: false, phase: 'render-failed', error: error.message});
    throw new Error(`${error.message}; 配音与规格已保留，可单独 render ${production.spec}`);
  }
}

async function batch(manifest, options) {
  if (options.style || options.scene || options.mute) throw new Error('批量任务不接受 --style、--scene 或 --mute；请在各规格中显式保存变体');
  const quality = options.quality || 'preview';
  if (!['preview', 'final'].includes(quality)) throw new Error('--quality 仅支持 preview 或 final');
  const jobs = await loadBatch(path.resolve(manifest));
  if (options['dry-run']) return {ok: true, phase: 'preflight', rendered: false, jobs: jobs.map(({project, specPath, review}) => ({id: project.id, spec: specPath, durationSeconds: project.targetDurationSeconds, review}))};
  const output = path.join(options.output ? path.resolve(options.output) : path.join(root, 'output', 'batches'), new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(output, {recursive: true});
  const result = await executeBatch(jobs, async ({project, specPath}) => {
    progress(`批量制作 ${project.id}`);
    return render(project, specPath, {...options, output: path.join(output, project.id)});
  });
  const report = {...result, report: path.join(output, 'batch-report.json')};
  await saveJson(report.report, report);
  return report;
}

try {
  const {values, positionals} = parseArgs({allowPositionals: true, options: {
    runtime: {type: 'string'}, model: {type: 'string'}, blender: {type: 'string'}, browser: {type: 'string'}, quality: {type: 'string'}, style: {type: 'string'}, output: {type: 'string'}, scene: {type: 'string'}, mute: {type: 'boolean'}, 'prepare-only': {type: 'boolean'}, 'stills-only': {type: 'boolean'}, 'dry-run': {type: 'boolean'}, 'axes': {type: 'string'}, 'duration': {type: 'string'}, 'limit': {type: 'string'}, 'tag': {type: 'string'}, 'search': {type: 'string'}, 'executor': {type: 'string'}, 'only': {type: 'string'}, 'bpm': {type: 'string'}, 'preset': {type: 'string'}, 'styles': {type: 'string'}, 'all': {type: 'boolean'}, 'move': {type: 'string'}, 'speed': {type: 'string'}, 'size': {type: 'string'}, 'transition': {type: 'string'}, 'list': {type: 'boolean'}, 'kind': {type: 'string'}, 'install': {type: 'boolean'}, 'prompt': {type: 'string'}, 'blender-version': {type: 'string'}, 'filter': {type: 'string'}, help: {type: 'boolean'},
  }});
  const [command, second, third] = positionals;
  if (values['dry-run'] && !['batch', 'produce'].includes(command)) throw new Error('--dry-run 仅用于 batch 或 produce');
  if (values['prepare-only'] && values['stills-only']) throw new Error('--prepare-only 与 --stills-only 不能同时使用');
  if (positionals.length > 3) throw new Error('命令最多接受三个位置参数');
  if (values.help || !command) {
    emit({
      commands: [
        'doctor', 'voices',
        'styles [style-id] [--tag <tag>] [--search <text>]',
        'prompts [style-id] [--output <dir>]',
        'modes',
        'plan <mode-id> --duration <seconds>',
        'validate <spec.json>', 'audit <spec.json>',
        'produce <recipe.json>', 'render <spec.json>', 'batch <manifest.json>',
        'deliver <spec.json>',
        'music --duration <seconds> --output <file.wav> [--bpm <n>] [--preset bed|calm|drive]',
        'shots <spec.json> [--output <dir>]',
        'generate <spec.json> --executor <executor.json> [--output <dir>] [--only <shot-id>]',
        'variants <spec.json> --axes <axes.json> --output <dir>',
        'reference analyze <video.mp4>',
        'reference derive <fingerprint.json>',
      ],
      options: [
        '--style <style-id>|midnight|editorial|paper', '--quality preview|final',
        '--duration <seconds> (plan)', '--axes <file.json> (variants)', '--limit <n>',
        '--blender <executable>', '--browser <executable>', '--scene <scene-id>',
        '--stills-only', '--prepare-only', '--dry-run (batch or produce)',
        '--runtime <local-speech-runtime>', '--model <local-model-directory>',
        '--mute', '--output <directory>',
      ],
      catalog: {styles: STYLE_IDS.length, modes: MODE_IDS.length, grammar: GRAMMAR_IDS.length, primitives: PRIMITIVE_IDS.length},
    });
  } else if (command === 'doctor') {
    validateRegistry();
    validateModes();
    validateGrammar();
    await doctor(values);
  } else if (command === 'voices') {
    if (second) throw new Error('voices 不接受规格路径');
    emit(await voiceCatalog(values));
  } else if (command === 'styles') {
    if (second) emit(showStyle(second));
    else emit(styleCatalog({tag: values.tag, search: values.search}));
  } else if (command === 'prompts') {
    if (values.output) {
      const directory = path.resolve(values.output);
      await mkdir(directory, {recursive: true});
      const written = [];
      for (const id of STYLE_IDS) {
        const file = path.join(directory, `${id}.md`);
        await writeFile(file, stylePromptCard(id));
        written.push({id, file});
      }
      emit({ok: true, count: written.length, directory, note: '每份提示词都从风格包推导，改包即改提示词。'});
    } else if (second) {
      emit({ok: true, style: second, card: stylePromptCard(second)});
    } else {
      emit(promptCatalog());
    }
  } else if (command === 'modes') {
    if (second) throw new Error('modes 不接受参数；用 plan 获取某个模式的结构预算');
    emit(modeCatalog());
  } else if (command === 'plan') {
    if (!second) throw new Error(`必须提供叙事模式标识；可选: ${MODE_IDS.join(', ')}`);
    const durationSeconds = values.duration === undefined ? undefined : Number(values.duration);
    if (durationSeconds !== undefined && !Number.isFinite(durationSeconds)) throw new Error('--duration 必须是秒数');
    emit(planMode(second, {durationSeconds, fps: 30}));
  } else if (command === 'produce') {
    if (!second) throw new Error('必须提供制作清单JSON路径');
    emit(await produce(second, values));
  } else if (command === 'batch') {
    if (!second) throw new Error('必须提供批量清单JSON路径');
    const result = await batch(second, values);
    emit(result);
    if (!result.ok) process.exitCode = 1;
  } else if (command === 'reference') {
    if (!['analyze', 'derive'].includes(second)) throw new Error('reference 支持 analyze <video> 或 derive <fingerprint.json>');
    if (!third) throw new Error(`reference ${second} 需要一个文件路径`);
    if (second === 'analyze') emit(await analyzeReference(path.resolve(third)));
    else emit(deriveStyle(await json(path.resolve(third))));
  } else if (command === 'variants') {
    if (!second) throw new Error('必须提供基准视频规格 JSON 路径');
    const axesPath = values.axes ?? path.join(path.dirname(path.resolve(second)), 'axes.json');
    const axes = await json(path.resolve(axesPath));
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) throw new Error('--limit 必须是 1–100 的整数');
    const output = path.resolve(values.output ?? path.join(root, 'output', 'variants', new Date().toISOString().replace(/[:.]/g, '-')));
    emit(await materializeVariants(path.resolve(second), axes, output, {limit}));
  } else if (command === 'music') {
    const preset = values.preset ?? 'bed';
    if (!MUSIC_PRESETS[preset]) throw new Error(`未知配乐预设: ${preset}；可选 ${Object.keys(MUSIC_PRESETS).join(', ')}`);
    const durationSeconds = values.duration === undefined ? 60 : Number(values.duration);
    if (!Number.isFinite(durationSeconds) || durationSeconds < 5 || durationSeconds > 900) throw new Error('--duration 需为 5–900 秒');
    const bpm = values.bpm === undefined ? MUSIC_PRESETS[preset].bpm : Number(values.bpm);
    if (!Number.isFinite(bpm)) throw new Error('--bpm 必须是数字');
    const file = path.resolve(values.output ?? path.join(root, 'output', `bgm-${preset}.wav`));
    await mkdir(path.dirname(file), {recursive: true});
    const buffer = renderBed({durationSeconds, bpm});
    await writeFile(file, buffer);
    emit({ok: true, file, preset, bpm, durationSeconds: wavDuration(buffer), bytes: buffer.length, note: '程序化合成，无第三方素材；在项目 mix.bgm 中引用它，混音阶段会自动压低与闪避。'});
  } else if (command === 'generate') {
    if (!second) throw new Error('必须提供视频规格 JSON 路径');
    if (!values.executor) throw new Error('必须用 --executor 指定执行器配置 JSON');
    const specPath = path.resolve(second);
    const project = projectSchema.parse(await json(specPath));
    const executor = await loadExecutor(path.resolve(values.executor));
    const directory = path.resolve(values.output ?? path.join(path.dirname(specPath), 'shots'));
    const list = buildShotList(project);
    if (!list.count) throw new Error('这个规格里没有 aivideo 场景；先用 shots 命令确认要生成哪些镜头');
    progress(`执行器 ${executor.type}，共 ${list.count} 个镜头`);
    const report = await runShots(list, {executor, directory, only: values.only, onProgress: progress});
    const verify = await verifyShotAssets(project, directory);
    const result = {...report, verify, executorConfig: describeExecutor(executor)};
    await saveJson(path.join(directory, 'generation-report.json'), result);
    emit(result);
    if (!result.ok || !verify.ok) process.exitCode = 1;
  } else if (command === 'catalog') {
    // 供 AI 检索的能力目录：风格 / 运镜 / 素材 / 命令一次拿全
    const catalog = await buildCatalog({root});
    const result = values.filter ? filterCatalog(catalog, values.filter) : catalog;
    emit({
      ok: true,
      filter: values.filter ?? null,
      counts: {
        styles: result.styles.length,
        moves: result.moves.length,
        plates: result.plates.length,
        examples: result.examples.length,
      },
      ...result,
    });
  } else if (command === 'setup') {
    // 一条命令装环境：默认只体检，--install 尝试自动安装
    const report = await detectEnvironment({root});
    if (values.install) {
      if (!report.blender.ok) {
        progress('安装 Blender 便携版…');
        const installed = await installBlender({root, version: values['blender-version'] ?? '4.5.16', log: progress});
        report.blender = {ok: true, path: installed.path, version: installed.version, note: null};
      } else {
        progress('Blender 已存在，跳过');
      }
    }
    emit({
      ok: report.node.ok,
      report,
      next: environmentAdvice(report),
      ready: report.node.ok && report.blender.ok && report.speech.ok,
    });
  } else if (command === 'make') {
    // 自然语言 → 项目骨架
    const prompt = values.prompt ?? values._?.join(' ') ?? second;
    if (!prompt) throw new Error('用法：node engine/cli.mjs make "做一条 40 秒的赛博朋克视频，讲清楚短视频前三秒为什么重要"');
    const plan = parsePrompt(prompt);
    const project = makeProject(prompt, {fps: pickFps(values)});
    const outDir = path.resolve(values.output ?? path.join(root, 'examples', 'generated'));
    await mkdir(outDir, {recursive: true});
    const file = path.join(outDir, `${project.id}.json`);
    await writeFile(file, `${JSON.stringify(project, null, 2)}\n`);
    emit({
      ok: true,
      file,
      plan,
      scenes: project.scenes.length,
      seconds: project.targetDurationSeconds,
      next: [
        `打开 ${file} 替换占位文案（heading / description / narration）`,
        `node engine/cli.mjs validate ${file}`,
        `node engine/cli.mjs render ${file} --stills-only --output output/preview`,
      ],
    });
  } else if (command === 'sfx') {
    // 程序化音效：whoosh / hit / riser / tick，写进 assets/sfx 供 mix 阶段叠加
    const kinds = values.kind ? [values.kind] : Object.keys(SFX_PRESETS);
    const outDir = path.resolve(values.output ?? path.join(root, 'assets', 'sfx'));
    await mkdir(outDir, {recursive: true});
    const written = [];
    for (const kind of kinds) {
      if (!SFX_PRESETS[kind]) throw new Error(`未知音效 ${kind}，可选：${Object.keys(SFX_PRESETS).join(' / ')}`);
      const preset = SFX_PRESETS[kind];
      const rendered = synthSfx({kind, durationSeconds: preset.durationSeconds, seed: 7});
      const file = path.join(outDir, `${kind}.wav`);
      await writeFile(file, wavFromSamples(rendered));
      written.push({kind, file, seconds: preset.durationSeconds, use: preset.use});
    }
    emit({ok: true, count: written.length, directory: outDir, files: written});
  } else if (command === 'motion') {
    // 运镜词库：给一句专业描述 + 可直接粘进 Remotion 的片段
    if (values.list) {
      emit({
        ok: true,
        moves: MOVES.map(m => ({id: m.id, zh: m.zh, en: m.en, cat: m.cat})),
        styles: MOTION_STYLES,
      });
    } else {
      const shot = composeShot({
        size: values.size ?? '全景',
        moveId: values.move ?? 'push-in',
        speed: values.speed ?? '匀速',
        seconds: Number(values.duration ?? 4),
        transitionId: values.transition ?? 'cut',
        style: values.style ?? 'default',
      });
      emit({
        ok: true,
        shot,
        code: remotionSnippet(shot),
        prompt: shot.prompt,
        warning: shot.forbidden ? shot.note : undefined,
      });
    }
  } else if (command === 'gallery') {
    // 画廊的每一张卡都是渲染器真跑出来的静帧：卡片效果 == 提示词能生成的效果。
    const curated = ['atelier', 'ink-coral', 'swiss-grid', 'dusk-teal', 'ink-wash', 'risograph', 'mg-brutalist', 'newspaper'];
    const requested = values.styles
      ? values.styles.split(',').map(s => s.trim()).filter(Boolean)
      : (values.all ? STYLE_IDS : curated);
    const unknown = requested.filter(id => !STYLE_IDS.includes(id));
    if (unknown.length) throw new Error(`未知风格: ${unknown.join(', ')}`);
    const outDir = path.resolve(values.output ?? path.join(root, 'gallery'));
    const stillsRoot = path.join(outDir, 'renders');
    await mkdir(stillsRoot, {recursive: true});
    const fresh = [];
    for (const [index, id] of requested.entries()) {
      progress(`生成样张 ${index + 1}/${requested.length} ${id}`);
      const animated = artSvgFor(id);
      if (animated) {
        await writeFile(path.join(stillsRoot, `${id}.svg`), animated);
        fresh.push({id, image: `renders/${id}.svg`, prompt: stylePromptCard(id)});
        continue;
      }
      const project = projectSchema.parse(sampleProject(id));
      const specDir = path.join(outDir, '_specs');
      await mkdir(specDir, {recursive: true});
      const specPath = path.join(specDir, `${id}.json`);
      await writeFile(specPath, JSON.stringify(project, null, 2));
      const result = await render(project, specPath, {quality: values.quality ?? 'preview', 'stills-only': true, output: path.join(stillsRoot, id)});
      const still = result.stills?.[0];
      if (!still) throw new Error(`${id} 没有产出静帧`);
      const target = path.join(stillsRoot, `${id}.png`);
      await cp(still, target);
      fresh.push({id, image: `renders/${id}.png`, prompt: stylePromptCard(id)});
    }

    // 增量合并：磁盘上已有的卡片一律保留。--styles 是"新增/更新"，不是"清空重来"。
    const found = new Map();
    for (const file of await readdir(stillsRoot)) {
      const match = /^(.+)\.(svg|png)$/.exec(file);
      if (!match) continue;
      const [, id, ext] = match;
      if (!STYLE_IDS.includes(id)) continue;
      // 同一风格若同时有 svg 与 png，动态 SVG 优先
      const existing = found.get(id);
      if (existing && existing.ext === 'svg' && ext === 'png') continue;
      found.set(id, {ext, image: `renders/${id}.${ext}`});
    }
    for (const entry of fresh) found.set(entry.id, {ext: entry.image.endsWith('.svg') ? 'svg' : 'png', image: entry.image});

    const entries = [...found.entries()]
      .sort((a, b) => STYLE_IDS.indexOf(a[0]) - STYLE_IDS.indexOf(b[0]))
      .map(([id, meta]) => ({id, image: meta.image, prompt: stylePromptCard(id)}));

    const html = galleryHtml(entries, {title: '风格卡库 · 渲染样张'});
    await writeFile(path.join(outDir, 'index.html'), html);
    await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify({count: entries.length, entries: entries.map(e => ({id: e.id, image: e.image}))}, null, 2));
    emit({ok: true, count: entries.length, added: fresh.length, directory: outDir, index: path.join(outDir, 'index.html'), note: '增量合并：已有卡片保留，只新增或更新本次指定的风格。'});
  } else if (command === 'deliver') {
    if (!second) throw new Error('必须提供视频规格 JSON 路径');
    const project = projectSchema.parse(await json(path.resolve(second)));
    const directory = values.output ? path.resolve(values.output) : undefined;
    emit(await buildDelivery(project, {outputDirectory: directory}));
  } else if (command === 'shots') {
    if (!second) throw new Error('必须提供视频规格 JSON 路径');
    const specPath = path.resolve(second);
    const project = projectSchema.parse(await json(specPath));
    const directory = values.output ? path.resolve(values.output) : path.join(path.dirname(specPath), 'shots');
    const list = await writeShotList(project, directory, {include: []});
    emit({...list, shots: buildShotList(project).count === 0 ? [] : list.shots, outputDirectory: directory});
  } else {
    if (!['validate', 'audit', 'render'].includes(command)) throw new Error(`未知命令 ${command}`);
    if (!second) throw new Error('必须提供视频规格 JSON 路径');
    const specPath = path.resolve(second);
    const raw = await json(specPath);
    if (values.style) raw.style = {...raw.style, pack: values.style};
    if (values.mute) {raw.voice = {...raw.voice, mode: 'none'}; delete raw.mix;}
    let project = projectSchema.parse(raw);
    if (values.scene) {
      const scenes = project.scenes.filter(s => s.id === values.scene);
      if (!scenes.length) throw new Error(`镜头不存在: ${values.scene}`);
      project = {...project, scenes, targetDurationSeconds: scenes[0].durationSeconds};
    }
    if (command === 'validate') emit({ok: true, id: project.id, mode: project.mode ?? null, scenes: project.scenes.length, durationSeconds: project.targetDurationSeconds, theme: resolveTheme(project.style), voice: project.voice.mode});
    else if (command === 'audit') {
      const review = reviewProject(project);
      emit({ok: review.readyForProduction, id: project.id, ...review});
      if (!review.readyForProduction) process.exitCode = 1;
    } else emit(await render(project, specPath, values));
  }
} catch (error) {
  emit({ok: false, error: error.issues ? error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') : error.message});
  process.exitCode = 1;
}

