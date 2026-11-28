import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {illustrationFrame, illustrationSchema, validateIllustration, ILLUSTRATION_LAYER_KINDS} from '../engine/illustration.mjs';
import {projectSchema} from '../engine/schema.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const loadExample = async () => JSON.parse(await readFile(path.join(root, '..', 'examples', 'douyin-sky.json'), 'utf8'));

const sky = {kind: 'sky', top: '#000011', bottom: '#223344'};

test('插画 schema 拒绝未知图层与越界坐标', () => {
  assert.equal(illustrationSchema.safeParse({type: 'illustration', layers: [{kind: 'nope'}]}).success, false);
  assert.equal(illustrationSchema.safeParse({type: 'illustration', layers: [{kind: 'sun', x: 1.4, y: 0.2, r: 0.1, color: '#ffffff'}]}).success, false);
  assert.equal(illustrationSchema.safeParse({type: 'illustration', layers: []}).success, false);
  assert.equal(illustrationSchema.safeParse({type: 'illustration', layers: [sky]}).success, true);
});

test('图层自检覆盖所有已注册种类', () => {
  const result = validateIllustration();
  assert.equal(result.kinds, ILLUSTRATION_LAYER_KINDS.length);
  assert.ok(ILLUSTRATION_LAYER_KINDS.every(kind => typeof kind === 'string'));
});

test('viewBox 按容器宽高比生成，竖屏不会被横向裁切', () => {
  const visual = {type: 'illustration', layers: [sky]};
  const portrait = illustrationFrame(visual, {seconds: 1, durationSeconds: 2, aspect: 1920 / 1080});
  assert.equal(portrait.viewBox, '0 0 100 177.78');
  assert.ok(portrait.viewH > portrait.viewW);
  const landscape = illustrationFrame(visual, {seconds: 1, durationSeconds: 2, aspect: 1080 / 1920});
  assert.equal(landscape.viewBox, '0 0 100 56.25');
  const fallback = illustrationFrame(visual, {seconds: 1, durationSeconds: 2, aspect: Number.NaN});
  assert.ok(fallback.viewH > 0, '非法宽高比要退回 16:9 而不是产生 NaN');
});

test('坐标按 viewBox 高度映射，y=1 落在底边', () => {
  const visual = {type: 'illustration', layers: [{kind: 'sun', x: 0.5, y: 1, r: 0.05, color: '#ffffff', rise: 1}]};
  const frame = illustrationFrame(visual, {seconds: 2, durationSeconds: 2, aspect: 2});
  const sun = frame.elements.find(e => e.kind === 'sun');
  assert.ok(Math.abs(sun.y - 200) < 1e-6, `y 应映射到 viewH=200，实际 ${sun.y}`);
  assert.ok(Math.abs(sun.x - 50) < 1e-6);
});

test('同一输入产生完全相同的画面（确定性渲染）', () => {
  const visual = {type: 'illustration', layers: [sky, {kind: 'particles', count: 20, color: '#ffffff'}, {kind: 'scatter', origin: [0.5, 0.5], direction: [1, 0], color: '#00ff00', count: 12}]};
  const a = illustrationFrame(visual, {seconds: 0.7, durationSeconds: 3, seed: 42});
  const b = illustrationFrame(visual, {seconds: 0.7, durationSeconds: 3, seed: 42});
  assert.deepEqual(a.elements, b.elements);
  const c = illustrationFrame(visual, {seconds: 0.7, durationSeconds: 3, seed: 43});
  assert.notDeepEqual(a.elements, c.elements, '不同种子应产生不同分布');
});

test('光柱随时间绘制：0 秒未出，结束时画满', () => {
  const visual = {type: 'illustration', layers: [{kind: 'beam', from: [0, 0], to: [1, 1], color: '#ffffff'}]};
  const start = illustrationFrame(visual, {seconds: 0, durationSeconds: 4});
  const end = illustrationFrame(visual, {seconds: 4, durationSeconds: 4});
  const beamStart = start.elements.find(e => e.kind === 'beam');
  const beamEnd = end.elements.find(e => e.kind === 'beam');
  assert.equal(beamStart.draw, 0);
  assert.ok(beamEnd.draw > 0.99);
  assert.equal(beamStart.arrow, false, '未画满时不出箭头');
  assert.equal(beamEnd.arrow, true);
});

test('太阳随时间升起，且不超出 0..1 的透明度', () => {
  const visual = {type: 'illustration', layers: [{kind: 'sun', x: 0.5, y: 0.2, r: 0.1, color: '#ffffff', rise: 1}]};
  const early = illustrationFrame(visual, {seconds: 0, durationSeconds: 4, aspect: 1.6});
  const late = illustrationFrame(visual, {seconds: 4, durationSeconds: 4, aspect: 1.6});
  const sunEarly = early.elements.find(e => e.kind === 'sun');
  const sunLate = late.elements.find(e => e.kind === 'sun');
  assert.ok(sunEarly.y > sunLate.y, '升起意味着 y 变小');
  assert.ok(sunLate.opacity <= 1 && sunLate.opacity >= 0);
  assert.ok(Math.abs(sunLate.y - 0.2 * late.viewH) < 1e-6);
});

test('散射粒子数量与数量声明一致，且分布在原点附近', () => {
  const visual = {type: 'illustration', layers: [{kind: 'scatter', origin: [0.5, 0.5], direction: [1, 0], count: 30, spread: 0.4, color: '#00ff00'}]};
  const frame = illustrationFrame(visual, {seconds: 2, durationSeconds: 2, aspect: 2});
  const dots = frame.elements.filter(e => e.kind === 'dot');
  assert.equal(dots.length, 30);
  const centerX = 50;
  const centerY = 100;
  for (const dot of dots) {
    assert.ok(Math.abs(dot.x - centerX) < 45, '粒子不应飘出画面');
    assert.ok(Math.abs(dot.y - centerY) < 60);
    assert.ok(dot.opacity >= 0 && dot.opacity <= 1);
  }
});

test('地面高度与 viewBox 一致，环与球使用统一半径单位', () => {
  const visual = {type: 'illustration', layers: [{kind: 'ground', y: 0.7, color: '#000000'}, {kind: 'sphere', x: 0.5, y: 0.5, r: 0.2, color: '#ffffff'}, {kind: 'ring', x: 0.5, y: 0.5, r: 0.3, color: '#ffffff'}]};
  const frame = illustrationFrame(visual, {seconds: 1, durationSeconds: 2, aspect: 2});
  const ground = frame.elements.find(e => e.kind === 'ground');
  assert.ok(Math.abs(ground.y + ground.height - frame.viewH) < 1e-6);
  const sphere = frame.elements.find(e => e.kind === 'sphere');
  const ring = frame.elements.find(e => e.kind === 'ellipse');
  assert.ok(Math.abs(sphere.r - 20) < 1e-6);
  assert.ok(Math.abs(ring.r - 30) < 1e-6);
});

test('示例里的插画镜头全部通过 schema 并可解析出元素', async () => {
  const project = projectSchema.parse(await loadExample());
  const scenes = project.scenes.filter(scene => scene.visual.type === 'illustration');
  assert.ok(scenes.length >= 4, '示例应包含多个程序化插画镜头，而不是纯文字分镜');
  for (const scene of scenes) {
    const frame = illustrationFrame(scene.visual, {seconds: scene.durationSeconds * 0.62, durationSeconds: scene.durationSeconds, aspect: 1920 / 1080});
    assert.ok(frame.elements.length > 0, `${scene.id} 没有解析出任何元素`);
    for (const element of frame.elements) {
      if (element.kind === 'dot') {
        assert.ok(Number.isFinite(element.x) && Number.isFinite(element.y), `${scene.id} 粒子坐标非有限数`);
      }
    }
  }
});

test('示例不再依赖纯文字视觉类型作为主要表达', async () => {
  const project = projectSchema.parse(await loadExample());
  const counts = project.scenes.reduce((acc, scene) => {
    acc[scene.visual.type] = (acc[scene.visual.type] ?? 0) + 1;
    return acc;
  }, {});
  const visualTypes = Object.keys(counts).filter(type => type !== 'kinetic');
  assert.ok(visualTypes.length >= 1);
  assert.ok((counts.illustration ?? 0) >= 4, `插画镜头数量 ${counts.illustration}`);
  assert.ok((counts.kinetic ?? 0) <= 1, '文字动画不应成为主要视觉手段');
});
