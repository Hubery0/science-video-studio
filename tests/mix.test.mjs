import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {decodeWav, integratedLufs, truePeakDbtp, limitTruePeak, duckGain, resampleLinear, mixBuffers, applyMix, mixSchema} from '../engine/mix.mjs';
import {pcmWave} from '../engine/local_speech.mjs';
import {projectSchema, timeline} from '../engine/schema.mjs';
import {wavDuration} from '../engine/io.mjs';

const RATE = 48000;
const sine = (seconds, amp, freq = 1000, rate = RATE) => {
  const samples = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < samples.length; i++) samples[i] = amp * Math.sin(2 * Math.PI * freq * i / rate);
  return {sampleRate: rate, samples};
};
const noise = (seconds, amp, rate = RATE) => {
  let state = 42;
  const samples = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < samples.length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    samples[i] = amp * (state / 2 ** 32 * 2 - 1);
  }
  return {sampleRate: rate, samples};
};
const rmsDb = (samples, from, to, rate = RATE) => {
  let sum = 0, count = 0;
  for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) {sum += samples[i] * samples[i]; count++;}
  return 10 * Math.log10(sum / count);
};

test('K-weighted LUFS shifts exactly with gain and gates silence', () => {
  const base = sine(4, 0.1);
  const loud = integratedLufs(base.samples, RATE);
  const boosted = integratedLufs(base.samples.map(v => v * 2), RATE);
  assert.ok(Math.abs(boosted - loud - 6.0206) < 0.05, `${boosted} vs ${loud}`);
  assert.equal(integratedLufs(new Float32Array(RATE * 4), RATE), -Infinity);
  assert.equal(integratedLufs(new Float32Array(1000), RATE), -Infinity);
  const gated = new Float32Array(RATE * 6);
  gated.set(sine(4, 0.1).samples, RATE * 1);
  const withSilence = integratedLufs(gated, RATE);
  // 边缘部分块按 BS.1770 仍计入，允许小幅差异
  assert.ok(Math.abs(withSilence - loud) < 0.5, 'silence must not substantially drag integrated loudness');
  const longer = new Float32Array(RATE * 10);
  longer.set(sine(4, 0.1).samples, RATE * 1);
  assert.ok(Math.abs(integratedLufs(longer, RATE) - withSilence) < 0.01, 'appending gated silence must not change loudness');
});

test('normalization reaches target LUFS without touching geometry', () => {
  const result = mixBuffers({narration: sine(4, 0.05), narrationOffsetSeconds: 0, bgm: null, bgmOffsetSeconds: 0, durationSeconds: 4, windows: [], settings: mixSchema.parse({})});
  assert.ok(Math.abs(result.report.outputLufs - -16) < 0.35, String(result.report.outputLufs));
  assert.equal(result.report.limiterReductionDb, 0);
  assert.equal(wavDuration(result.wav), 4);
});

test('true-peak limiter holds ceiling on hot material', () => {
  const hot = sine(3, 0.9);
  const result = mixBuffers({narration: hot, narrationOffsetSeconds: 0, bgm: null, bgmOffsetSeconds: 0, durationSeconds: 3, windows: [], settings: mixSchema.parse({targetLufs: -8, ceilingDbtp: -6})});
  assert.ok(result.report.peakDbtp <= -5.85, String(result.report.peakDbtp));
  assert.ok(result.report.limiterReductionDb > 0.5);
  const decoded = decodeWav(result.wav);
  assert.ok(truePeakDbtp(decoded.samples, decoded.sampleRate) <= -5.85);
});

test('duck envelope drops BGM under narration windows with smooth ramps', () => {
  const gain = duckGain(6, 1000, [{startSeconds: 2, endSeconds: 4}], {levelDb: -18, duckDb: -10, rampSeconds: 0.15});
  const base = 10 ** (-18 / 20), ducked = 10 ** (-28 / 20);
  assert.ok(Math.abs(gain[3000] - ducked) / ducked < 0.01);
  assert.ok(Math.abs(gain[500] - base) / base < 0.01);
  assert.ok(Math.abs(gain[5500] - base) / base < 0.01);
  assert.ok(gain[1900] > ducked && gain[1900] < base);
  assert.ok(gain[4300] > ducked && gain[4300] < base);
});

test('BGM mix ducks under cues and resamples across rates', () => {
  const narration = {sampleRate: RATE, samples: new Float32Array(RATE * 6)};
  narration.samples.set(sine(2, 0.3, 300).samples, RATE * 1);
  const result = mixBuffers({
    narration, narrationOffsetSeconds: 0,
    bgm: noise(2, 0.5, 44100), bgmOffsetSeconds: 0,
    durationSeconds: 6, windows: [{startSeconds: 4, endSeconds: 5}],
    settings: mixSchema.parse({bgm: {audio: 'bgm.wav', levelDb: -18, duckDb: -10}}),
  });
  const decoded = decodeWav(result.wav);
  const outside = rmsDb(decoded.samples, 0.2, 0.8, decoded.sampleRate);
  const inside = rmsDb(decoded.samples, 4.2, 4.8, decoded.sampleRate);
  assert.ok(Math.abs(outside - inside - 10) < 1.5, `${outside} vs ${inside}`);
  assert.equal(result.report.bgm.windows, 1);
  assert.equal(result.report.bgm.levelDb, -18);
  assert.equal(result.report.bgm.duckDb, -10);
  assert.ok(Math.abs(result.report.outputLufs - -16) < 0.5);
});

test('decodeWav reads 16/24/32-bit PCM and averages channels', () => {
  const stereo = Buffer.alloc(44 + 8);
  stereo.write('RIFF'); stereo.writeUInt32LE(36 + 8, 4); stereo.write('WAVEfmt ', 8);
  stereo.writeUInt32LE(16, 16); stereo.writeUInt16LE(1, 20); stereo.writeUInt16LE(2, 22);
  stereo.writeUInt32LE(1000, 24); stereo.writeUInt32LE(4000, 28); stereo.writeUInt16LE(4, 32); stereo.writeUInt16LE(16, 34);
  stereo.write('data', 36); stereo.writeUInt32LE(8, 40);
  stereo.writeInt16LE(16384, 44); stereo.writeInt16LE(-16384, 46);
  stereo.writeInt16LE(32767, 48); stereo.writeInt16LE(32767, 50);
  const decoded = decodeWav(stereo);
  assert.equal(decoded.sampleRate, 1000);
  assert.equal(decoded.samples.length, 2);
  assert.equal(decoded.samples[0], 0);
  assert.ok(Math.abs(decoded.samples[1] - 32767 / 32768) < 1e-4);
  const wav24 = Buffer.alloc(44 + 3);
  wav24.write('RIFF'); wav24.writeUInt32LE(36 + 3, 4); wav24.write('WAVEfmt ', 8);
  wav24.writeUInt32LE(16, 16); wav24.writeUInt16LE(1, 20); wav24.writeUInt16LE(1, 22);
  wav24.writeUInt32LE(1000, 24); wav24.writeUInt32LE(3000, 28); wav24.writeUInt16LE(3, 32); wav24.writeUInt16LE(24, 34);
  wav24.write('data', 36); wav24.writeUInt32LE(3, 40);
  wav24[44] = 0; wav24[45] = 0; wav24[46] = 64;
  assert.ok(Math.abs(decodeWav(wav24).samples[0] - 0.5) < 1e-6);
});

test('resampleLinear preserves length ratio and endpoints', () => {
  const source = new Float32Array([0, 1, 0, -1]);
  const up = resampleLinear(source, 100, 200);
  assert.equal(up.length, 8);
  assert.equal(up[0], 0);
  assert.ok(Math.abs(up[2] - 1) < 1e-6);
  assert.equal(resampleLinear(source, 100, 100), source);
});

test('project schema accepts mix and rejects meaningless or out-of-range settings', async () => {
  const example = JSON.parse(await readFile(new URL('../examples/cannon.json', import.meta.url), 'utf8'));
  const withMix = structuredClone(example);
  withMix.mix = {targetLufs: -18, bgm: {audio: 'bgm.wav', levelDb: -20, duckDb: -8}};
  const parsed = projectSchema.parse(withMix);
  assert.equal(parsed.mix.targetLufs, -18);
  assert.equal(parsed.mix.ceilingDbtp, -1);
  assert.throws(() => projectSchema.parse({...withMix, mix: {targetLufs: -2}}), /targetLufs/);
  const silent = structuredClone(withMix);
  silent.voice = {mode: 'none'};
  silent.mix = {targetLufs: -16};
  assert.throws(() => projectSchema.parse(silent), /混音没有输入/);
});

test('applyMix writes cached mixed track spanning the scene when BGM present', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'svs-mix-'));
  const assetsDir = path.join(directory, 'assets');
  await mkdir(path.join(assetsDir, 'audio'), {recursive: true});
  const narration = sine(3, 0.08, 500);
  await writeFile(path.join(assetsDir, 'audio', 'scene-continuous.wav'), pcmWave(narration.samples, narration.sampleRate));
  await writeFile(path.join(directory, 'bgm.wav'), pcmWave(noise(2, 0.4, 44100).samples, 44100));
  const example = JSON.parse(await readFile(new URL('../examples/cannon.json', import.meta.url), 'utf8'));
  const project = projectSchema.parse({...example, mix: {bgm: {audio: 'bgm.wav'}}});
  const scenes = timeline(project);
  const scene = scenes[0];
  const cues = project.scenes[0].narration.map((cue, i) => ({text: cue.text, start: Math.round((0.2 + i * 1.2) * project.fps), durationInFrames: Math.round(1.1 * project.fps)}));
  const assets = {[scene.id]: {cues, narration: {asset: 'audio/scene-continuous.wav', start: Math.round(0.2 * project.fps), durationInFrames: Math.ceil(3 * project.fps)}}};
  const specPath = path.join(directory, 'project.spec.json');
  await writeFile(specPath, JSON.stringify(project));
  const reports = await applyMix({project, specPath, scenes, assets, assetsDir, cache: path.join(directory, 'cache')});
  assert.equal(reports.length, 1);
  assert.ok(Math.abs(reports[0].outputLufs - -16) < 0.5);
  const mixed = decodeWav(await readFile(path.join(assetsDir, 'audio', `${scene.id}-mixed.wav`)));
  assert.ok(Math.abs(mixed.samples.length / mixed.sampleRate - scene.durationInFrames / project.fps) < 0.02);
  assert.equal(assets[scene.id].narration.start, 0);
  assert.equal(assets[scene.id].narration.durationInFrames, scene.durationInFrames);
  assert.ok(assets[scene.id].cues.every(cue => !cue.asset && !cue.file));
  const again = await applyMix({project, specPath, scenes, assets: {[scene.id]: {cues, narration: {asset: 'audio/scene-continuous.wav', start: Math.round(0.2 * project.fps), durationInFrames: Math.ceil(3 * project.fps)}}}, assetsDir, cache: path.join(directory, 'cache')});
  assert.equal(again[0].cached, true);
});

test('limiter never exceeds ceiling on interleaved transients', () => {
  const samples = new Float32Array(RATE);
  for (let i = 0; i < 20; i++) samples[Math.round(i * 0.05 * RATE)] = 0.99;
  const limited = limitTruePeak(samples, RATE, -3);
  assert.ok(truePeakDbtp(limited.samples, RATE) <= -2.85);
});