import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {run} from '../engine/io.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sample = JSON.parse(await readFile(path.join(root, 'examples/moon.json'), 'utf8'));
const cannon = JSON.parse(await readFile(path.join(root, 'examples/cannon.json'), 'utf8'));
const diagram = JSON.parse(await readFile(path.join(root, 'examples/web-request.json'), 'utf8'));
const measurement = JSON.parse(await readFile(path.join(root, 'examples/standard-measure.json'), 'utf8'));
const cases = path.join(root, '.cache', 'smoke-specs');
await mkdir(cases, {recursive: true});
for (const [id, edit] of [
  ['cannon-long-caption', p => {
    Object.assign(p, structuredClone(cannon));
    p.id = 'cannon-long-caption';
    p.voice.mode = 'none';
    p.subtitles.fontSize = 40;
    p.scenes[0].narration.forEach(cue => {cue.text = '这是检验连续实验长字幕排版边界的文本。'.repeat(3).slice(0, 44);});
  }],
  ...['blueprint', 'cut-paper'].flatMap(treatment => [false, true].map(portrait => [
    `diagram-${treatment}-${portrait ? 'portrait' : 'landscape'}`,
    p => {
      Object.assign(p, structuredClone(diagram));
      p.id = `diagram-${treatment}-${portrait ? 'portrait' : 'landscape'}`;
      p.voice.mode = 'none';
      p.width = portrait ? 720 : 1280;
      p.height = portrait ? 1280 : 720;
      p.style.preset = treatment === 'cut-paper' ? 'paper' : 'midnight';
      p.scenes[0].visual.treatment = treatment;
      p.scenes[0].narration.forEach(cue => {cue.text = '这是检验流程图字幕安全区边界的文本。'.repeat(3).slice(0, 44);});
    },
  ])),
  ...[false, true].flatMap(portrait => [false, true].map(dense => [
    `measurement-${portrait ? 'portrait' : 'landscape'}-${dense ? 'dense' : 'standard'}`,
    p => {
      Object.assign(p, structuredClone(measurement));
      p.id = `measurement-${portrait ? 'portrait' : 'landscape'}-${dense ? 'dense' : 'standard'}`;
      p.voice.mode = 'none';
      p.width = portrait ? 720 : 1280;
      p.height = portrait ? 1280 : 720;
      const scene = p.scenes[0];
      scene.visual.events[1].atSeconds = 10;
      scene.visual.events[2].atSeconds = 13;
      if (dense) {
        p.subtitles.fontSize = 52;
        scene.heading = '这是用于检验量尺对照长标题边界的文字'.repeat(2).slice(0, 32);
        scene.eyebrow = '历史事实与假设演示分别标明'.repeat(4).slice(0, 40);
        scene.caveat = '这是检验量尺说明安全区的较长边界文本。'.repeat(8).slice(0, 120);
        scene.narration.forEach(cue => {cue.text = '这是检验连续测量字幕排版边界的文本。'.repeat(3).slice(0, 44);});
        Object.assign(scene.visual, {objectLabel: '同一个始终不变的测量物体', unitLabel: '示意单位', standardUnitLength: 1});
        scene.visual.rulers = [{label: '第一把不同单位的量尺', unitLength: 1}, {label: '第二把不同单位的量尺', unitLength: 2}];
      }
    },
  ])),
  ['portrait-paper', p => {p.width = 720; p.height = 1280; p.style.preset = 'paper'; p.scenes = [p.scenes.at(-1)];}],
  ['editorial-orbit', p => {p.style.preset = 'editorial'; p.scenes = [p.scenes[3]]; p.subtitles.enabled = false;}],
  ['dense-captions', p => {
    p.width = 720; p.height = 1280; p.scenes = [p.scenes[3]];
    p.scenes[0].durationSeconds = 2;
    p.scenes[0].narration = Array.from({length: 8}, () => ({text: '短镜头字幕'}));
  }],
  ['long-copy', p => {
    p.scenes = [p.scenes[1]];
    p.scenes[0].heading = '这是用于检验文字排版边界的最长标题文字测试';
    p.scenes[0].description = '这里是布局检查用的长说明文本。'.repeat(6);
    p.scenes[0].narration = [{text: '这是用于验证较长字幕不会与画面的示意说明发生重叠的排版检查文本。'}];
    p.subtitles.fontSize = 40;
  }],
]) {
  const project = structuredClone(sample);
  project.id = id;
  project.voice.mode = 'none';
  edit(project);
  project.targetDurationSeconds = project.scenes.reduce((n, s) => n + s.durationSeconds, 0);
  const spec = path.join(cases, `${id}.json`);
  await writeFile(spec, JSON.stringify(project, null, 2));
  const result = await run(process.execPath, [path.join(root, 'engine/cli.mjs'), 'render', spec, '--stills-only', '--quality', 'preview'], {cwd: path.dirname(root)});
  process.stdout.write(`${result}\n`);
}
