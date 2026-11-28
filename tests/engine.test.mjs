import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectSchema, timeline, alignCues, alignTrackCues, resolveTheme} from '../engine/schema.mjs';
import {wavDuration, srtTime, hash} from '../engine/io.mjs';
import {orbitVectors} from '../video/physics.mjs';
import {measuredCues, pcmWave} from '../engine/local_speech.mjs';

const example = JSON.parse(await readFile(new URL('../examples/moon.json', import.meta.url), 'utf8'));
const change = edit => {const copy = structuredClone(example); edit(copy); return copy;};

test('local neural captions use actual sample counts and reject mismatched batches', () => {
  const text = '同一高度，横着发射。速度小，很快落地。继续绕行。';
  const cues = measuredCues(text, [200, 350, 150], 100, 700);
  assert.deepEqual(cues, [
    {text: '同一高度，横着发射。', startSeconds: 0, endSeconds: 2},
    {text: '速度小，很快落地。', startSeconds: 2, endSeconds: 5.5},
    {text: '继续绕行。', startSeconds: 5.5, endSeconds: 7},
  ]);
  assert.throws(() => measuredCues(text, [200, 350], 100, 550), /不一致/);
  assert.throws(() => measuredCues(text, [200, 350, 150], 100, 701), /不一致/);
  assert.throws(() => measuredCues(text, [200, 350, 0], 100, 550), /不一致/);
});

test('neural floating samples become valid unclipped-duration PCM WAV', () => {
  const wav = pcmWave(new Float32Array([-1, 0, 1, 0.5]), 4);
  assert.equal(wavDuration(wav), 1);
  assert.equal(wav.readInt16LE(44), -32768);
  assert.equal(wav.readInt16LE(48), 32767);
  assert.throws(() => pcmWave(new Float32Array([NaN]), 44100), /无效采样/);
});

test('sample is exactly 42 seconds with contiguous scenes', () => {
  const p = projectSchema.parse(example);
  const scenes = timeline(p);
  assert.equal(scenes.at(-1).start + scenes.at(-1).durationInFrames, 1008);
  scenes.slice(1).forEach((s, i) => assert.equal(s.start, scenes[i].start + scenes[i].durationInFrames));
});
test('reject changed duration, unknown fields and unresolved sources', () => {
  assert.throws(() => projectSchema.parse(change(p => p.targetDurationSeconds++)));
  assert.throws(() => projectSchema.parse(change(p => p.fakeProvider = true)));
  assert.throws(() => projectSchema.parse(change(p => p.scenes[0].sourceIds = ['invented'])));
});
test('omitted style and subtitles receive complete nested defaults', () => {
  const p = projectSchema.parse(change(p => {delete p.style; delete p.subtitles;}));
  assert.equal(p.style.preset, 'midnight');
  assert.equal(p.style.motion, 'balanced');
  assert.equal(p.subtitles.enabled, true);
  assert.equal(p.subtitles.fontSize, 28);
});
test('explicit palette overrides win over presets', () => {
  const p = projectSchema.parse(change(p => p.style = {preset: 'paper', colors: {accent: '#123456'}}));
  assert.equal(resolveTheme(p.style).accent, '#123456');
  assert.equal(resolveTheme(p.style).background, '#eee6d6');
});
test('cues stay inside each scene and never overlap', () => {
  const cues = alignCues([{text: 'a', durationSeconds: 1.14}, {text: 'b', durationSeconds: 2.31}], 24, 144);
  assert.equal(cues[0].start, 6);
  assert.ok(cues[1].start >= cues[0].start + cues[0].durationInFrames);
  assert.ok(cues[1].start + cues[1].durationInFrames <= 138);
});
test('short phrases do not acquire unnatural multi-second gaps', () => {
  const cues = alignCues([{text: 'a', durationSeconds: 1}, {text: 'b', durationSeconds: 1}], 24, 240);
  assert.ok(cues[1].start - cues[0].start - cues[0].durationInFrames <= 9);
});
test('dense silent cues can use exact integer frames', () => {
  const cues = Array.from({length: 8}, (_, i) => ({text: '字幕', durationSeconds: 0, durationInFrames: i < 4 ? 5 : 4}));
  const aligned = alignCues(cues, 24, 48);
  assert.equal(aligned.at(-1).start + aligned.at(-1).durationInFrames, 42);
});
test('unsupported near-square layouts fail clearly', () => {
  assert.throws(() => projectSchema.parse(change(p => {p.width = 720; p.height = 800;})), /16:9/);
});
test('overlong narration fails instead of truncating', () => {
  assert.throws(() => alignCues([{text: 'a', durationSeconds: 7}], 24, 144), /配音超出/);
});
test('imported mode requires audio and rejects traversal', () => {
  assert.throws(() => projectSchema.parse(change(p => p.voice.mode = 'imported')));
  assert.throws(() => projectSchema.parse(change(p => p.scenes[0].narration[0].audio = '../private.wav')));
});
test('chart dimensions and duplicate scene IDs are checked', () => {
  assert.throws(() => projectSchema.parse(change(p => p.scenes[0].visual = {type: 'chart', labels: ['x'], values: [1, 2]})));
  assert.throws(() => projectSchema.parse(change(p => p.scenes[1].id = p.scenes[0].id)));
});
test('physics: velocity tangential and acceleration inward at every angle', () => {
  for (let i = 0; i < 360; i++) {
    const {position: p, velocity: v, acceleration: a} = orbitVectors(i * Math.PI / 180);
    assert.ok(Math.abs(p.x * v.x + p.y * v.y) < 1e-9);
    assert.ok(p.x * a.x + p.y * a.y < 0);
    assert.ok(Math.abs(Math.hypot(p.x, p.y) - 150) < 1e-9);
  }
});
test('SRT rounds by frames without overflowing minute boundary', () => {
  assert.equal(srtTime(24 * 60, 24), '00:01:00,000');
  assert.equal(srtTime(1, 24), '00:00:00,042');
});
test('PCM duration comes from bytes, not text estimates', () => {
  const b = Buffer.alloc(44 + 88200);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(88200, 40);
  assert.equal(wavDuration(b), 1);
  assert.throws(() => wavDuration(b.subarray(0, 60)), /不完整/);
  b.writeUInt32LE(176400, 28);
  assert.throws(() => wavDuration(b), /参数不一致/);
});
test('hash changes when render inputs change', () => {
  assert.equal(hash({a: 1}), hash({a: 1}));
  assert.notEqual(hash({a: 1}), hash({a: 2}));
});
test('generic charts do not require the physics domain', () => {
  const p = projectSchema.parse(change(p => {
    p.domain = '数学';
    p.scenes.forEach(s => {s.visual = {type: 'chart', labels: ['1²', '2²', '3²'], values: [1, 4, 9], unit: ''};});
  }));
  assert.equal(p.scenes[0].visual.type, 'chart');
});
test('continuous narration preserves timestamps and has only one audio interval', () => {
  const result = alignTrackCues([{text: '第一句', startSeconds: 0.15, endSeconds: 2.1}, {text: '第二句', startSeconds: 2.2, endSeconds: 4.3}], 30, 180, 4.7, 0.2);
  assert.equal(result.start, 6);
  assert.equal(result.durationInFrames, 141);
  assert.equal(alignTrackCues([], 25, 55, 2.2).durationInFrames, 55);
  assert.equal(result.cues[0].start, 11);
  assert.equal(result.cues[1].start, 72);
  assert.ok(result.cues.every(cue => !cue.asset));
  assert.throws(() => alignTrackCues([], 30, 120, 4.7), /超出镜头/);
  assert.throws(() => alignTrackCues([{text: 'a', startSeconds: 0, endSeconds: 4.8}], 30, 180, 4.7), /超出整段配音/);
  assert.throws(() => alignTrackCues([{text: 'a', startSeconds: 0, endSeconds: 2}, {text: 'b', startSeconds: 1.9, endSeconds: 3}], 30, 180, 4.7), /重叠/);
});
test('continuous tracks validate imported assets and ordered caption timestamps', () => {
  const p = change(p => {
    p.voice.mode = 'imported';
    p.scenes.forEach(s => {
      s.narrationTrack = {audio: 'voice.wav'};
      s.narration = [{text: '整段配音', startSeconds: 0.1, endSeconds: 3}];
    });
  });
  assert.equal(projectSchema.parse(p).scenes[0].narrationTrack.offsetSeconds, 0);
  const invalid = edit => {const copy = structuredClone(p); edit(copy); assert.throws(() => projectSchema.parse(copy));};
  invalid(p => {delete p.scenes[0].narration[0].startSeconds;});
  invalid(p => {p.scenes[0].narration[0].endSeconds = 9;});
  invalid(p => {p.scenes[0].narration[0].audio = 'another.wav';});
  invalid(p => {p.scenes[0].narrationTrack.audio = '../private.wav';});
  invalid(p => {p.voice.mode = 'sapi';});
  invalid(p => {p.scenes[0].narration.push({text: '重叠', startSeconds: 2.5, endSeconds: 4});});
});
test('cannon shots must be ordered, in-scene and on a landscape canvas', () => {
  const p = change(p => p.scenes[0].visual = {type: 'cannon', comparisonAtSeconds: 6, launches: [{atSeconds: 1, speedFraction: 0.28, label: '慢'}, {atSeconds: 3, speedFraction: 0.78, label: '较快'}, {atSeconds: 5, speedFraction: 1, label: '绕行'}]});
  assert.equal(projectSchema.parse(p).scenes[0].visual.launchRadius, 1.16);
  const invalid = edit => {const copy = structuredClone(p); edit(copy); assert.throws(() => projectSchema.parse(copy));};
  invalid(p => {p.scenes[0].visual.launches[1].atSeconds = 0.5;});
  invalid(p => {p.scenes[0].visual.launches[0].speedFraction = 0;});
  invalid(p => {p.scenes[0].visual.launches[2].speedFraction = 1.2;});
  invalid(p => {p.scenes[0].visual.launches[1].speedFraction = 0.99;});
  invalid(p => {p.scenes[0].visual.launches.pop();});
  invalid(p => {p.scenes[0].visual.comparisonAtSeconds = 8;});
  invalid(p => {p.width = 720; p.height = 1280;});
});
test('creative intent and per-cue evidence are optional but strictly validated when present', () => {
  const p = change(p => {
    p.creative = {route: 'mechanism', question: '为什么绕行？', thesis: '引力与横向运动共同形成轨道。', visualThread: '同一颗球', styleRules: ['固定颜色含义']};
    p.scenes[0].direction = {role: 'mechanism', subject: '球', action: '沿曲线运动', takeaway: '速度方向改变'};
    p.scenes[0].narration[0].evidence = {kind: 'fact', sourceIds: [p.scenes[0].sourceIds[0]]};
  });
  assert.equal(projectSchema.parse(p).creative.route, 'mechanism');
  const invalid = edit => {const copy = structuredClone(p); edit(copy); assert.throws(() => projectSchema.parse(copy));};
  invalid(p => {p.creative.styleRules = [];});
  invalid(p => {p.creative.thesis = '  ';});
  invalid(p => {p.creative.route = 'viral';});
  invalid(p => {p.scenes[0].direction.action = '';});
  invalid(p => {p.scenes[0].narration[0].evidence.sourceIds = [];});
  invalid(p => {p.scenes[0].narration[0].evidence.sourceIds = ['invented'];});
  invalid(p => {const ids = p.scenes[0].narration[0].evidence.sourceIds; ids.push(ids[0]);});
  invalid(p => {p.sources.push({id: 'other-scene-only', title: 'other', url: p.sources[0].url, supports: 'other'}); p.scenes[0].narration[0].evidence.sourceIds = ['other-scene-only'];});
  p.scenes[0].narration[0].evidence = {kind: 'question'};
  assert.deepEqual(projectSchema.parse(p).scenes[0].narration[0].evidence.sourceIds, []);
});

test('portrait and silent specifications remain valid', () => {
  const p = projectSchema.parse(change(p => {p.width = 720; p.height = 1280; p.voice.mode = 'none'; p.subtitles.enabled = false;}));
  assert.equal(p.width / p.height, 9 / 16);
});
