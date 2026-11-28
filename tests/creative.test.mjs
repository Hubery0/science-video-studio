import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {STYLE_IDS, STYLE_PACKS, getStylePack, findStyles, FONTS} from '../styles/packs.mjs';
import {validateRegistry, resolveTheme, resolveStyleId, styleOverrideSchema, styleCatalog, showStyle, TEMPO} from '../engine/styles.mjs';
import {MODES, MODE_IDS, planMode, modeCatalog, validateModes, getMode} from '../engine/modes.mjs';
import {GRAMMAR, GRAMMAR_IDS, PRIMITIVE_IDS, PRIMITIVES, validateGrammar, parseEase, cubicBezier, primitiveStyle, toCss, entranceSequence, resolveGrammar, beatPulse, ENTRANCE_ORDER} from '../engine/grammar.mjs';
import {beatGrid, snapToBeat, cueTable, impactAt} from '../engine/beats.mjs';
import {projectSchema, timeline} from '../engine/schema.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const example = async name => JSON.parse(await readFile(path.join(root, '..', 'examples', name), 'utf8'));

test('风格包注册表自检通过，且规模覆盖 30+ 风格', () => {
  const result = validateRegistry();
  assert.equal(result.count, STYLE_IDS.length);
  assert.ok(result.count >= 30, `风格包数量应 >= 30，实际 ${result.count}`);
  assert.equal(new Set(STYLE_IDS).size, STYLE_IDS.length);
  for (const id of STYLE_IDS) {
    const pack = getStylePack(id);
    assert.equal(pack.id, id);
    assert.ok(pack.palette.background.match(/^#[0-9a-fA-F]{6}$/));
    assert.ok(pack.description.length > 0);
    assert.ok(pack.useWhen.length > 0);
    assert.ok(Object.values(FONTS).includes(pack.fonts.heading));
  }
});

test('未知风格包报错并列出可用标识', () => {
  assert.throws(() => getStylePack('does-not-exist'), /未知风格包/);
});

test('风格检索按标签与关键词过滤', () => {
  const ink = findStyles({search: '水墨'});
  assert.ok(ink.length >= 1);
  assert.ok(ink.every(pack => pack.id === 'ink-wash' || pack.tags.length > 0));
  const dark = findStyles({tag: 'dark'});
  assert.ok(dark.length >= 1);
  assert.ok(dark.every(pack => pack.tags.includes('dark')));
});

test('预设别名仍然可用，且风格包优先于 preset', () => {
  assert.equal(resolveStyleId({preset: 'paper'}), 'paper');
  assert.equal(resolveStyleId({pack: 'swiss-grid', preset: 'paper'}), 'swiss-grid');
  assert.equal(resolveStyleId({}), 'midnight');
  const theme = resolveTheme({pack: 'swiss-grid', preset: 'paper'});
  assert.equal(theme.packId, 'swiss-grid');
  assert.equal(theme.background, '#ffffff');
});

test('项目级颜色覆盖只覆盖给定的键', () => {
  const base = resolveTheme({preset: 'paper'});
  const overridden = resolveTheme({preset: 'paper', colors: {accent: '#123456'}});
  assert.equal(overridden.accent, '#123456');
  assert.equal(overridden.background, base.background);
  assert.deepEqual(overridden.colors, {...base.palette, accent: '#123456'});
});

test('字体栈默认来自风格包，显式 fontFamily 才整体覆盖', () => {
  const pack = resolveTheme({pack: 'ink-wash'});
  assert.equal(pack.fonts.heading, STYLE_PACKS['ink-wash'].fonts.heading);
  const overridden = resolveTheme({pack: 'ink-wash', fontFamily: 'Georgia, serif'});
  assert.deepEqual(overridden.fonts, {heading: 'Georgia, serif', body: 'Georgia, serif', caption: 'Georgia, serif'});
});

test('风格覆盖项拒绝未知字段与非法颜色', () => {
  assert.equal(styleOverrideSchema.safeParse({pack: 'zen', unknown: 1}).success, false);
  assert.equal(styleOverrideSchema.safeParse({colors: {accent: 'red'}}).success, false);
  assert.equal(styleOverrideSchema.safeParse({texture: 'not-a-texture'}).success, false);
});

test('主题带出 tempo 派生值，并与 motion.tempo 一致', () => {
  for (const id of STYLE_IDS) {
    const theme = resolveTheme({pack: id});
    assert.deepEqual(theme.tempo, TEMPO[theme.motion.tempo]);
    assert.ok(theme.tempo.entranceFrames > 0);
  }
});

test('风格目录与详情输出可直接给 Agent 读', () => {
  const catalog = styleCatalog({});
  assert.equal(catalog.ok, true);
  assert.equal(catalog.total, STYLE_IDS.length);
  assert.equal(catalog.styles.length, STYLE_IDS.length);
  for (const item of catalog.styles) {
    assert.ok(item.id && item.label && item.useWhen);
    assert.ok(Array.isArray(item.preferredVisuals));
  }
  const detail = showStyle('cyberpunk');
  assert.equal(detail.style.id, 'cyberpunk');
});

test('叙事模式自检通过，段落配比之和为 1', () => {
  const result = validateModes();
  assert.equal(result.modes, MODE_IDS.length);
  assert.ok(MODE_IDS.length >= 6);
  for (const id of MODE_IDS) {
    const mode = MODES[id];
    const sum = mode.structure.reduce((n, section) => n + section.share, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${id} share 之和 ${sum}`);
    assert.ok(mode.hookPatterns.length > 0);
    assert.ok(mode.duration.minSeconds < mode.duration.maxSeconds);
  }
});

test('mode plan 按 share 分配帧数并保持总帧数守恒', () => {
  const plan = planMode('nocturne', {durationSeconds: 70, fps: 30});
  assert.equal(plan.mode, 'nocturne');
  assert.equal(plan.scenes.length, MODES.nocturne.structure.length);
  const total = plan.scenes.reduce((n, scene) => n + scene.targetFrames, 0);
  assert.equal(Math.round(plan.durationSeconds * 30), total);
  for (const scene of plan.scenes) {
    assert.ok(scene.targetFrames >= 60, `${scene.role} 帧数过少`);
    assert.ok(scene.allowedEvidence.length >= 1);
  }
});

test('mode plan 拒绝超出模式范围的时长与镜头数', () => {
  assert.throws(() => planMode('punch', {durationSeconds: 300}), /超出/);
  assert.throws(() => planMode('nope', {}), /未知叙事模式/);
  assert.throws(() => planMode('punch', {durationSeconds: 28, sceneCount: 99}), /镜头数/);
});

test('叙事模式目录包含所有模式的角色清单', () => {
  const catalog = modeCatalog();
  assert.equal(catalog.count, MODE_IDS.length);
  for (const item of catalog.modes) {
    assert.ok(item.roles.length >= 2);
    assert.ok(item.premise.length > 0);
  }
  assert.equal(getMode('fable').label, '寓言');
});

test('动画语法自检：每个语义都指向存在的原语', () => {
  const result = validateGrammar();
  assert.equal(result.intents, GRAMMAR_IDS.length);
  assert.equal(result.primitives, PRIMITIVE_IDS.length);
  assert.ok(GRAMMAR_IDS.length >= 9, '知识任务语义应覆盖对照/拆解/尺度/因果等');
  for (const id of GRAMMAR_IDS) {
    assert.ok(PRIMITIVE_IDS.includes(GRAMMAR[id].primitive), `${id} 指向 ${GRAMMAR[id].primitive}`);
    assert.ok(GRAMMAR[id].task.length > 0);
  }
});

test('缓动解析支持命名/阶跃/贝塞尔，未知写法直接报错', () => {
  assert.equal(parseEase('linear')(0.5), 0.5);
  assert.equal(parseEase('steps(4)')(0.5), 0.5);
  assert.equal(parseEase('steps(4)')(0.99), 0.75);
  const eased = parseEase('cubic-bezier(0.22, 1, 0.36, 1)');
  assert.ok(eased(0) === 0 && eased(1) === 1);
  assert.ok(eased(0.5) > 0.5, 'out 型缓动中点应过半');
  assert.throws(() => parseEase('bouncy'), /无法解析缓动函数/);
  assert.throws(() => parseEase('steps(0)'), /阶数/);
  assert.throws(() => parseEase('cubic-bezier(1.4, 0, 0, 1)'), /控制点/);
});

test('cubicBezier 单调递增且端点精确', () => {
  const fn = cubicBezier(0.4, 0, 0.2, 1);
  let previous = -1;
  for (let i = 0; i <= 40; i += 1) {
    const value = fn(i / 40);
    assert.ok(value >= previous - 1e-9);
    previous = value;
  }
  assert.equal(fn(0), 0);
  assert.equal(fn(1), 1);
});

test('primitiveStyle 夹紧时间且返回可用样式', () => {
  const before = primitiveStyle({primitive: 'fade-up', frame: -10, startFrame: 0, frames: 12});
  assert.equal(before.t, 0);
  assert.equal(before.opacity, 0);
  const after = primitiveStyle({primitive: 'fade-up', frame: 100, startFrame: 0, frames: 12});
  assert.equal(after.t, 1);
  assert.equal(after.opacity, 1);
  assert.equal(after.translateY, 0);
  const wipe = primitiveStyle({primitive: 'mask-wipe', frame: 9, startFrame: 0, frames: 18});
  assert.match(toCss(wipe).clipPath, /^inset\(/);
  const typed = primitiveStyle({primitive: 'typewriter', frame: 5, startFrame: 0, frames: 10});
  assert.ok(typed.reveal > 0 && typed.reveal < 1);
  assert.throws(() => primitiveStyle({primitive: 'nope'}), /未知动画原语/);
});

test('入场编排按风格包的 stagger 递增，顺序稳定', () => {
  const theme = resolveTheme({pack: 'mg-kinetic'});
  const sequence = entranceSequence(theme);
  assert.deepEqual(sequence.map(item => item.name), [...ENTRANCE_ORDER]);
  assert.equal(sequence[0].startFrame, 0);
  for (let i = 1; i < sequence.length; i += 1) {
    assert.equal(sequence[i].startFrame - sequence[i - 1].startFrame, theme.motion.staggerFrames);
  }
  assert.equal(sequence[0].primitive, theme.motion.entrance);
});

test('语义意图解析出知识任务与建议原语', () => {
  const theme = resolveTheme({pack: 'editorial'});
  const grammar = resolveGrammar('compare', theme);
  assert.equal(grammar.intent, 'compare');
  assert.ok(grammar.task.length > 0);
  assert.ok(PRIMITIVE_IDS.includes(grammar.primitive));
  assert.equal(resolveGrammar(undefined, theme), null);
  assert.throws(() => resolveGrammar('teleport', theme), /未知动画语义/);
});

test('beatPulse 在整拍处归零、半拍处最强', () => {
  assert.equal(beatPulse(0, 24), 0);
  assert.ok(beatPulse(12, 24) > 0.99);
  assert.throws(() => beatPulse(0, 0), /beatFrames/);
});

test('节拍网格按 BPM 生成拍点，downbeat 落在小节首拍', () => {
  const grid = beatGrid({fps: 30, bpm: 120, beatsPerBar: 4, durationInFrames: 240});
  assert.equal(grid.beatFrames, 15);
  assert.equal(grid.barFrames, 60);
  assert.equal(grid.beats.length, 17);
  assert.deepEqual(grid.downbeats.slice(0, 3), [0, 60, 120]);
  const slow = beatGrid({fps: 30, bpm: 60, beatsPerBar: 4, durationInFrames: 240});
  assert.equal(slow.beatFrames, 30);
  assert.throws(() => beatGrid({fps: 30, bpm: 10, durationInFrames: 100}), /bpm/);
  assert.throws(() => beatGrid({fps: 30, bpm: 120, durationInFrames: 0}), /durationInFrames/);
});

test('beatsOffset 平移整个网格但不改变拍长', () => {
  const base = beatGrid({fps: 30, bpm: 120, durationInFrames: 120});
  const shifted = beatGrid({fps: 30, bpm: 120, beatsOffset: 0.5, durationInFrames: 120});
  assert.equal(shifted.beatFrames, base.beatFrames);
  assert.equal(shifted.beats[1].frame - base.beats[1].frame, Math.round(0.5 * base.beatFrames));
});

test('snapToBeat 支持就近/向前/向后三种吸附并夹在片长内', () => {
  const grid = beatGrid({fps: 30, bpm: 120, durationInFrames: 240});
  assert.equal(snapToBeat(22, grid, 'nearest'), 15);
  assert.equal(snapToBeat(22, grid, 'floor'), 15);
  assert.equal(snapToBeat(22, grid, 'ceil'), 30);
  assert.equal(snapToBeat(-100, grid, 'nearest'), 0);
  assert.equal(snapToBeat(9999, grid, 'ceil'), 239);
  assert.throws(() => snapToBeat(10, grid, 'sideways'), /未知吸附模式/);
});

test('cueTable 把小节位置映射成帧号，越界直接报错', () => {
  const grid = beatGrid({fps: 30, bpm: 120, beatsPerBar: 4, durationInFrames: 600});
  const table = cueTable(grid, {hook: 0, body: 1, payoff: 2.5});
  assert.equal(table.frames.hook.frame, 0);
  assert.equal(table.frames.body.frame, 60);
  assert.equal(table.frames.payoff.frame, 150);
  assert.throws(() => cueTable(grid, {late: 100}), /落在片长之外/);
  assert.throws(() => cueTable(grid, {'Bad Name': 0}), /cue 名称/);
});

test('impactAt 只在冲击窗口内返回衰减包络', () => {
  assert.equal(impactAt(0, 10), null);
  assert.equal(impactAt(30, 10), null);
  const atStart = impactAt(10, 10);
  assert.ok(atStart.scale > 1);
  const later = impactAt(15, 10);
  assert.ok(Math.abs(later.scale - 1) < Math.abs(atStart.scale - 1), '冲击应随时间衰减');
  assert.equal(impactAt(12, 10, {kind: 'flash'}).flash > 0, true);
});

test('示例竖屏规格可通过 schema，并带上 new 字段的默认行为', async () => {
  const project = projectSchema.parse(await example('douyin-sky.json'));
  assert.equal(project.mode, 'punch');
  assert.equal(project.timing.bpm, 120);
  assert.equal(project.creative.subject, '天空的蓝');
  const frames = timeline(project).reduce((n, scene) => n + scene.durationInFrames, 0);
  assert.equal(frames, Math.round(project.targetDurationSeconds * project.fps));
  for (const scene of project.scenes) assert.ok(GRAMMAR_IDS.includes(scene.motion));
});

test('未声明 mode/timing 的旧规格继续可用', async () => {
  const project = projectSchema.parse(await example('moon.json'));
  assert.equal(project.mode, undefined);
  assert.equal(project.timing, undefined);
  assert.equal(resolveTheme(project.style).packId, 'midnight');
});

import {MOVES, MOVE_TO_CAMERA} from '../engine/motion_vocab.mjs';
import {CAMERA_IDS} from '../engine/grammar.mjs';

test('运镜词库与渲染器镜头表一致', () => {
  for (const move of MOVES) {
    const camera = MOVE_TO_CAMERA[move.id];
    assert.ok(camera, `运镜 ${move.id} 没有登记到 MOVE_TO_CAMERA`);
    assert.ok(CAMERA_IDS.includes(camera), `运镜 ${move.id} 映射到不存在的镜头 ${camera}`);
  }
  for (const [id, camera] of Object.entries(MOVE_TO_CAMERA)) {
    assert.ok(MOVES.some(m => m.id === id), `MOVE_TO_CAMERA 里的 ${id} 在词库中不存在`);
    assert.ok(CAMERA_IDS.includes(camera), `${id} 映射到不存在的镜头 ${camera}`);
  }
});

import {planSfx} from '../engine/mix.mjs';

test('转场音效按镜头语义自动规划', () => {
  const hit = planSfx({direction: {action: '冲击入画'}, transition: 'cut'}, {});
  assert.equal(hit[0].kind, 'hit', '冲击应配 hit');
  const whoosh = planSfx({direction: {action: '极速横摇甩镜'}, transition: 'cut'}, {});
  assert.equal(whoosh[0].kind, 'whoosh', '甩镜应配 whoosh');
  const riser = planSfx({direction: {action: '固定机位缓慢推近'}, transition: 'cut'}, {});
  assert.equal(riser[0].kind, 'riser', '推近应配 riser');
  const first = planSfx({direction: {action: '不动'}, transition: 'cut'}, {isFirst: true});
  assert.equal(first[0].kind, 'riser', '首镜应自动起势');
  const quiet = planSfx({direction: {action: '不动'}, transition: 'dissolve'}, {});
  assert.equal(quiet.length, 0, '普通镜头不应硬塞音效');
  for (const cue of [...hit, ...whoosh, ...riser, ...first]) {
    assert.equal(cue.atSeconds, 0);
    assert.ok(cue.gainDb < 0, '音效增益必须是负数，别盖过旁白');
  }
});

import {parsePrompt, makeProject} from '../engine/make.mjs';

test('自然语言可解析成风格 / 模式 / 时长', () => {
  const plan = parsePrompt('做一条 40 秒的赛博朋克视频，讲清楚短视频前三秒为什么重要');
  assert.equal(plan.seconds, 40);
  assert.equal(plan.style, 'cyberpunk');
  assert.equal(plan.mode, 'deconstruct');
  assert.match(plan.topic, /前三秒/);

  const ink = parsePrompt('来一条 60 秒的水墨国风视频，讲古诗');
  assert.equal(ink.style, 'ink-wash');
  assert.equal(ink.seconds, 60);

  const clamped = parsePrompt('做一个 5 秒的像素视频');
  assert.equal(clamped.seconds, 12, '过短的时长应被抬到 12 秒');

  const project = makeProject('做一条 30 秒的赛博视频，讲清楚原理');
  assert.ok(project.scenes.length >= 4, '镜头数不能太少');
  assert.equal(project.style.pack, 'cyberpunk');
  assert.ok(project.scenes.every(scene => scene.direction.action.length > 0), '每个镜头都要有运镜描述');
});

import {buildCatalog, filterCatalog} from '../engine/catalog.mjs';

test('能力目录可被关键词检索', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const catalog = await buildCatalog({root});
  assert.ok(catalog.styles.length >= 40, '风格包应全部出现在目录里');
  assert.ok(catalog.moves.length >= 15, '运镜条目应完整');
  assert.ok(catalog.commands.length > 0);

  const cyber = filterCatalog(catalog, '赛博');
  assert.ok(cyber.styles.some(s => s.id === 'cyberpunk'), '搜"赛博"应命中 cyberpunk');
  const ink = filterCatalog(catalog, '水墨');
  assert.ok(ink.styles.some(s => s.id === 'ink-wash'), '搜"水墨"应命中 ink-wash');
  const plate = filterCatalog(catalog, '隧');
  assert.ok(plate.plates.length >= 1, '搜"隧"应命中 3D 素材');
  for (const style of catalog.styles) {
    assert.ok(style.archetype, `${style.id} 缺少版式`);
    assert.ok(style.layoutHint, `${style.id} 缺少版式说明`);
  }
});
