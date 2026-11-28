import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewProject} from '../engine/review.mjs';

const makeProject = () => ({
  creative: {
    route: 'mechanism', question: '为什么绕行也是下落？', thesis: '侧向运动与引力共同形成轨道。',
    visualThread: '同一颗炮弹的轨迹', styleRules: ['速度与引力箭头保持各自颜色'],
  },
  voice: {mode: 'none'},
  sources: [{id: 'orbits', title: '轨道资料', url: 'https://source.invalid/orbits', supports: '圆轨道是持续自由落体。'}],
  scenes: [{
    id: 'orbit', durationSeconds: 42, sourceIds: ['orbits'],
    direction: {role: 'mechanism', subject: '炮弹', action: '比较不同侧向速度的轨迹', takeaway: '绕行是持续下落'},
    visual: {
      type: 'cannon', comparisonAtSeconds: 30,
      launches: [{atSeconds: 2, speedFraction: 0.28, label: '慢'}, {atSeconds: 12, speedFraction: 0.78, label: '较快'}, {atSeconds: 22, speedFraction: 1, label: '绕行'}],
    },
    narration: [
      {text: '为什么它没有落地？', evidence: {kind: 'question', sourceIds: []}},
      {text: '在圆轨道近似下，它持续向内下落。', evidence: {kind: 'fact', sourceIds: ['orbits']}},
      {text: '就像不断错过地面；这只是轨迹的类比。', evidence: {kind: 'analogy', sourceIds: ['orbits']}},
      {text: '现在比较三条轨迹。', evidence: {kind: 'transition', sourceIds: []}},
    ],
  }],
});
const codes = result => result.findings.map(finding => finding.code);
const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

test('complete declared plan passes without claiming rendered quality', () => {
  const result = reviewProject(makeProject());
  assert.equal(result.readyForProduction, true);
  assert.equal(result.scope, 'declared-plan-only');
  assert.deepEqual(result.findings, []);
  assert.deepEqual(Object.keys(result).sort(), ['findings', 'humanReview', 'readyForProduction', 'scope']);
  assert.ok(result.humanReview.some(item => /不代表成片质量通过/.test(item)));
});

test('missing creative declaration blocks readiness', () => {
  const p = makeProject();
  delete p.creative;
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, false);
  assert.deepEqual(codes(result), ['MISSING_CREATIVE']);
  assert.equal(result.findings[0].severity, 'blocker');
  assert.equal('sceneId' in result.findings[0], false);
});

test('missing direction identifies the scene and blocks readiness', () => {
  const p = makeProject();
  delete p.scenes[0].direction;
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, false);
  assert.deepEqual(codes(result), ['MISSING_DIRECTION']);
  assert.equal(result.findings[0].severity, 'blocker');
  assert.equal(result.findings[0].sceneId, 'orbit');
});

test('missing evidence identifies the cue using a zero-based index', () => {
  const p = makeProject();
  delete p.scenes[0].narration[2].evidence;
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, false);
  assert.deepEqual(codes(result), ['UNCLASSIFIED_CUE']);
  assert.equal(result.findings[0].severity, 'blocker');
  assert.equal(result.findings[0].sceneId, 'orbit');
  assert.equal(result.findings[0].cueIndex, 2);
});

test('legacy plans report all missing declarations across scenes and cues', () => {
  const p = makeProject();
  p.scenes.push({...structuredClone(p.scenes[0]), id: 'recap'});
  delete p.creative;
  p.scenes.forEach(scene => {
    delete scene.direction;
    scene.narration.forEach(cue => {delete cue.evidence;});
  });
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, false);
  assert.equal(result.findings.length, 11);
  for (const scene of p.scenes) {
    const findings = result.findings.filter(finding => finding.sceneId === scene.id);
    assert.equal(findings[0].code, 'MISSING_DIRECTION');
    assert.deepEqual(findings.slice(1).map(finding => finding.cueIndex), [0, 1, 2, 3]);
  }
});

test('steps and media warnings request review, not a quality verdict', () => {
  for (const types of [['steps'], ['media'], ['steps', 'media']]) {
    const p = makeProject();
    const scene = p.scenes[0];
    p.scenes = types.map((type, i) => ({...structuredClone(scene), id: `scene-${i}`, visual: {type}}));
    p.voice.mode = 'sapi';
    const result = reviewProject(p);
    assert.equal(result.readyForProduction, true);
    assert.equal(result.scope, 'declared-plan-only');
    assert.deepEqual(codes(result), ['SLIDESHOW_REVIEW', 'SAPI_PREVIEW_VOICE']);
    assert.ok(result.findings.every(finding => finding.severity === 'warning'));
    assert.match(result.findings[0].message, /需检查.*演示机制/);
    assert.match(result.findings[0].message, /不代表成片必然较差/);
    assert.ok(result.humanReview.some(item => /不能保证传播效果/.test(item)));
  }
});

test('slideshow warning requires every scene to use steps or media', () => {
  const p = makeProject();
  p.scenes.push({...structuredClone(p.scenes[0]), id: 'steps', visual: {type: 'steps'}});
  assert.equal(codes(reviewProject(p)).includes('SLIDESHOW_REVIEW'), false);
  p.scenes = [];
  assert.equal(codes(reviewProject(p)).includes('SLIDESHOW_REVIEW'), false);
});

test('imported per-cue audio requests listening only for scenes without a track', () => {
  const p = makeProject();
  p.voice.mode = 'imported';
  p.scenes[0].narration.forEach((cue, i) => {cue.audio = `cue-${i}.wav`;});
  const continuous = structuredClone(p.scenes[0]);
  continuous.id = 'continuous';
  continuous.narrationTrack = {audio: 'continuous.wav'};
  continuous.narration.forEach((cue, i) => {
    delete cue.audio;
    cue.startSeconds = i * 3;
    cue.endSeconds = i * 3 + 2;
  });
  p.scenes.push(continuous);
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, true);
  assert.deepEqual(codes(result), ['FRAGMENTED_NARRATION']);
  assert.equal(result.findings[0].severity, 'warning');
  assert.equal(result.findings[0].sceneId, 'orbit');
  assert.match(result.findings[0].message, /完整听审/);
  assert.match(result.findings[0].message, /不能仅凭分段认定卡顿/);
});

test('warnings cannot cancel blockers', () => {
  const p = makeProject();
  p.voice.mode = 'sapi';
  delete p.creative;
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, false);
  assert.deepEqual(codes(result), ['MISSING_CREATIVE', 'SAPI_PREVIEW_VOICE']);
});

test('source declarations do not establish current availability or factual support', () => {
  const p = makeProject();
  const declared = reviewProject(p);
  p.sources[0].url = 'https://unavailable.invalid/not-verified';
  p.sources[0].supports = '此声明是否支持旁白，仍需人工逐项核对。';
  assert.deepEqual(reviewProject(p), declared);
  assert.ok(declared.humanReview.some(item => /逐项核对来源.*具体断言.*类比边界/.test(item)));
  assert.ok(declared.humanReview.some(item => /不联网核验来源现状或内容/.test(item)));
});

test('review leaves deeply frozen input unchanged and returns independent results', () => {
  const p = makeProject();
  delete p.creative;
  p.voice.mode = 'sapi';
  const before = structuredClone(p);
  freeze(p);
  const first = reviewProject(p);
  const expected = structuredClone(first);
  first.findings[0].message = 'changed by caller';
  first.humanReview.length = 0;
  assert.deepEqual(p, before);
  assert.deepEqual(reviewProject(p), expected);
});

test('none voice does not trigger SAPI or fragmented narration warnings', () => {
  const result = reviewProject(makeProject());
  assert.equal(codes(result).includes('SAPI_PREVIEW_VOICE'), false);
  assert.equal(codes(result).includes('FRAGMENTED_NARRATION'), false);
});

test('a single continuous cannon scene does not require extra cuts', () => {
  const p = makeProject();
  p.voice.mode = 'imported';
  p.scenes[0].narrationTrack = {audio: 'whole-scene.wav'};
  const result = reviewProject(p);
  assert.equal(result.readyForProduction, true);
  assert.deepEqual(result.findings, []);
});

test('human review always requires full visual, audible and rights checks', () => {
  const result = reviewProject(makeProject());
  assert.ok(result.humanReview.some(item => /正常速度.*完整成片.*遮住字幕.*解释力/.test(item)));
  assert.ok(result.humanReview.some(item => /完整听觉验收.*不能听时.*未完成/.test(item)));
  assert.ok(result.humanReview.some(item => /素材版权.*许可.*相似性/.test(item)));
  assert.ok(result.humanReview.some(item => /结构通过.*不能保证传播效果/.test(item)));
});
