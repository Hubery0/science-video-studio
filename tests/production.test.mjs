import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile, writeFile, mkdtemp, mkdir, rm, readdir, access} from 'node:fs/promises';
import {projectSchema} from '../engine/schema.mjs';
import {recipeSchema, loadRecipe, validateRecipe, retimeProject, verifySpeech, produceProject, productionNarration} from '../engine/production.mjs';
import {speechBatches, speechSchema, measuredCues, pcmWave, speechConfig, synthesizeSpeech} from '../engine/local_speech.mjs';
import {SPEAKERS, resolveNarration, resolveSpeaker, speechIdentity} from '../engine/narration_profiles.mjs';
import {getSpeechModel} from '../engine/speech_models.mjs';

const project = projectSchema.parse(JSON.parse(await readFile(new URL('../examples/cannon.json', import.meta.url), 'utf8')));
const recipe = recipeSchema.parse(JSON.parse(await readFile(new URL('../examples/cannon-production.json', import.meta.url), 'utf8')));
const webProject = JSON.parse(await readFile(new URL('../examples/web-request.json', import.meta.url), 'utf8'));
const webRecipe = recipeSchema.parse(JSON.parse(await readFile(new URL('../examples/web-request-production.json', import.meta.url), 'utf8')));
const measurementProject = projectSchema.parse(JSON.parse(await readFile(new URL('../examples/standard-measure.json', import.meta.url), 'utf8')));
const measurementRecipe = recipeSchema.parse(JSON.parse(await readFile(new URL('../examples/standard-measure-production.json', import.meta.url), 'utf8')));
const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../engine/cli.mjs', import.meta.url));
const input = {text: project.scenes[0].narration.map(c => c.text).join(''), speed: 1};
const webInput = {text: webProject.scenes[0].narration.map(c => c.text).join(''), speed: 1};
const measuredSpeech = (input, lengths) => {
  const samples = lengths.reduce((a, b) => a + b, 0);
  const wav = pcmWave(new Float32Array(samples).fill(0.05), 100);
  return {wav, metadata: {...speechSchema.parse(input), ...speechIdentity(input), sampleRate: 100, samples, durationSeconds: samples / 100, audioSha256: createHash('sha256').update(wav).digest('hex'), cues: measuredCues(input.text, lengths, 100, samples)}};
};
const fakeSpeech = input => measuredSpeech(input, [300, 200, 250, 400, 400, 250]);
const webSpeech = () => measuredSpeech(webInput, [301, 249, 502, 397, 351]);
const fixture = async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'science-production-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  await writeFile(path.join(dir, 'cannon.json'), JSON.stringify(project));
  await writeFile(path.join(dir, 'recipe.json'), JSON.stringify(recipe));
  return {dir, recipePath: path.join(dir, 'recipe.json'), options: {output: path.join(dir, 'out'), cache: path.join(dir, 'cache')}};
};

test('production example has matching narration batches, evidence and complete action bindings', () => {
  assert.doesNotThrow(() => validateRecipe(project, recipe));
  assert.deepEqual(speechBatches(input.text), project.scenes[0].narration.map(c => c.text));
  for (const change of [r => r.scenes.pop(), r => r.scenes.push(r.scenes[0]), r => r.scenes[0].events.pop(), r => r.scenes[0].events[0].cue = 99, r => r.scenes[0].events[0].target = 'comparison']) {
    const r = structuredClone(recipe); change(r); assert.throws(() => validateRecipe(project, r));
  }
  const p = structuredClone(project); p.scenes[0].narration[0].text = '单独一句。';
  assert.throws(() => validateRecipe(p, recipe), /标点分句/);
});

test('CLI produce dry-run inspects speech presence without synthesis or output writes', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'science-production-dry-run-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const output = path.join(dir, 'requested output');
  const runtime = path.join(dir, 'runtime');
  const model = path.join(dir, 'model');
  const recipePath = fileURLToPath(new URL('../examples/web-request-production.json', import.meta.url));
  const spec = getSpeechModel('melo');
  const speechFiles = [path.join(runtime, 'package.json'), ...[...spec.weights, ...spec.assets].map(asset => path.join(model, asset.name))];
  for (const present of [false, true]) {
    if (present) {
      await mkdir(runtime);
      await mkdir(model);
      // Presence checks may succeed, but parsing or synthesizing these files must fail.
      for (const file of speechFiles) {
        await mkdir(path.dirname(file), {recursive: true});
        await writeFile(file, 'not a speech runtime or model');
      }
    }
    const before = (await readdir(dir, {recursive: true})).sort();
    const {stdout, stderr} = await exec(process.execPath, [cli, 'produce', recipePath, '--dry-run', '--output', output, '--runtime', runtime, '--model', model], {cwd: dir, timeout: 15000});
    const result = JSON.parse(stdout);
    assert.equal(result.ok, true);
    assert.equal(result.phase, 'preflight');
    assert.equal(result.rendered, false);
    assert.equal(result.measuredDurationSeconds, null);
    assert.equal(result.id, webProject.id);
    assert.deepEqual(result.durationRange, webRecipe.durationRange);
    assert.equal(result.localSpeech.available, present);
    assert.deepEqual(result.localSpeech.missing, present ? [] : speechFiles);
    assert.equal(stderr, '');
    await assert.rejects(access(output), {code: 'ENOENT'});
    assert.deepEqual((await readdir(dir, {recursive: true})).sort(), before);
    if (present) for (const file of speechFiles) assert.equal(await readFile(file, 'utf8'), 'not a speech runtime or model');
  }
});

test('project schema accepts the web-request example and rejects invalid diagram references', () => {
  const parsed = projectSchema.parse(webProject);
  assert.equal(parsed.scenes[0].visual.type, 'diagram');
  assert.doesNotThrow(() => validateRecipe(parsed, webRecipe));
  for (const [change, message] of [
    [v => v.edges[0].from = 'missing', /edges\.0\.from: 未知节点/],
    [v => v.edges[0].to = 'missing', /edges\.0\.to: 未知节点/],
    [v => v.events[0].edgeId = 'missing', /events\.0\.edgeId: 未知连线/],
  ]) {
    const candidate = structuredClone(webProject);
    change(candidate.scenes[0].visual);
    assert.throws(() => projectSchema.parse(candidate), message);
  }
});

test('project schema allows diagram completion at scene end but not one frame later', () => {
  const candidate = structuredClone(webProject);
  const scene = candidate.scenes[0];
  const event = scene.visual.events.at(-1);
  event.atSeconds = scene.durationSeconds - event.travelSeconds;
  assert.doesNotThrow(() => projectSchema.parse(candidate));
  event.atSeconds += 1 / candidate.fps;
  assert.ok(event.atSeconds < scene.durationSeconds);
  assert.throws(() => projectSchema.parse(candidate), /事件完成时刻超出镜头时长/);
});

test('diagram retiming binds every target to measured cue edges and offsets without mutating inputs', () => {
  const recipe = structuredClone(webRecipe);
  recipe.scenes[0].events.reverse();
  const record = webSpeech().metadata;
  const before = structuredClone({project: webProject, recipe, record});
  const ready = retimeProject(webProject, recipe, {'request-flow': record});
  const scene = ready.scenes[0];
  assert.equal(ready.targetDurationSeconds, 18.8);
  assert.equal(scene.durationSeconds, 18.8);
  assert.deepEqual(scene.narrationTrack, {audio: 'audio/request-flow.wav', offsetSeconds: 0.2});
  // start + 0.2, start + 0.2, end - 1.4, start + 0.2; all include the track offset.
  const expectedFrames = [102, 177, 280, 328];
  assert.deepEqual(scene.visual, {
    ...webProject.scenes[0].visual,
    events: webProject.scenes[0].visual.events.map((event, i) => ({...event, atSeconds: expectedFrames[i] / ready.fps})),
  });
  assert.deepEqual(scene.narration, record.cues.map((cue, i) => ({...cue, evidence: webProject.scenes[0].narration[i].evidence})));
  assert.deepEqual(ready.sources, webProject.sources);
  assert.deepEqual({project: webProject, recipe, record}, before);
});

test('diagram retiming rejects a completion past measured duration even with an in-scene start', () => {
  const recipe = structuredClone(webRecipe);
  const event = recipe.scenes[0].events.at(-1);
  Object.assign(event, {cue: 4, edge: 'end', offsetSeconds: -0.6});
  const records = {'request-flow': webSpeech().metadata};
  const ready = retimeProject(webProject, recipe, records);
  const scene = ready.scenes[0];
  assert.equal(scene.visual.events.at(-1).atSeconds, 17.6);
  assert.equal(scene.visual.events.at(-1).atSeconds + scene.visual.events.at(-1).travelSeconds, scene.durationSeconds);
  event.offsetSeconds += 1 / webProject.fps;
  const before = structuredClone({project: webProject, recipe, records});
  assert.throws(() => retimeProject(webProject, recipe, records), /事件完成时刻超出镜头时长/);
  assert.deepEqual({project: webProject, recipe, records}, before);
});

test('measurement example preserves factual citations and complete measured action bindings', () => {
  assert.doesNotThrow(() => validateRecipe(measurementProject, measurementRecipe));
  const scene = measurementProject.scenes[0];
  assert.deepEqual(speechBatches(scene.narration.map(c => c.text).join('')), scene.narration.map(c => c.text));
  assert.equal(scene.visual.objectLength / scene.visual.rulers[0].unitLength, 6);
  assert.equal(scene.visual.objectLength / scene.visual.rulers[1].unitLength, 4);
  assert.equal(scene.narration[1].evidence.kind, 'analogy');
  assert.equal(scene.narration[3].evidence.kind, 'fact');
  assert.equal(scene.narration[3].evidence.sourceIds.length, 2);
  for (const change of [r => r.scenes[0].events.pop(), r => r.scenes[0].events[0].target = 'measurement-conclude', r => r.scenes[0].events[0].target = 'diagram-event-1', r => r.scenes[0].events[0].cue = 99]) {
    const candidate = structuredClone(measurementRecipe); change(candidate);
    assert.throws(() => validateRecipe(measurementProject, candidate));
  }
  const candidate = structuredClone(measurementRecipe);
  candidate.scenes[0].events[0].target = 'measurement-unknown';
  assert.throws(() => recipeSchema.parse(candidate));
});

test('measurement retiming binds actions by name with measured samples and preserves the object', () => {
  const recipe = structuredClone(measurementRecipe);
  recipe.scenes[0].events.reverse();
  const scene = measurementProject.scenes[0];
  const input = {text: scene.narration.map(c => c.text).join(''), speed: 1};
  const {metadata} = measuredSpeech(input, [300, 310, 290, 400, 301, 399, 300, 300]);
  const before = structuredClone({project: measurementProject, recipe, metadata});
  const ready = retimeProject(measurementProject, recipe, {[scene.id]: metadata});
  assert.deepEqual(ready.scenes[0].visual.events.map(event => event.atSeconds), [3.3, 16.3, 20.3]);
  assert.equal(ready.targetDurationSeconds, 27.1);
  assert.equal(ready.scenes[0].visual.objectLength, 12);
  assert.deepEqual(ready.scenes[0].visual.rulers, scene.visual.rulers);
  assert.deepEqual(ready.scenes[0].narration.map(c => c.evidence), scene.narration.map(c => c.evidence));
  assert.deepEqual({project: measurementProject, recipe, metadata}, before);
});

test('measurement schema rejects overlapping and out-of-scene transitions including after retiming', () => {
  for (const change of [v => v.events[1].atSeconds = v.events[0].atSeconds + 0.2, v => v.events.at(-1).atSeconds = 35.8]) {
    const candidate = structuredClone(measurementProject); change(candidate.scenes[0].visual);
    assert.throws(() => projectSchema.parse(candidate));
  }
  const recipe = structuredClone(measurementRecipe);
  recipe.scenes[0].events[2] = {target: 'measurement-conclude', cue: 7, edge: 'end', offsetSeconds: 0.5};
  const scene = measurementProject.scenes[0];
  const {metadata} = measuredSpeech({text: scene.narration.map(c => c.text).join('')}, Array(8).fill(300));
  assert.throws(() => retimeProject(measurementProject, recipe, {[scene.id]: metadata}));
});

test('invalid speech inputs and sample metadata fail before invented timestamps', () => {
  for (const text of ['。。。', '  ', '每秒10米', 'hello']) assert.throws(() => speechSchema.parse({text}));
  assert.throws(() => measuredCues('你好，世界。', [100], 0, 100), /不一致/);
  assert.throws(() => measuredCues('你好，世界。', [100], NaN, 100), /不一致/);
});

test('retiming uses measured samples, frame-aligned offsets and preserves input/evidence', () => {
  const before = structuredClone(project);
  const record = fakeSpeech(input).metadata;
  const ready = retimeProject(project, recipe, {experiment: record});
  assert.equal(ready.targetDurationSeconds, 569 / 30);
  assert.equal(ready.scenes[0].narrationTrack.offsetSeconds, 8 / 30);
  assert.equal(ready.scenes[0].visual.launches[0].atSeconds, 101 / 30);
  assert.equal(ready.scenes[0].visual.launches[1].atSeconds, 161 / 30);
  assert.equal(ready.scenes[0].narration.at(-1).endSeconds, 18);
  assert.deepEqual(ready.scenes[0].narration.map(c => c.evidence), project.scenes[0].narration.map(c => c.evidence));
  assert.deepEqual(project, before);
  const r = structuredClone(recipe); r.durationRange.maxSeconds = 16;
  assert.throws(() => retimeProject(project, r, {experiment: record}), /不截断/);
  r.durationRange.maxSeconds = 30; r.scenes[0].events[0].offsetSeconds = -10;
  assert.throws(() => retimeProject(project, r, {experiment: record}), /超出/);
});

test('audio cache checks content identity, digest, durations and complete caption coverage', () => {
  const {wav, metadata} = fakeSpeech(input);
  assert.equal(verifySpeech(wav, metadata, input), 18);
  for (const change of [m => m.speed = 1.1, m => m.audioSha256 = 'bad', m => m.samples++, m => m.durationSeconds++, m => m.cues[0].text = '错文', m => m.cues[1].startSeconds++, m => m.cues.at(-1).endSeconds -= 0.1, m => m.cues = []]) {
    const m = structuredClone(metadata); change(m); assert.throws(() => verifySpeech(wav, m, input));
  }
});

test('recipe paths, unknown engines and unknown fields are rejected', () => {
  for (const change of [r => r.project = '../secret.json', r => r.project = 'https://source.invalid/a.json', r => r.scenes[0].engine = 'online', r => r.scenes[0].speed = 2, r => r.overwrite = true, r => r.durationRange.minSeconds = 40]) {
    const r = structuredClone(recipe); change(r); assert.throws(() => recipeSchema.parse(r));
  }
});

test('complete preparation writes an independent editable spec and reuses unchanged speech', async t => {
  const {dir, recipePath, options} = await fixture(t);
  let calls = 0;
  const synth = async input => {calls++; return fakeSpeech(input);};
  const first = await produceProject(recipePath, options, synth);
  const second = await produceProject(recipePath, options, synth);
  assert.equal(calls, 1);
  assert.equal(first.phase, 'prepared');
  assert.equal(first.scenes[0].cached, false);
  assert.equal(second.scenes[0].cached, true);
  assert.notEqual(first.output, second.output);
  const ready = projectSchema.parse(JSON.parse(await readFile(second.spec, 'utf8')));
  const audio = await readFile(path.join(second.output, ready.scenes[0].narrationTrack.audio));
  assert.equal(audio.length, fakeSpeech(input).wav.length);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, 'cannon.json'), 'utf8')), project);
  assert.equal(ready.targetDurationSeconds, 569 / 30);
});

test('invalid preflight creates no output and never calls speech', async t => {
  const {dir, recipePath, options} = await fixture(t);
  const r = structuredClone(recipe); r.scenes[0].events = [];
  await writeFile(recipePath, JSON.stringify(r));
  await assert.rejects(() => produceProject(recipePath, options, () => {throw new Error('must not synthesize');}), /绑定/);
  assert.deepEqual((await readdir(dir)).sort(), ['cannon.json', 'recipe.json']);
  await assert.rejects(() => loadRecipe(recipePath), /绑定/);
});

test('duration failure retains audio and a failure report instead of truncating or resynthesizing', async t => {
  const {recipePath, options} = await fixture(t);
  const r = structuredClone(recipe); r.durationRange.maxSeconds = 16;
  await writeFile(recipePath, JSON.stringify(r));
  await assert.rejects(() => produceProject(recipePath, options, fakeSpeech), /不截断.*已保留/);
  const [name] = await readdir(options.output);
  const report = JSON.parse(await readFile(path.join(options.output, name, 'production-report.json'), 'utf8'));
  assert.equal(report.phase, 'failed');
  assert.equal(report.ok, false);
  assert.equal(report.scenes.length, 1);
  await readFile(path.join(options.output, name, 'audio/experiment.wav'));
});

test('corrupted cached audio fails visibly and is not silently overwritten', async t => {
  const {recipePath, options} = await fixture(t);
  await produceProject(recipePath, options, fakeSpeech);
  const [name] = await readdir(options.cache);
  const location = path.join(options.cache, name, 'audio.wav');
  const wav = await readFile(location); wav[44] ^= 1; await writeFile(location, wav);
  await assert.rejects(() => produceProject(recipePath, options, () => {throw new Error('must not replace');}), /缓存内容/);
  assert.deepEqual(await readFile(location), wav);
});

test('voice recipe examples validate with explicit profiles and inherited timing controls', async () => {
  for (const [name, speaker, speed] of [
    ['cannon-documentary-production.json', 'melo-zh', 0.92],
    ['web-request-kokoro-production.json', 'kokoro-zh-003', 1],
  ]) {
    const {recipe} = await loadRecipe(fileURLToPath(new URL(`../examples/${name}`, import.meta.url)));
    const scene = productionNarration(recipe).scenes[0];
    assert.equal(scene.speaker, speaker);
    assert.equal(scene.speed, speed);
    assert.equal(recipe.scenes[0].offsetSeconds, undefined);
  }
});

test('voice registry preserves Melo and exposes only the 100 Chinese Kokoro speaker IDs', () => {
  assert.equal(SPEAKERS.length, 101);
  assert.equal(new Set(SPEAKERS.map(s => s.id)).size, 101);
  assert.deepEqual(resolveSpeaker(), {id: 'melo-zh', modelId: 'melo', sid: 0, label: 'Melo 中文原音色'});
  assert.deepEqual(SPEAKERS.filter(s => s.modelId === 'kokoro').map(s => s.sid), Array.from({length: 100}, (_, i) => i + 3));
  for (const speaker of ['kokoro-zh-000', 'kokoro-zh-002', 'kokoro-zh-103', 'unknown', '__proto__']) {
    assert.throws(() => resolveSpeaker(speaker), /未知/);
    assert.throws(() => speechSchema.parse({...input, speaker}));
  }
});

test('presets inherit only missing controls and never silently choose another speaker', () => {
  const r = structuredClone(recipe);
  const scene = r.scenes[0];
  delete scene.speed; delete scene.offsetSeconds; delete scene.tailSeconds;
  assert.deepEqual(resolveNarration(r, scene), {preset: 'neutral', speaker: 'melo-zh', speed: 1, offsetSeconds: 0.2, tailSeconds: 0.6});
  r.narrationProfile = {preset: 'documentary', speaker: 'kokoro-zh-058'};
  const parsed = recipeSchema.parse(r);
  assert.equal(parsed.scenes[0].speed, undefined);
  assert.deepEqual(resolveNarration(parsed, parsed.scenes[0]), {preset: 'documentary', speaker: 'kokoro-zh-058', speed: 0.92, offsetSeconds: 0.3, tailSeconds: 0.85});
  Object.assign(scene, {speaker: 'melo-zh', speed: 1.2, offsetSeconds: 0, tailSeconds: 0.1});
  assert.deepEqual(resolveNarration(r, scene), {preset: 'documentary', speaker: 'melo-zh', speed: 1.2, offsetSeconds: 0, tailSeconds: 0.1});
  delete scene.speaker; delete scene.speed; delete scene.offsetSeconds; delete scene.tailSeconds;
  r.narrationProfile = {preset: 'conversational'};
  assert.deepEqual(resolveNarration(r, scene), {preset: 'conversational', speaker: 'melo-zh', speed: 1.08, offsetSeconds: 0.15, tailSeconds: 0.45});
  const record = fakeSpeech({...input, speed: 1.08}).metadata;
  const ready = retimeProject(project, r, {experiment: record});
  assert.equal(ready.scenes[0].narrationTrack.offsetSeconds, 5 / 30);
  assert.equal(ready.targetDurationSeconds, (5 + 540 + 14) / 30);
});

test('recipe rejects unsupported voices, presets and emotional instruction fields', () => {
  for (const change of [
    r => r.narrationProfile = {preset: 'sad'},
    r => r.narrationProfile = {speaker: 'celebrity'},
    r => r.narrationProfile = {preset: 'science', emotion: 'excited'},
    r => r.scenes[0].speaker = 'online',
  ]) {
    const r = structuredClone(recipe); change(r);
    assert.throws(() => recipeSchema.parse(r));
  }
});

test('native configs keep the single-track CPU contract and select the correct model family', () => {
  const directory = path.resolve('test-model');
  const melo = speechConfig('melo', directory);
  const kokoro = speechConfig('kokoro', directory);
  assert.equal(melo.model.vits.lexicon, path.join(directory, 'lexicon.txt'));
  assert.equal(melo.model.kokoro, undefined);
  assert.equal(kokoro.model.vits, undefined);
  assert.equal(kokoro.model.kokoro.voices, path.join(directory, 'voices.bin'));
  assert.equal(kokoro.model.kokoro.lang, 'zh');
  assert.equal(kokoro.model.kokoro.lexicon, ['lexicon-us-en.txt', 'lexicon-zh.txt'].map(f => path.join(directory, f)).join(','));
  for (const config of [melo, kokoro]) {
    assert.equal(config.maxNumSentences, 2);
    assert.equal(config.silenceScale, 1);
    assert.equal(config.model.provider, 'cpu');
  }
});

test('cache rejects any changed voice, model asset manifest, runtime or timing contract', () => {
  const job = {...input, speaker: 'kokoro-zh-058'};
  const {wav, metadata} = fakeSpeech(job);
  assert.equal(verifySpeech(wav, metadata, job), 18);
  for (const key of Object.keys(speechIdentity(job))) {
    const altered = structuredClone(metadata);
    altered[key] = key === 'sid' ? 59 : 'wrong';
    assert.throws(() => verifySpeech(wav, altered, job), /来源校验/);
  }
  assert.throws(() => verifySpeech(wav, metadata, {...job, speaker: 'kokoro-zh-059'}), /来源校验/);
  assert.throws(() => verifySpeech(wav, metadata, input), /来源校验/);
});

test('speaker and speed changes isolate cache while preset labels and scene padding reuse audio', async t => {
  const {recipePath, options} = await fixture(t);
  const r = structuredClone(recipe);
  const calls = [];
  const synth = async input => {calls.push(input); return fakeSpeech(input);};
  await produceProject(recipePath, options, synth);
  r.narrationProfile = {preset: 'documentary', speaker: 'kokoro-zh-058'};
  delete r.scenes[0].speed; delete r.scenes[0].offsetSeconds; delete r.scenes[0].tailSeconds;
  await writeFile(recipePath, JSON.stringify(r));
  const second = await produceProject(recipePath, options, synth);
  assert.equal(second.scenes[0].narration.speaker, 'kokoro-zh-058');
  assert.equal(second.scenes[0].narration.speed, 0.92);
  assert.equal(second.scenes[0].narration.sid, 58);
  assert.equal(second.scenes[0].narration.modelRevision, getSpeechModel('kokoro').revision);
  const ready = JSON.parse(await readFile(second.spec, 'utf8'));
  assert.equal(ready.voice.name, resolveSpeaker('kokoro-zh-058').label);
  r.scenes[0].speaker = 'kokoro-zh-059';
  await writeFile(recipePath, JSON.stringify(r));
  await produceProject(recipePath, options, synth);
  r.scenes[0].speed = 1;
  await writeFile(recipePath, JSON.stringify(r));
  await produceProject(recipePath, options, synth);
  r.narrationProfile.preset = 'science';
  r.scenes[0].tailSeconds = 1.5;
  await writeFile(recipePath, JSON.stringify(r));
  const reused = await produceProject(recipePath, options, synth);
  assert.equal(reused.scenes[0].cached, true);
  assert.deepEqual(calls.map(({speaker, speed}) => [speaker, speed]), [['melo-zh', 1], ['kokoro-zh-058', 0.92], ['kokoro-zh-059', 0.92], ['kokoro-zh-059', 1]]);
  assert.equal((await readdir(options.cache)).length, 4);
});

test('mixed scene voices retain provenance and reject an ambiguous custom model directory before writes', async t => {
  const {dir, recipePath, options} = await fixture(t);
  const r = structuredClone(recipe), p = structuredClone(project);
  p.scenes.push({...structuredClone(p.scenes[0]), id: 'other'});
  p.targetDurationSeconds *= 2;
  r.scenes.push({...structuredClone(r.scenes[0]), id: 'other', speaker: 'kokoro-zh-003'});
  r.durationRange.maxSeconds = 60;
  await writeFile(path.join(dir, 'cannon.json'), JSON.stringify(p));
  await writeFile(recipePath, JSON.stringify(r));
  assert.deepEqual(productionNarration(r).modelIds, ['melo', 'kokoro']);
  await assert.rejects(produceProject(recipePath, {...options, model: path.join(dir, 'model')}, () => assert.fail('no synthesis')), /混合模型/);
  await assert.rejects(access(options.output), {code: 'ENOENT'});
  const prepared = await produceProject(recipePath, options, fakeSpeech);
  assert.deepEqual(prepared.scenes.map(s => s.narration.speaker), ['melo-zh', 'kokoro-zh-003']);
  assert.equal(JSON.parse(await readFile(prepared.spec, 'utf8')).voice.name, '本地混合音色');
});

test('missing selected model fails locally without downloads, output writes or voice substitution', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not download'));
  const dir = await mkdtemp(path.join(os.tmpdir(), 'science-voice-missing-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const options = {runtime: path.join(dir, 'runtime'), model: path.join(dir, 'absent-model')};
  await assert.rejects(synthesizeSpeech({...input, speaker: 'kokoro-zh-058'}, options), /kokoro-zh-058.*不会自动下载或替换/);
  assert.deepEqual(await readdir(dir), []);
});

test('Kokoro dry-run exposes effective choices without pretending missing models are ready', async t => {
  const {dir, recipePath, options} = await fixture(t);
  const r = structuredClone(recipe);
  r.narrationProfile = {preset: 'documentary', speaker: 'kokoro-zh-058'};
  delete r.scenes[0].speed; delete r.scenes[0].offsetSeconds; delete r.scenes[0].tailSeconds;
  await writeFile(recipePath, JSON.stringify(r));
  const before = (await readdir(dir, {recursive: true})).sort();
  const {stdout} = await exec(process.execPath, [cli, 'produce', recipePath, '--dry-run', '--output', options.output, '--model', path.join(dir, 'absent')], {timeout: 15000});
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.localSpeech.available, false);
  assert.equal(result.measuredDurationSeconds, null);
  assert.equal(result.localSpeech.models[0].modelId, 'kokoro');
  assert.equal(result.localSpeech.scenes[0].speaker, 'kokoro-zh-058');
  assert.equal(result.localSpeech.scenes[0].speed, 0.92);
  assert(result.localSpeech.missing.some(file => path.basename(file) === 'voices.bin'));
  assert.deepEqual((await readdir(dir, {recursive: true})).sort(), before);
});

test('voices CLI is a presence-only catalog and explicitly disclaims emotional control', async () => {
  const {stdout, stderr} = await exec(process.execPath, [cli, 'voices'], {timeout: 15000});
  const result = JSON.parse(stdout);
  assert.equal(stderr, '');
  assert.equal(result.speakers.length, 101);
  assert.equal(result.defaultSpeaker, 'melo-zh');
  assert.equal(result.capabilities.emotionalInstructions, false);
  assert.equal(result.models.find(m => m.id === 'kokoro').downloadBytes, 387441681);
  assert(result.models.every(m => m.status.check.startsWith('file-presence-only')));
  await assert.rejects(exec(process.execPath, [cli, 'voices', '--model', 'ambiguous']), error => /voices 不接受/.test(error.stdout));
});
