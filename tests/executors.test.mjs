import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, rm, mkdtemp} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

import {projectSchema} from '../engine/schema.mjs';
import {buildShotList} from '../engine/genvideo.mjs';
import {executorSchema, describeExecutor, runShots, loadExecutor, EXECUTOR_TYPES} from '../engine/executors.mjs';
import {cameraStyle, CAMERA_IDS, CAMERA_BY_INTENT, CAMERA, validateGrammar, GRAMMAR_IDS} from '../engine/grammar.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const examplePath = path.join(root, '..', 'examples', 'douyin-sky.json');

const tempDir = async label => mkdtemp(path.join(os.tmpdir(), `svs-${label}-`));

/** 造一个含两条 aivideo 镜头的项目，用来产出真实镜头清单。 */
async function shotListFixture() {
  const raw = JSON.parse(await readFile(examplePath, 'utf8'));
  raw.scenes[0].visual = {type: 'aivideo', asset: 'shots/hook.mp4', prompt: '白光穿过大气', fit: 'cover'};
  raw.scenes[1].visual = {type: 'aivideo', asset: 'shots/claim.mp4', prompt: '短波被散射', fit: 'cover'};
  return buildShotList(projectSchema.parse(raw));
}

const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

test('执行器注册表只接受 command 与 http', () => {
  assert.deepEqual([...EXECUTOR_TYPES], ['command', 'http']);
  assert.equal(executorSchema.safeParse({type: 'command', command: 'node'}).success, true);
  assert.equal(executorSchema.safeParse({type: 'http', endpoint: 'http://127.0.0.1:1/generate'}).success, true);
  assert.equal(executorSchema.safeParse({type: 'vendor-sdk', key: 'x'}).success, false);
  assert.equal(executorSchema.safeParse({type: 'command'}).success, false);
  assert.equal(executorSchema.safeParse({type: 'http', endpoint: 'not-a-url'}).success, false);
});

test('describeExecutor 指出缺失的占位符，避免命令跑通但没写文件', () => {
  const bad = describeExecutor({type: 'command', command: 'node', args: ['gen.mjs']});
  assert.equal(bad.type, 'command');
  assert.ok(bad.warnings.some(w => w.includes('{out}')));
  assert.ok(bad.warnings.some(w => w.includes('{prompt}')));
  const good = describeExecutor({type: 'command', command: 'node', args: ['gen.mjs', '--prompt', '{prompt}', '--out', '{out}']});
  assert.deepEqual(good.warnings, []);
  assert.ok(good.placeholders.includes('{prompt}'));
  assert.ok(good.placeholders.includes('{out}'));
  const polling = describeExecutor({type: 'http', endpoint: 'http://127.0.0.1:1/g', pollUrl: 'http://127.0.0.1:1/p/{taskId}'});
  assert.equal(polling.pollConfigured, true);
  assert.deepEqual(polling.warnings, []);
});

test('command 执行器逐镜头写出文件，占位符被真实替换', async () => {
  const directory = await tempDir('cmd');
  const list = await shotListFixture();
  const exec = {
    type: 'command',
    command: process.execPath,
    args: ['-e', 'require("node:fs").writeFileSync(process.argv[1], process.argv[2])', '{out}', '{id}|{seed}|{aspect}'],
  };
  const report = await runShots(list, {executor: exec, directory});
  assert.equal(report.ok, true);
  assert.equal(report.executor, 'command');
  assert.equal(report.completed, 2);
  assert.equal(report.total, 2);
  const first = await readFile(path.join(directory, list.shots[0].output), 'utf8');
  assert.equal(first, `${list.shots[0].id}|${list.shots[0].seed}|9:16`);
  await rm(directory, {recursive: true, force: true});
});

test('command 执行器命令成功但没写文件时明确失败', async () => {
  const directory = await tempDir('cmd-nofile');
  const list = await shotListFixture();
  const report = await runShots(list, {executor: {type: 'command', command: process.execPath, args: ['-e', 'process.exit(0)']}, directory});
  assert.equal(report.ok, false);
  assert.equal(report.results[0].status, 'failed');
  assert.match(report.results[0].error, /没有写出目标文件/);
  await rm(directory, {recursive: true, force: true});
});

test('command 执行器非零退出码保留已完成结果并停止', async () => {
  const directory = await tempDir('cmd-fail');
  const list = await shotListFixture();
  const script = 'const fs=require("node:fs");const out=process.argv[1];if(process.argv[2]==="fail"){process.exit(3)}fs.writeFileSync(out,"ok")';
  const exec = {type: 'command', command: process.execPath, args: ['-e', script, '{out}', '{id}']};
  const first = await runShots(list, {executor: exec, directory, only: list.shots[0].id});
  assert.equal(first.ok, true);
  const failing = {type: 'command', command: process.execPath, args: ['-e', script, '{out}', 'fail']};
  const report = await runShots(list, {executor: failing, directory});
  assert.equal(report.ok, false);
  assert.equal(report.results[0].status, 'failed');
  assert.match(report.results[0].error, /退出码 3/);
  assert.ok(report.note.includes('只重跑'));
  await rm(directory, {recursive: true, force: true});
});

test('only 只跑指定镜头，未知镜头直接报错', async () => {
  const directory = await tempDir('cmd-only');
  const list = await shotListFixture();
  const exec = {type: 'command', command: process.execPath, args: ['-e', 'require("node:fs").writeFileSync(process.argv[1],"x")', '{out}']};
  const report = await runShots(list, {executor: exec, directory, only: list.shots[1].sceneId});
  assert.equal(report.total, 1);
  assert.equal(report.results[0].id, list.shots[1].id);
  await assert.rejects(() => runShots(list, {executor: exec, directory, only: 'nope'}), /没有镜头/);
  await rm(directory, {recursive: true, force: true});
});

test('http 执行器同步返回 output 时落地文件', async () => {
  const directory = await tempDir('http-sync');
  const stub = path.join(directory, 'result.bin');
  await writeFile(stub, Buffer.from('generated'));
  const server = createServer((request, response) => {
    response.writeHead(200, {'content-type': 'application/json'});
    response.end(JSON.stringify({output: stub}));
  });
  const port = await listen(server);
  try {
    const list = await shotListFixture();
    const report = await runShots(list, {executor: {type: 'http', endpoint: `http://127.0.0.1:${port}/generate`, outputPath: 'output'}, directory});
    assert.equal(report.ok, true);
    assert.equal(report.results[0].via, 'http-copy');
    assert.equal(await readFile(path.join(directory, list.shots[0].output), 'utf8'), 'generated');
  } finally {
    server.close();
    await rm(directory, {recursive: true, force: true});
  }
});

test('http 执行器按 taskId 轮询直到拿到 output', async () => {
  const directory = await tempDir('http-poll');
  const stub = path.join(directory, 'poller.bin');
  await writeFile(stub, Buffer.from('polled'));
  let polls = 0;
  const server = createServer((request, response) => {
    response.writeHead(200, {'content-type': 'application/json'});
    if (request.url.startsWith('/poll/')) {
      polls += 1;
      response.end(JSON.stringify(polls >= 2 ? {output: stub} : {status: 'running'}));
      return;
    }
    response.end(JSON.stringify({taskId: 'task-42'}));
  });
  const port = await listen(server);
  try {
    const list = await shotListFixture();
    const report = await runShots(list, {executor: {
      type: 'http', endpoint: `http://127.0.0.1:${port}/generate`,
      pollUrl: `http://127.0.0.1:${port}/poll/{taskId}`,
      pollIntervalMs: 200, outputPath: 'output',
    }, directory, only: list.shots[0].id});
    assert.equal(report.ok, true);
    assert.ok(polls >= 2);
    assert.equal(await readFile(path.join(directory, list.shots[0].output), 'utf8'), 'polled');
  } finally {
    server.close();
    await rm(directory, {recursive: true, force: true});
  }
});

test('http 执行器缺少密钥环境变量时拒绝执行', async () => {
  const directory = await tempDir('http-key');
  const list = await shotListFixture();
  const report = await runShots(list, {executor: {type: 'http', endpoint: 'http://127.0.0.1:9/g', apiKeyEnv: 'SVS_TEST_MISSING_KEY'}, directory});
  assert.equal(report.ok, false);
  assert.match(report.results[0].error, /缺少环境变量/);
  await rm(directory, {recursive: true, force: true});
});

test('http 执行器响应既无 output 也无 taskId 时报错而不是空转', async () => {
  const directory = await tempDir('http-bad');
  const server = createServer((request, response) => {
    response.writeHead(200, {'content-type': 'application/json'});
    response.end(JSON.stringify({status: 'ok'}));
  });
  const port = await listen(server);
  try {
    const list = await shotListFixture();
    const report = await runShots(list, {executor: {type: 'http', endpoint: `http://127.0.0.1:${port}/g`}, directory});
    assert.equal(report.ok, false);
    assert.match(report.results[0].error, /既没有/);
  } finally {
    server.close();
    await rm(directory, {recursive: true, force: true});
  }
});

test('loadExecutor 读取配置并校验', async () => {
  const directory = await tempDir('exec-config');
  const file = path.join(directory, 'executor.json');
  await writeFile(file, `\uFEFF${JSON.stringify({type: 'command', command: 'node', args: ['{out}']})}`);
  const config = await loadExecutor(file);
  assert.equal(config.type, 'command');
  await writeFile(path.join(directory, 'bad.json'), JSON.stringify({type: 'nope'}));
  await assert.rejects(() => loadExecutor(path.join(directory, 'bad.json')));
  await rm(directory, {recursive: true, force: true});
});

test('镜头运动注册表自检通过，每个语义都有对应用法', () => {
  const result = validateGrammar();
  assert.equal(result.cameras, CAMERA_IDS.length);
  assert.ok(CAMERA_IDS.length >= 6);
  for (const intent of GRAMMAR_IDS) {
    assert.ok(CAMERA_BY_INTENT[intent], `${intent} 缺少镜头运动映射`);
    assert.ok(CAMERA[CAMERA_BY_INTENT[intent]]);
  }
});

test('cameraStyle 在 0/1 端点表现正确，幅度受 drift 控制', () => {
  const start = cameraStyle({kind: 'push-in', progress: 0, amplitude: 1});
  const end = cameraStyle({kind: 'push-in', progress: 1, amplitude: 1});
  assert.equal(start.scale, 1);
  assert.ok(end.scale > start.scale);
  const still = cameraStyle({kind: 'push-in', progress: 1, amplitude: 0});
  assert.equal(still.scale, 1, 'drift 为 0 时必须完全静止');
  const clamped = cameraStyle({kind: 'pan-left', progress: 2, amplitude: 5});
  assert.equal(clamped.progress, 1);
  assert.equal(clamped.amplitude, 1);
});

test('cameraStyle 由语义推导运动，未知语义或运动报错', () => {
  assert.equal(cameraStyle({intent: 'reveal', progress: 0.5}).kind, 'push-in');
  assert.equal(cameraStyle({intent: 'data', progress: 0.5}).kind, 'none');
  assert.equal(cameraStyle({intent: 'data', progress: 0.5}).transform, 'translate3d(0.00px, 0.00px, 0) scale(1.0000)');
  assert.equal(cameraStyle({progress: 0.5}).kind, 'none');
  assert.throws(() => cameraStyle({kind: 'zoomies', progress: 0}), /未知镜头运动/);
  assert.throws(() => cameraStyle({intent: 'teleport', progress: 0}), /未知动效语义/);
});

test('pan 在两端对称，pulse 在整段内小幅摆动', () => {
  const left = cameraStyle({kind: 'pan-left', progress: 0, amplitude: 1});
  const right = cameraStyle({kind: 'pan-left', progress: 1, amplitude: 1});
  assert.ok(left.translateX > 0 && right.translateX < 0);
  assert.ok(Math.abs(left.translateX + right.translateX) < 1e-9);
  const pulse = Array.from({length: 9}, (_, i) => cameraStyle({kind: 'pulse', progress: i / 8, amplitude: 1}).scale);
  assert.ok(Math.max(...pulse) > 1 && Math.min(...pulse) < 1);
  assert.ok(Math.max(...pulse) - Math.min(...pulse) < 0.05, 'pulse 幅度要克制');
});
