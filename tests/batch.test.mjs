import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, readFile, readdir, rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {loadBatch, executeBatch} from '../engine/batch.mjs';
import {pcmWave} from '../engine/local_speech.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../engine/cli.mjs', import.meta.url));
const sample = JSON.parse(await readFile(new URL('../examples/cannon.json', import.meta.url), 'utf8'));
const project = id => ({...structuredClone(sample), id, voice: {mode: 'none'}});
const save = (root, name, value) => writeFile(path.join(root, name), JSON.stringify(value));
async function fixture(t, projects = [project('first'), project('second')]) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'science-batch-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  for (const [index, value] of projects.entries()) await save(root, `${index}.json`, value);
  const manifest = {version: 1, jobs: projects.map((_, i) => ({spec: `${i}.json`}))};
  await save(root, 'batch.json', manifest);
  return {root, manifest, manifestPath: path.join(root, 'batch.json')};
}

test('batch preflight parses independent specs without writing or modifying them', async t => {
  const {root, manifestPath} = await fixture(t);
  const before = await readFile(path.join(root, '0.json'), 'utf8');
  const jobs = await loadBatch(manifestPath);
  assert.deepEqual(jobs.map(job => job.project.id), ['first', 'second']);
  assert.ok(jobs.every(job => job.review.readyForProduction));
  assert.equal(await readFile(path.join(root, '0.json'), 'utf8'), before);
  assert.deepEqual((await readdir(root)).sort(), ['0.json', '1.json', 'batch.json']);
});

test('batch rejects duplicate project IDs and incomplete later plans before execution', async t => {
  const {root, manifestPath} = await fixture(t, [project('same'), project('same')]);
  await assert.rejects(loadBatch(manifestPath), /ID重复/);
  const incomplete = project('second');
  delete incomplete.creative;
  await save(root, '1.json', incomplete);
  await assert.rejects(loadBatch(manifestPath), /MISSING_CREATIVE/);
});

test('batch rejects escaping paths, URLs, empty lists and unknown command fields', async t => {
  const {root, manifestPath} = await fixture(t);
  for (const manifest of [
    {version: 1, jobs: [{spec: '../secret.json'}]},
    {version: 1, jobs: [{spec: 'C:/secret.json'}]},
    {version: 1, jobs: [{spec: 'https://example.invalid/spec.json'}]},
    {version: 1, jobs: []},
    {version: 1, jobs: [{spec: '0.json', command: 'anything'}]},
    {version: 1, jobs: Array.from({length: 101}, () => ({spec: '0.json'}))},
  ]) {
    await save(root, 'batch.json', manifest);
    await assert.rejects(loadBatch(manifestPath));
  }
});

test('batch catches missing imported audio without silently muting', async t => {
  const {manifestPath} = await fixture(t, [structuredClone(sample)]);
  await assert.rejects(loadBatch(manifestPath), /ENOENT/);
});

test('batch validates measured track duration and media availability', async t => {
  const p = structuredClone(sample);
  p.scenes[0].narration = [{text: '一段配音', startSeconds: 0, endSeconds: 1, evidence: {kind: 'transition'}}];
  const {root, manifestPath} = await fixture(t, [p]);
  await writeFile(path.join(root, 'cannon-narration.wav'), pcmWave(new Float32Array(100), 100));
  assert.equal((await loadBatch(manifestPath)).length, 1);
  await writeFile(path.join(root, 'cannon-narration.wav'), pcmWave(new Float32Array(2100), 100));
  await assert.rejects(loadBatch(manifestPath), /超出镜头/);
  p.voice.mode = 'none';
  p.scenes[0].visual = {type: 'media', asset: 'missing.png', kind: 'image'};
  await save(root, '0.json', p);
  await assert.rejects(loadBatch(manifestPath), /ENOENT/);
});

test('batch rejects SAPI test voices instead of synthesizing during a series run', async t => {
  const p = project('sapi');
  p.voice.mode = 'sapi';
  delete p.scenes[0].narrationTrack;
  p.scenes[0].narration.forEach(cue => {delete cue.startSeconds; delete cue.endSeconds;});
  const {manifestPath} = await fixture(t, [p]);
  await assert.rejects(loadBatch(manifestPath), /SAPI/);
});

test('execution is sequential and preserves earlier output when a later job fails', async () => {
  const jobs = ['first', 'bad', 'untouched'].map(id => ({project: {id}}));
  const calls = [];
  const result = await executeBatch(jobs, async job => {
    calls.push(job.project.id);
    await Promise.resolve();
    if (job.project.id === 'bad') throw new Error('render failed');
    return {ok: true, phase: 'prepared', output: 'first-output'};
  });
  assert.equal(result.ok, false);
  assert.deepEqual(calls, ['first', 'bad']);
  assert.deepEqual(result.jobs.map(job => job.state), ['completed', 'failed', 'not-started']);
  assert.equal(result.jobs[0].result.output, 'first-output');
  assert.equal(result.jobs[0].result.phase, 'prepared');
  assert.equal(result.jobs[1].error, 'render failed');
});

test('successful batch keeps every execution result', async () => {
  const jobs = ['first', 'second'].map(id => ({project: {id}}));
  const result = await executeBatch(jobs, async ({project}) => ({phase: 'stills', id: project.id}));
  assert.equal(result.ok, true);
  assert.deepEqual(result.jobs.map(job => job.result.id), ['first', 'second']);
});

test('CLI dry-run writes no output and prepare-only creates separate props and receipts', async t => {
  const {root, manifestPath} = await fixture(t);
  const output = path.join(root, 'outputs');
  const dry = JSON.parse((await exec(process.execPath, [cli, 'batch', manifestPath, '--dry-run', '--output', output])).stdout);
  assert.equal(dry.phase, 'preflight');
  assert.equal(dry.rendered, false);
  assert.equal((await readdir(root)).includes('outputs'), false);
  const completed = JSON.parse((await exec(process.execPath, [cli, 'batch', manifestPath, '--prepare-only', '--output', output])).stdout);
  assert.equal(completed.ok, true);
  assert.deepEqual(completed.jobs.map(job => job.result.phase), ['prepared', 'prepared']);
  assert.notEqual(completed.jobs[0].result.output, completed.jobs[1].result.output);
  assert.deepEqual(JSON.parse(await readFile(completed.report, 'utf8')), completed);
  for (const job of completed.jobs) {
    const props = JSON.parse(await readFile(job.result.props, 'utf8'));
    assert.equal(props.project.id, job.id);
    assert.equal(props.assets.experiment.narration, undefined);
  }
});

test('render exports a portable spec that reuses copied continuous and per-cue recordings', async t => {
  for (const continuous of [true, false]) {
    const p = structuredClone(sample);
    p.scenes[0].narration = [{text: '一段配音', evidence: {kind: 'transition'}, ...(continuous ? {startSeconds: 0, endSeconds: 1} : {audio: 'cannon-narration.wav'})}];
    if (!continuous) delete p.scenes[0].narrationTrack;
    const {root} = await fixture(t, [p]);
    const wav = pcmWave(new Float32Array(100).fill(0.1), 100);
    await writeFile(path.join(root, 'cannon-narration.wav'), wav);
    const first = JSON.parse((await exec(process.execPath, [cli, 'render', path.join(root, '0.json'), '--prepare-only', '--output', path.join(root, 'first')])).stdout);
    const spec = path.join(first.output, 'project.spec.json');
    const editable = JSON.parse(await readFile(spec, 'utf8'));
    const relative = continuous ? editable.scenes[0].narrationTrack.audio : editable.scenes[0].narration[0].audio;
    assert.ok(relative.startsWith('assets/audio/'));
    assert.deepEqual(await readFile(path.join(first.output, relative)), wav);
    const second = JSON.parse((await exec(process.execPath, [cli, 'render', spec, '--prepare-only', '--output', path.join(root, 'second')])).stdout);
    assert.equal(second.phase, 'prepared');
  }
});

test('CLI distinguishes missing creative metadata from schema validity', async t => {
  const p = project('incomplete');
  delete p.creative;
  const {root} = await fixture(t, [p]);
  const spec = path.join(root, '0.json');
  assert.equal(JSON.parse((await exec(process.execPath, [cli, 'validate', spec])).stdout).ok, true);
  await assert.rejects(exec(process.execPath, [cli, 'audit', spec]), error => {
    const result = JSON.parse(error.stdout);
    assert.equal(result.scope, 'declared-plan-only');
    assert.equal(result.ok, false);
    assert.ok(result.findings.some(f => f.code === 'MISSING_CREATIVE'));
    return error.code === 1;
  });
});

test('CLI rejects hidden batch overrides and conflicting execution modes', async t => {
  const {manifestPath} = await fixture(t);
  for (const args of [
    ['batch', manifestPath, '--mute', '--dry-run'],
    ['batch', manifestPath, '--style', 'paper', '--dry-run'],
    ['batch', manifestPath, '--quality', 'unknown', '--dry-run'],
    ['batch', manifestPath, '--prepare-only', '--stills-only'],
    ['render', manifestPath, '--dry-run'],
  ]) await assert.rejects(exec(process.execPath, [cli, ...args]));
});
