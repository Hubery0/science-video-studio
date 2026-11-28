import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

import {projectSchema} from '../engine/schema.mjs';
import {buildShotList, writeShotList, verifyShotAssets, preflightGeneratedAssets, shotListSchema, stylePrefix} from '../engine/genvideo.mjs';
import {buildDelivery, titleCandidates, hashtags, coverSpec, auditDelivery, deliverySchema} from '../engine/deliver.mjs';
import {expandVariants, materializeVariants, inspectVariants, contentHash, variantAxesSchema} from '../engine/variants.mjs';
import {analyzeReference, deriveStyle, fingerprintSchema} from '../engine/reference.mjs';
import {getStylePack, STYLE_IDS, STYLE_PACKS} from '../styles/packs.mjs';
import {SAFE_AREA} from '../engine/safe_area.mjs';
import {parseJson, mp4Info} from '../engine/io.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const examplePath = name => path.join(root, '..', 'examples', name);
const loadExample = async (name = 'douyin-sky.json') => JSON.parse(await readFile(examplePath(name), 'utf8'));

const tempDir = async label => {
  const directory = path.join(os.tmpdir(), `svs-${label}-${process.pid}-${Date.now()}`);
  await mkdir(directory, {recursive: true});
  return directory;
};

test('parseJson 容忍 Windows 常见的 UTF-8 BOM', () => {
  assert.deepEqual(parseJson('\uFEFF{"a":1}'), {a: 1});
  assert.deepEqual(parseJson('{"a":1}'), {a: 1});
  assert.throws(() => parseJson('nope'), SyntaxError);
});

test('mp4Info 对非 MP4 文件返回 null 而不是猜时长', async () => {
  const directory = await tempDir('mp4');
  const file = path.join(directory, 'fake.mp4');
  await writeFile(file, Buffer.from('not an mp4 at all'));
  assert.equal(await mp4Info(file), null);
  await rm(directory, {recursive: true, force: true});
});

test('mp4Info 从合成的 moov 里正确读出时长与宽高', async () => {
  const directory = await tempDir('mp4-synth');
  const file = path.join(directory, 'synth.mp4');
  const buffer = Buffer.alloc(512);
  // ftyp 占位
  buffer.write('ftyp', 0, 'ascii');
  // mvhd v0: tag(4) versionFlags(4) creation(4) mod(4) timescale(4) duration(4)
  const mvhd = 32;
  buffer.write('mvhd', mvhd, 'ascii');
  buffer.writeUInt32BE(0, mvhd + 4);          // version 0 + flags
  buffer.writeUInt32BE(1000, mvhd + 16);      // timescale
  buffer.writeUInt32BE(23000, mvhd + 20);     // duration
  // tkhd v0: 宽高在 tag +80 / +84
  const tkhd = 128;
  buffer.write('tkhd', tkhd, 'ascii');
  buffer.writeUInt32BE(0, tkhd + 4);
  buffer.writeUInt32BE(540 * 65536, tkhd + 80);
  buffer.writeUInt32BE(960 * 65536, tkhd + 84);
  await writeFile(file, buffer);
  const info = await mp4Info(file);
  assert.equal(info.durationSeconds, 23);
  assert.equal(info.width, 540);
  assert.equal(info.height, 960);
  await rm(directory, {recursive: true, force: true});
});

test('AI 镜头清单只覆盖 aivideo 场景，并共享同一段风格前缀', async () => {
  const project = projectSchema.parse(await loadExample());
  project.scenes[0].visual = {type: 'aivideo', asset: 'shots/hook.mp4', prompt: '一束白光穿过大气层', fit: 'cover'};
  project.scenes[1].visual = {type: 'aivideo', asset: 'shots/claim.mp4', prompt: '', fit: 'cover'};
  const list = buildShotList(project);
  assert.equal(list.ok, true);
  assert.equal(list.count, 2);
  assert.equal(list.aspect, '9:16');
  assert.equal(list.execution, 'needs-host');
  assert.equal(list.stylePack, project.style.pack);
  for (const shot of list.shots) {
    assert.ok(shot.prompt.startsWith(list.stylePrefix), '每条镜头都要带全片统一风格前缀');
    assert.ok(shot.negativePrompt.includes('文字'));
    assert.equal(shot.aspect, '9:16');
    assert.ok(shot.output.startsWith('shots/'));
    assert.ok(Number.isInteger(shot.seed));
  }
  assert.notEqual(list.shots[0].seed, list.shots[1].seed, '不同镜头种子应不同');
  assert.equal(shotListSchema.safeParse(list).success, true);
});

test('shots 清单可通过 include 把非 aivideo 场景纳入生成范围', async () => {
  const project = projectSchema.parse(await loadExample());
  const list = buildShotList(project, {include: ['hook']});
  assert.equal(list.count, 1);
  assert.equal(list.shots[0].sceneId, 'hook');
});

test('风格前缀包含配色、材质、镜头与留白四项', () => {
  const prefix = stylePrefix(getStylePack('ink-wash'));
  assert.match(prefix, /色彩：/);
  assert.match(prefix, /材质：/);
  assert.match(prefix, /镜头：/);
  assert.match(prefix, /构图留白：/);
});

test('镜头清单落盘后与内存结果一致', async () => {
  const directory = await tempDir('shots');
  const project = projectSchema.parse(await loadExample());
  project.scenes[0].visual = {type: 'aivideo', asset: 'shots/hook.mp4', prompt: 'x', fit: 'cover'};
  const written = await writeShotList(project, directory);
  const back = JSON.parse(await readFile(written.file, 'utf8'));
  assert.equal(back.count, 1);
  assert.equal(shotListSchema.safeParse(back).success, true);
  await rm(directory, {recursive: true, force: true});
});

test('素材缺失时报 missing，且预检直接阻止渲染', async () => {
  const directory = await tempDir('assets');
  const project = projectSchema.parse(await loadExample());
  project.scenes[0].visual = {type: 'aivideo', asset: 'shots/hook.mp4', prompt: 'x', fit: 'cover'};
  const report = await verifyShotAssets(project, directory);
  assert.equal(report.ok, false);
  assert.deepEqual(report.missing, ['shots/hook.mp4']);
  await assert.rejects(() => preflightGeneratedAssets(project, directory), /AI 镜头素材缺失/);
  await rm(directory, {recursive: true, force: true});
});

test('素材存在且时长在容差内时预检通过', async () => {
  const directory = await tempDir('assets-ok');
  const project = projectSchema.parse(await loadExample());
  project.scenes[0].visual = {type: 'aivideo', asset: 'shots/hook.mp4', prompt: 'x', fit: 'cover'};
  await mkdir(path.join(directory, 'shots'), {recursive: true});
  await writeFile(path.join(directory, 'shots', 'hook.mp4'), Buffer.from('stub'));
  const report = await verifyShotAssets(project, directory, {durationOf: async () => project.scenes[0].durationSeconds * 1.05});
  assert.equal(report.ok, true);
  const off = await verifyShotAssets(project, directory, {durationOf: async () => project.scenes[0].durationSeconds * 2});
  assert.equal(off.ok, false);
  assert.equal(off.shots[0].status, 'duration-off');
  await rm(directory, {recursive: true, force: true});
});

test('没有 aivideo 场景时预检是空操作', async () => {
  const project = projectSchema.parse(await loadExample());
  const report = await preflightGeneratedAssets(project, os.tmpdir());
  assert.deepEqual(report, {ok: true, required: 0});
});

test('标题候选来自模式的钩子句式并做主语替换', async () => {
  const project = projectSchema.parse(await loadExample());
  const titles = titleCandidates(project);
  assert.ok(titles.length >= 2);
  assert.ok(titles.every(title => title.length <= 30));
  assert.ok(titles.some(title => title.includes('天空的蓝')), '应使用短名词短语而不是整句标题');
  assert.equal(new Set(titles).size, titles.length, '标题不应重复');
  assert.ok(titles.includes(project.title));
});

test('话题只取合法标签并去重', async () => {
  const project = projectSchema.parse(await loadExample());
  const tags = hashtags(project, getStylePack('mg-brutalist'), null);
  assert.ok(tags.length >= 1);
  assert.ok(tags.every(tag => tag.startsWith('#') && tag.length <= 14));
  assert.equal(new Set(tags).size, tags.length);
});

test('封面优先落在 hook 镜头，且帧位置在该镜头内', async () => {
  const project = projectSchema.parse(await loadExample());
  const cover = coverSpec(project);
  assert.equal(cover.sceneId, 'hook');
  assert.ok(cover.frameSeconds >= 0 && cover.frameSeconds < project.scenes[0].durationSeconds);
  assert.equal(cover.headline, project.scenes[0].heading);
});

test('竖屏体检能识别比例、字号与字幕安全区问题', async () => {
  const project = projectSchema.parse(await loadExample());
  const pack = getStylePack('mg-brutalist');
  const clean = auditDelivery(project, pack, {captionBottomRatio: SAFE_AREA.portrait.bottom});
  assert.equal(clean.ok, true);
  assert.deepEqual(clean.findings, []);

  const unsafe = auditDelivery(project, pack, {captionBottomRatio: 0.05});
  assert.equal(unsafe.ok, false);
  assert.ok(unsafe.findings.some(f => f.code === 'CAPTION_IN_UI_ZONE'));

  const landscape = auditDelivery({...project, width: 1920, height: 1080}, pack, null);
  assert.ok(landscape.findings.some(f => f.code === 'NOT_PORTRAIT'));
  assert.equal(landscape.ok, false);

  const smallCaption = auditDelivery({...project, subtitles: {...project.subtitles, fontSize: 20}}, pack, null);
  assert.ok(smallCaption.findings.some(f => f.code === 'CAPTION_TOO_SMALL'));

  const slowHook = auditDelivery({...project, scenes: [{...project.scenes[0], durationSeconds: 8}, ...project.scenes.slice(1)]}, pack, null);
  assert.ok(slowHook.findings.some(f => f.code === 'SLOW_HOOK'));
});

test('交付清单结构稳定，且明确不给传播预测', async () => {
  const project = projectSchema.parse(await loadExample());
  const directory = await tempDir('delivery');
  const delivery = await buildDelivery(project, {outputDirectory: directory});
  assert.equal(deliverySchema.safeParse(delivery).success, true);
  assert.equal(delivery.platform, 'douyin');
  assert.equal(delivery.format.portrait, true);
  assert.equal(delivery.mode.label, '爆点');
  assert.ok(delivery.manualReview.length >= 3);
  assert.ok(delivery.notProvided.some(item => item.includes('完播率')));
  const file = JSON.parse(await readFile(delivery.file, 'utf8'));
  assert.equal(file.id, project.id);
  await rm(directory, {recursive: true, force: true});
});

test('变体展开按内容指纹去重，且只改声明的轴', async () => {
  const base = projectSchema.parse(await loadExample());
  const expanded = expandVariants(base, {hooks: [base.scenes[0].heading, base.scenes[0].heading], styles: ['mg-neon']});
  assert.equal(expanded.count, 1, '完全相同的钩子应被去重');
  assert.equal(expanded.deduped, 1);
  assert.equal(expanded._projects[0].style.pack, 'mg-neon');
  assert.equal(expanded._projects[0].scenes[1].heading, base.scenes[1].heading, '未声明的镜头不能被改动');
  assert.notEqual(expanded._projects[0].id, base.id);
});

test('时长缩放后重新取整，总时长与帧数保持一致', async () => {
  const base = projectSchema.parse(await loadExample());
  const expanded = expandVariants(base, {durationScales: [0.8]});
  const variant = expanded._projects[0];
  const frames = variant.scenes.reduce((n, scene) => n + Math.round(scene.durationSeconds * variant.fps), 0);
  assert.equal(Math.round(variant.targetDurationSeconds * variant.fps), frames);
  assert.ok(variant.targetDurationSeconds < base.targetDurationSeconds);
});

test('变体上限生效并报告 capped', async () => {
  const base = projectSchema.parse(await loadExample());
  const hooks = Array.from({length: 10}, (_, i) => `钩子标题第${i}号`);
  const expanded = expandVariants(base, {hooks, styles: STYLE_IDS.slice(0, 6)}, {limit: 7});
  assert.equal(expanded.count, 7);
  assert.equal(expanded.capped, true);
  assert.equal(expanded.requested, 60);
});

test('非法轴字段被拒绝', async () => {
  const base = projectSchema.parse(await loadExample());
  assert.equal(variantAxesSchema.safeParse({styles: ['not-a-style']}).success, false);
  assert.equal(variantAxesSchema.safeParse({durationScales: [5]}).success, false);
  assert.equal(variantAxesSchema.safeParse({unknown: []}).success, false);
  assert.throws(() => expandVariants(base, {styles: ['nope']}), /style|Invalid/i);
});

test('变体落盘生成账本与批次清单，重跑复用而不重复建文件', async () => {
  const directory = await tempDir('variants');
  const result = await materializeVariants(examplePath('douyin-sky.json'), {hooks: ['标题甲', '标题乙'], styles: ['mg-neon', 'swiss-grid']}, directory);
  assert.equal(result.created, 4);
  assert.equal(result.total, 4);
  const manifest = JSON.parse(await readFile(result.manifest, 'utf8'));
  assert.equal(manifest.version, 1);
  assert.equal(manifest.jobs.length, 4);
  for (const job of manifest.jobs) {
    const spec = JSON.parse(await readFile(path.join(directory, job.spec), 'utf8'));
    projectSchema.parse(spec);
  }
  const again = await materializeVariants(examplePath('douyin-sky.json'), {hooks: ['标题甲', '标题乙'], styles: ['mg-neon', 'swiss-grid']}, directory);
  assert.equal(again.created, 0);
  assert.equal(again.reused, 4);
  const inspected = await inspectVariants(directory);
  assert.equal(inspected.ok, true);
  assert.equal(inspected.count, 4);
  assert.ok(inspected.entries.every(entry => entry.specPresent));
  await rm(directory, {recursive: true, force: true});
});

test('内容指纹忽略 id，但对文案与风格敏感', async () => {
  const base = projectSchema.parse(await loadExample());
  const renamed = {...base, id: 'another-id'};
  assert.equal(contentHash(base), contentHash(renamed));
  const restyled = {...base, style: {...base.style, pack: 'zen'}};
  assert.notEqual(contentHash(base), contentHash(restyled));
  const reworded = structuredClone(base);
  reworded.scenes[0].heading = '换个标题';
  reworded.scenes[0].emphasis = undefined;
  assert.notEqual(contentHash(base), contentHash(reworded));
});

test('参考分析对无解码能力保持诚实，不伪造抽帧结果', async () => {
  const directory = await tempDir('ref');
  const file = path.join(directory, 'clip.mp4');
  await writeFile(file, Buffer.from('stub'));
  const result = await analyzeReference(file, {title: '样片'});
  assert.equal(result.ok, true);
  assert.equal(result.capabilities.containerMetadata, false);
  assert.equal(result.capabilities.frameSampling, false);
  assert.equal(result.fingerprint.derivedFrom, 'metadata-only');
  assert.equal(result.fingerprint.observed.cutsPerMinute, null);
  assert.ok(result.nextSteps.some(step => step.includes('抽帧')));
  await rm(directory, {recursive: true, force: true});
});

test('指纹推导风格：节奏与质感参与匹配，主色覆盖配色', () => {
  const fingerprint = fingerprintSchema.parse({
    version: 1,
    source: {file: 'a.mp4', title: '快节奏样片', measured: {durationSeconds: 20, width: 1080, height: 1920}},
    observed: {
      cutsPerMinute: 26,
      captionStyle: 'boxed',
      captionPosition: 'bottom',
      dominantColors: ['#0a0a0a', '#ffffff', '#ffe600'],
      textureGuess: 'none',
      audioDensity: 'high',
    },
    derivedFrom: 'full-observation',
  });
  const derived = deriveStyle(fingerprint);
  assert.equal(derived.ok, true);
  assert.ok(STYLE_IDS.includes(derived.style.pack));
  assert.equal(derived.style.motion, 'energetic');
  assert.equal(derived.style.colors.background, '#0a0a0a');
  assert.equal(derived.style.caption.boxed, true);
  assert.ok(derived.guardrails.some(g => g.includes('不能抄')));
});

test('指纹推导对未观测字段保持沉默', () => {
  const fingerprint = fingerprintSchema.parse({version: 1, source: {file: 'b.mp4'}});
  const derived = deriveStyle(fingerprint);
  assert.equal(derived.style.motion, 'balanced');
  assert.equal(derived.style.colors, undefined, '未观测到主色时不应编造配色');
  assert.ok(derived.reasoning.some(line => line.includes('未观测')));
});

test('风格指纹 schema 拒绝非法颜色与未知枚举', () => {
  assert.equal(fingerprintSchema.safeParse({version: 1, source: {file: 'a'}, observed: {dominantColors: ['red']}}).success, false);
  assert.equal(fingerprintSchema.safeParse({version: 1, source: {file: 'a'}, observed: {captionStyle: 'shiny'}}).success, false);
});

test('safe_area 常量竖屏保留底部交互区', () => {
  assert.ok(SAFE_AREA.portrait.captionBand >= 0.2, '字幕带必须让出底部 UI 区域');
  assert.ok(SAFE_AREA.portrait.bottom >= 0.18);
  assert.ok(SAFE_AREA.landscape.captionBand < SAFE_AREA.portrait.captionBand);
});
