import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, readFile, readdir, rm, lstat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ASSETS, MODEL, REVISION, validateUrl, validateRangeResponse, fetchRange, planRanges, verifyFile, prepareModel, prepareAssets, checkRuntime, main} from '../engine/setup_speech.mjs';
import {SPEECH_MODELS, getSpeechModel} from '../engine/speech_models.mjs';

async function temporary(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'setup-speech-test-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  return directory;
}

function specification(data) {
  return {...MODEL, size: data.length, sha256: createHash('sha256').update(data).digest('hex')};
}

function response(data, start, end, total, headers = {}) {
  return new Response(data, {status: 206, headers: {'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(end - start + 1), ...headers}});
}

async function missing(file) {
  await assert.rejects(lstat(file), {code: 'ENOENT'});
}

test('model URL, revision, bytes and digest are pinned; imports do not start downloads', () => {
  assert.equal(REVISION, 'a0d5c6a264c0ef92d70d8661d8cc502d79627cd6');
  assert.equal(MODEL.url, `https://huggingface.co/csukuangfj/vits-melo-tts-zh_en/resolve/${REVISION}/model.onnx`);
  assert.equal(MODEL.size, 170429550);
  assert.equal(MODEL.sha256, 'bf30582eb1b012250a35b1a4a80e7dfbcf8485e7bb9de0d95efbbeef0e4ad86d');
  assert.equal(ASSETS.length, 16);
  assert(ASSETS.every(asset => !asset.name.endsWith('.md') && /^[a-f0-9]{40}$/.test(asset.oid)));
});

test('URL policy rejects TLS downgrade, credentials, unknown hosts, paths and mutable revisions', () => {
  assert.equal(validateUrl(MODEL.url, true).href, MODEL.url);
  validateUrl('https://cas-bridge.xethub.hf.co/x?signature=test');
  for (const url of [MODEL.url.replace('https:', 'http:'), MODEL.url.replace(REVISION, 'main'), `${MODEL.url}#fragment`, MODEL.url.replace('huggingface.co', 'huggingface.co.evil.example'), MODEL.url.replace('https://', 'https://user:pass@'), MODEL.url.replace('model.onnx', '../other.onnx')]) assert.throws(() => validateUrl(url, true));
  assert.throws(() => validateUrl('https://example.com/model.onnx'));
});

test('strict Content-Range, total, Content-Length, status and encoding validation', () => {
  validateRangeResponse(response('abc', 2, 4, 10), 2, 4, 10);
  for (const candidate of [new Response('abc'), response('abc', 3, 5, 10), response('abc', 2, 4, 11), response('abc', 2, 4, 10, {'Content-Length': '4'}), response('abc', 2, 4, 10, {'Content-Encoding': 'gzip'}), response('abc', 2, 4, 10, {'Content-Range': 'bytes 2-4/*'})]) assert.throws(() => validateRangeResponse(candidate, 2, 4, 10));
});

test('range fetch retries boundedly, preserves Range through allowed HTTPS redirects', async () => {
  const calls = [], events = [];
  const bytes = await fetchRange(MODEL.url, 2, 4, 10, {
    attempts: 2, onProgress: event => events.push(event),
    fetchImpl: async (url, options) => {
      calls.push({url, options});
      if (calls.length === 1) throw Object.assign(new Error('offline test failure'), {code: 'ECONNRESET'});
      if (calls.length === 2) return new Response(null, {status: 302, headers: {Location: 'https://cas-bridge.xethub.hf.co/object'}});
      return response('abc', 2, 4, 10);
    },
  });
  assert.equal(bytes.toString(), 'abc');
  assert.equal(calls.length, 3);
  assert.equal(events.length, 1);
  assert(calls.every(call => call.options.headers.Range === 'bytes=2-4' && call.options.redirect === 'manual'));
  assert.equal(calls[0].options.headers['Accept-Encoding'], 'identity');
});

test('range fetch refuses redirects outside allowed hosts before making a second request', async () => {
  let requests = 0;
  await assert.rejects(fetchRange(MODEL.url, 0, 2, 10, {attempts: 1, fetchImpl: async () => {
    requests++;
    return new Response(null, {status: 302, headers: {Location: 'http://example.com/stolen'}});
  }}), /下载范围/);
  assert.equal(requests, 1);
});

test('truncated, oversized, wrong range, and ignored model Range never pass', async () => {
  for (const factory of [() => response('ab', 0, 2, 10), () => response('abcd', 0, 2, 10), () => response('abc', 1, 3, 10), () => new Response('abc')]) {
    let count = 0;
    await assert.rejects(fetchRange(MODEL.url, 0, 2, 10, {attempts: 2, fetchImpl: async () => {count++; return factory();}}));
    assert.equal(count, 2);
  }
});

test('full auxiliary response may be 200 but must have exact length', async () => {
  const asset = ASSETS.find(asset => asset.name === 'tokens.txt');
  const bytes = Buffer.alloc(asset.size);
  assert.equal((await fetchRange(asset.url, 0, asset.size - 1, asset.size, {fetchImpl: async () => new Response(bytes)})).length, asset.size);
  await assert.rejects(fetchRange(asset.url, 0, asset.size - 1, asset.size, {attempts: 1, fetchImpl: async () => new Response(bytes.subarray(1))}));
});

test('external abort stops retries without sleep', async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(fetchRange(MODEL.url, 0, 2, 10, {signal: controller.signal, fetchImpl: async () => {
    calls++;
    controller.abort(new Error('cancelled by test'));
    throw new Error('network cancelled');
  }}), /cancelled by test/);
  assert.equal(calls, 1);
});

test('range planner reuses the actual legacy prefix and four 2 MiB parts', () => {
  const parts = ['36169771-38266922', '38266923-40364074', '40364075-42461226', '42461227-44558378'].map(name => ({name, size: 2097152}));
  const ranges = planRanges(36169771, parts, MODEL.size);
  assert(ranges.slice(0, 4).every(range => range.reused));
  assert.equal(ranges[4].start, 44558379);
  assert.equal(ranges.at(-1).end, MODEL.size - 1);
  assert.equal(ranges.reduce((sum, range) => sum + range.end - range.start + 1, 36169771), MODEL.size);
  assert.deepEqual(planRanges(10, [], 10), []);
});

test('planner fills holes and refuses malformed sizes, overlaps and invalid prefixes', () => {
  assert.deepEqual(planRanges(2, [{name: '5-6', size: 2}], 10, 2).map(({start, end, reused}) => [start, end, reused]), [[2, 3, false], [4, 4, false], [5, 6, true], [7, 8, false], [9, 9, false]]);
  for (const parts of [[{name: '2-3', size: 1}], [{name: '../2-3', size: 2}], [{name: '2-4', size: 3}, {name: '4-5', size: 2}], [{name: '1-2', size: 2}], [{name: '9-10', size: 2}]]) assert.throws(() => planRanges(2, parts, 10));
  assert.throws(() => planRanges(11, [], 10));
});

test('resume downloads only missing bytes and publishes only after final SHA256', async t => {
  const directory = await temporary(t), data = Buffer.from('abcdefghijklmnop'), spec = specification(data);
  await writeFile(path.join(directory, 'model.onnx.partial'), data.subarray(0, 3));
  await mkdir(path.join(directory, 'model-parts'));
  await writeFile(path.join(directory, 'model-parts', '3-6'), data.subarray(3, 7));
  const calls = [];
  const result = await prepareModel(directory, {download: true, spec, chunkSize: 4, concurrency: 2, rangeFetcher: async (_url, start, end) => {calls.push([start, end]); return data.subarray(start, end + 1);}});
  assert.deepEqual(calls, [[7, 10], [11, 14], [15, 15]]);
  assert.equal(result.reusedBytes, 7);
  assert.equal(result.downloadedBytes, 9);
  assert.equal(result.sha256, spec.sha256);
  assert.deepEqual(await readFile(result.path), data);
  assert.equal((await readFile(path.join(directory, 'model.onnx.partial'))).length, 3);
  assert(!(await readdir(directory)).some(name => name.endsWith('.assembling')));
});

test('fresh directory can download the exact model with no prefix', async t => {
  const parent = await temporary(t), directory = path.join(parent, 'new'), data = Buffer.from('fresh model');
  const result = await prepareModel(directory, {download: true, spec: specification(data), chunkSize: 3, rangeFetcher: async (_url, start, end) => data.subarray(start, end + 1)});
  assert.equal(result.reusedBytes, 0);
  assert.deepEqual(await readFile(result.path), data);
});

test('existing valid model is verified without writes or network; invalid model is never overwritten', async t => {
  const directory = await temporary(t), data = Buffer.from('original model'), file = path.join(directory, 'model.onnx');
  await writeFile(file, data);
  const before = await lstat(file);
  const options = {download: true, spec: specification(data), rangeFetcher: () => assert.fail('must not download')};
  assert.equal((await prepareModel(directory, options)).reused, true);
  assert.equal((await lstat(file)).mtimeMs, before.mtimeMs);
  await assert.rejects(prepareModel(directory, {...options, spec: {...options.spec, sha256: '0'.repeat(64)}}), /哈希校验失败/);
  assert.deepEqual(await readFile(file), data);
  assert.deepEqual(await readdir(directory), ['model.onnx']);
});

test('wrong legacy prefix or same-length cached part fails final hash and preserves recovery data', async t => {
  for (const corrupt of ['prefix', 'part']) {
    const directory = await temporary(t), data = Buffer.from('abcdefgh');
    await writeFile(path.join(directory, 'model.onnx.partial'), Buffer.from(corrupt === 'prefix' ? 'XX' : 'ab'));
    await mkdir(path.join(directory, 'model-parts'));
    await writeFile(path.join(directory, 'model-parts', '2-7'), Buffer.from(corrupt === 'part' ? 'XXXXXX' : 'cdefgh'));
    await assert.rejects(prepareModel(directory, {download: true, spec: specification(data), rangeFetcher: () => assert.fail('must reuse parts')}), /哈希校验失败/);
    await missing(path.join(directory, 'model.onnx'));
    assert.equal((await readFile(path.join(directory, 'model.onnx.partial'))).length, 2);
    assert(!(await readdir(directory)).some(name => name.endsWith('.assembling')));
  }
});

test('network failure retains completed parts; later invocation resumes them', async t => {
  const directory = await temporary(t), data = Buffer.from('abcdefgh');
  const options = {download: true, spec: specification(data), chunkSize: 4, concurrency: 1};
  await assert.rejects(prepareModel(directory, {...options, rangeFetcher: async (_url, start, end) => {
    if (start === 4) throw new Error('simulated connection timeout');
    return data.subarray(start, end + 1);
  }}), /simulated connection timeout/);
  await missing(path.join(directory, 'model.onnx'));
  assert.deepEqual(await readdir(path.join(directory, 'model-parts')), ['0-3']);
  const result = await prepareModel(directory, {...options, rangeFetcher: async (_url, start, end) => {assert.equal(start, 4); return data.subarray(start, end + 1);}});
  assert.equal(result.reusedBytes, 4);
});

test('small file Git blob hash includes the Git header and detects corruption', async t => {
  const directory = await temporary(t), file = path.join(directory, 'asset'), data = Buffer.from('sample');
  await writeFile(file, data);
  const spec = {size: data.length, oid: createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex')};
  assert.equal((await verifyFile(file, spec)).gitBlobOid, spec.oid);
  await assert.rejects(verifyFile(file, {...spec, oid: createHash('sha1').update(data).digest('hex')}), /哈希校验失败/);
});

test('fresh auxiliary download validates pinned OID before publishing', async t => {
  const directory = await temporary(t);
  await assert.rejects(prepareAssets(directory, {download: true, rangeFetcher: async (_url, start, end) => Buffer.alloc(end - start + 1)}), /哈希校验失败/);
  await missing(path.join(directory, 'LICENSE'));
  assert.deepEqual(await readdir(directory), []);
});

test('verify-only missing data does not download or create cache directories', async t => {
  const parent = await temporary(t), directory = path.join(parent, 'absent');
  await assert.rejects(prepareModel(directory, {rangeFetcher: () => assert.fail('no network')}), /--download/);
  await assert.rejects(prepareAssets(directory, {rangeFetcher: () => assert.fail('no network')}), /--download/);
  await missing(directory);
});

test('missing runtime returns an honest local fixed-version install command without installing', async t => {
  const parent = await temporary(t), cache = path.join(parent, 'not-installed');
  const result = await checkRuntime(cache);
  assert.equal(result.ok, false);
  assert.equal(result.nativeModuleLoaded, undefined);
  assert(result.installCommand.includes(`--prefix "${cache}"`));
  assert(result.installCommand.endsWith('sherpa-onnx-node@2.0.2'));
  await missing(cache);
});

test('a package.json alone is not evidence of an installed loadable runtime', async t => {
  const cache = await temporary(t), runtime = path.join(cache, 'node_modules', 'sherpa-onnx-node');
  await mkdir(runtime, {recursive: true});
  await writeFile(path.join(runtime, 'package.json'), JSON.stringify({name: 'sherpa-onnx-node', version: '2.0.2'}));
  assert.equal((await checkRuntime(cache)).ok, false);
});

test('CLI requires explicit operation and validates finite retry/concurrency/deadline bounds', async () => {
  await assert.rejects(main([]), /--download/);
  await assert.rejects(main(['--download', '--verify-only']), /只能/);
  for (const args of [['--attempts', '0'], ['--concurrency', '9'], ['--timeout-ms', 'Infinity'], ['--max-seconds', '0']]) await assert.rejects(main(['--download', ...args]), /整数/);
  const help = await main(['--help']);
  assert.equal(help.ok, true);
  assert.equal(help.model.sha256, MODEL.sha256);
});

test('shared manifests are deeply frozen, preserve Melo aliases, and pin only required Kokoro files', () => {
  assert(Object.isFrozen(SPEECH_MODELS));
  assert.deepEqual(Object.keys(SPEECH_MODELS), ['melo', 'kokoro']);
  assert.equal(getSpeechModel(), SPEECH_MODELS.melo);
  assert.equal(SPEECH_MODELS.melo.revision, REVISION);
  assert.equal(SPEECH_MODELS.melo.weights[0], MODEL);
  assert.equal(SPEECH_MODELS.melo.assets, ASSETS);
  assert.equal(SPEECH_MODELS.melo.directory, 'vits-melo-tts-zh_en');
  assert.equal(SPEECH_MODELS.melo.family, 'vits');
  assert.equal(SPEECH_MODELS.melo.license, 'MIT');
  const kokoro = getSpeechModel('kokoro');
  assert.equal(kokoro.revision, '423bfb9ccd6a66115a76602a9630ffea265ae176');
  assert.equal(kokoro.directory, 'kokoro-multi-lang-v1_1');
  assert.equal(kokoro.family, 'kokoro');
  assert.equal(kokoro.license, 'Apache-2.0');
  assert.deepEqual(kokoro.weights.map(({name, size, sha256}) => [name, size, sha256]), [
    ['model.onnx', 325561476, '99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f'],
    ['voices.bin', 53790720, 'e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c'],
  ]);
  assert.deepEqual(kokoro.assets.map(({name, size, oid, sha256}) => [name, size, oid || sha256]), [
    ['LICENSE', 11358, 'd645695673349e3947e8e5ae42332d0ac3164cd7'],
    ['tokens.txt', 1111, '615ded432c9d405350bbbce619ee3548147f9713'],
    ['lexicon-zh.txt', 2120131, 'fea060803db3e59193987f1a3436f56917bda09f3b3595b6588e46ae60cebf93'],
    ['lexicon-us-en.txt', 5956885, '7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14'],
  ]);
  for (const [id, model] of Object.entries(SPEECH_MODELS)) {
    assert.equal(model.id, id);
    assert.equal(typeof model.label, 'string');
    assert(Object.isFrozen(model));
    for (const files of [model.weights, model.assets]) {
      assert(Object.isFrozen(files));
      for (const spec of files) {
        assert(Object.isFrozen(spec));
        assert.equal(spec.url, `https://huggingface.co/csukuangfj/${model.directory}/resolve/${model.revision}/${spec.name}`);
        assert.equal(validateUrl(spec.url, true).href, spec.url);
        assert.equal(Boolean(spec.oid), !spec.sha256);
        assert.match(spec.oid || spec.sha256, spec.oid ? /^[a-f0-9]{40}$/ : /^[a-f0-9]{64}$/);
      }
    }
  }
});

test('selectors reject unknown, empty and inherited keys; help lists model bytes and licenses offline', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('no network'));
  const parent = await temporary(t), cache = path.join(parent, 'absent');
  for (const id of ['', 'unknown', 'Melo', '../kokoro', 'constructor', 'toString', '__proto__']) {
    assert.throws(() => getSpeechModel(id), /未知语音模型/);
    await assert.rejects(main(['--help', '--model', id], {cache}), /未知语音模型/);
    await assert.rejects(main(['--verify-only', '--model', id], {cache}), /未知语音模型/);
  }
  for (const id of [null, {}, 1]) assert.throws(() => getSpeechModel(id), /未知语音模型/);
  await assert.rejects(main(['--verify-only', '--model'], {cache}));
  const defaults = await main(['--help'], {cache});
  assert.equal(defaults.modelId, 'melo');
  assert.equal(defaults.model, MODEL);
  assert(defaults.usage.includes('--model melo|kokoro'));
  const help = await main(['--help', '--model', 'kokoro'], {cache});
  assert.equal(help.modelId, 'kokoro');
  assert.equal(help.model, SPEECH_MODELS.kokoro.weights[0]);
  for (const model of help.models) {
    const pinned = getSpeechModel(model.id);
    assert.equal(model.license, pinned.license);
    assert.equal(model.weightBytes, pinned.weights.reduce((sum, spec) => sum + spec.size, 0));
    assert.equal(model.assetBytes, pinned.assets.reduce((sum, spec) => sum + spec.size, 0));
    assert.equal(model.totalBytes, model.weightBytes + model.assetBytes);
  }
  assert.equal(help.models.find(model => model.id === 'kokoro').totalBytes, 387441681);
  await missing(cache);
});

test('Kokoro ranges can exceed the old Melo bound but remain bounded by each pinned file', async () => {
  const [model, voices] = SPEECH_MODELS.kokoro.weights;
  const start = MODEL.size, end = start + 2;
  const bytes = await fetchRange(model.url, start, end, model.size, {fetchImpl: async () => response('abc', start, end, model.size)});
  assert.equal(bytes.toString(), 'abc');
  const ranges = planRanges(MODEL.size, [], model.size);
  assert.equal(ranges[0].start, MODEL.size);
  assert.equal(ranges.at(-1).end, model.size - 1);
  assert(ranges.every(range => range.end - range.start + 1 <= 2 * 1024 * 1024));
  assert.throws(() => planRanges(0, [], model.size + 1), /total/);
  for (const spec of [MODEL, model, voices, ...SPEECH_MODELS.kokoro.assets]) {
    await assert.rejects(fetchRange(spec.url, 0, 2, spec.size + 1, {fetchImpl: () => assert.fail('invalid size must not fetch')}), /total/);
  }
  await assert.rejects(fetchRange(model.url, 0, 8 * 1024 * 1024, model.size, {fetchImpl: () => assert.fail('oversized range must not fetch')}), /end/);
  assert.throws(() => validateUrl(model.url.replace(SPEECH_MODELS.kokoro.revision, 'main'), true));
  assert.throws(() => validateUrl(model.url.replace('model.onnx', 'espeak-ng-data/phondata'), true));
});

test('voices.bin is a large resumable weight, never an auxiliary HTTP 200 object', async () => {
  const voices = SPEECH_MODELS.kokoro.weights[1];
  assert(voices.size > 8 * 1024 * 1024);
  for (const total of [voices.size, 3]) {
    let calls = 0;
    await assert.rejects(fetchRange(voices.url, 0, 2, total, {attempts: 2, fetchImpl: async () => {
      calls++;
      return new Response('abc');
    }}), error => /HTTP 206/.test(error.cause?.message));
    assert.equal(calls, 2);
  }
  await assert.rejects(fetchRange(voices.url, 0, voices.size - 1, voices.size, {fetchImpl: () => assert.fail('whole voice buffer is forbidden')}), /end/);
  const start = voices.size - 3, end = voices.size - 1;
  assert.equal((await fetchRange(voices.url, start, end, voices.size, {fetchImpl: async () => response('abc', start, end, voices.size)})).toString(), 'abc');
  for (const asset of SPEECH_MODELS.kokoro.assets) {
    const bytes = Buffer.alloc(asset.size);
    assert.equal((await fetchRange(asset.url, 0, asset.size - 1, asset.size, {fetchImpl: async () => new Response(bytes)})).length, asset.size);
  }
});

test('model and voice weights reuse separate prefixes and parts without deleting recovery data', async t => {
  const directory = await temporary(t), calls = [];
  const fixtures = SPEECH_MODELS.kokoro.weights.map((pinned, index) => {
    const data = Buffer.from(index ? 'VOICE-abcdefgh' : 'MODEL-12345678');
    return {data, spec: {...pinned, size: data.length, sha256: createHash('sha256').update(data).digest('hex')}, parts: index ? 'voices.bin-parts' : 'model-parts'};
  });
  for (const {data, spec, parts} of fixtures) {
    await writeFile(path.join(directory, `${spec.name}.partial`), data.subarray(0, 2));
    await mkdir(path.join(directory, parts));
    await writeFile(path.join(directory, parts, '2-5'), data.subarray(2, 6));
    await writeFile(path.join(directory, parts, 'interrupted.tmp'), 'preserve');
  }
  for (const {data, spec, parts} of fixtures) {
    const result = await prepareModel(directory, {download: true, spec, chunkSize: 4, concurrency: 1, rangeFetcher: async (url, start, end) => {
      assert.equal(url, spec.url);
      calls.push([spec.name, start, end]);
      return data.subarray(start, end + 1);
    }});
    assert.equal(result.reusedBytes, 6);
    assert.equal(result.downloadedBytes, data.length - 6);
    assert.equal(result.sha256, spec.sha256);
    assert.deepEqual(await readFile(result.path), data);
    assert.deepEqual(await readFile(path.join(directory, `${spec.name}.partial`)), data.subarray(0, 2));
    assert.deepEqual(await readFile(path.join(directory, parts, '2-5')), data.subarray(2, 6));
    assert.equal(await readFile(path.join(directory, parts, 'interrupted.tmp'), 'utf8'), 'preserve');
    assert.equal((await prepareModel(directory, {spec, rangeFetcher: () => assert.fail('verify-only cannot fetch')})).reused, true);
  }
  assert.deepEqual(calls, [['model.onnx', 6, 9], ['model.onnx', 10, 13], ['voices.bin', 6, 9], ['voices.bin', 10, 13]]);
});

test('voice SHA256 failure never publishes or replaces files and preserves partials', async t => {
  const directory = await temporary(t), data = Buffer.from('voice');
  const spec = {...SPEECH_MODELS.kokoro.weights[1], size: data.length, sha256: createHash('sha256').update(data).digest('hex')};
  const prefix = path.join(directory, 'voices.bin.partial'), destination = path.join(directory, 'voices.bin');
  await writeFile(prefix, 'wrong');
  await assert.rejects(prepareModel(directory, {download: true, spec, rangeFetcher: () => assert.fail('complete prefix needs no fetch')}), /哈希校验失败/);
  await missing(destination);
  assert.equal(await readFile(prefix, 'utf8'), 'wrong');
  await writeFile(destination, 'wrong');
  await assert.rejects(prepareModel(directory, {download: true, spec, rangeFetcher: () => assert.fail('corrupt existing voice cannot be replaced')}), /哈希校验失败/);
  assert.equal(await readFile(destination, 'utf8'), 'wrong');
  assert(!(await readdir(directory)).some(name => name.endsWith('.assembling')));
});

test('selected assets support both SHA256 and Git blob verification offline', async t => {
  const directory = await temporary(t), data = Buffer.from('sample lexicon');
  const assets = [
    {name: 'lexicon-zh.txt', size: data.length, sha256: createHash('sha256').update(data).digest('hex'), url: SPEECH_MODELS.kokoro.assets[2].url},
    {name: 'tokens.txt', size: data.length, oid: createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex'), url: SPEECH_MODELS.kokoro.assets[1].url},
  ];
  const results = await prepareAssets(directory, {download: true, assets, rangeFetcher: async () => data});
  assert.equal(results[0].sha256, assets[0].sha256);
  assert.equal(results[1].gitBlobOid, assets[1].oid);
  assert.equal((await prepareAssets(directory, {assets, rangeFetcher: () => assert.fail('verify-only cannot fetch')})).length, 2);
  assert.deepEqual((await readdir(directory)).sort(), ['lexicon-zh.txt', 'tokens.txt']);
});

test('asset preflight checks later corruption before any missing asset can download', async t => {
  const directory = await temporary(t), assets = SPEECH_MODELS.kokoro.assets;
  const file = path.join(directory, 'tokens.txt'), corrupt = Buffer.alloc(assets[1].size);
  await writeFile(file, corrupt);
  await assert.rejects(prepareAssets(directory, {download: true, assets, rangeFetcher: () => assert.fail('preflight must precede downloads')}), /哈希校验失败/);
  assert.deepEqual(await readdir(directory), ['tokens.txt']);
  assert.deepEqual(await readFile(file), corrupt);
});

test('CLI verify-only selects and reports both weight identities without network or cache writes', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('verify-only cannot fetch'));
  const parent = await temporary(t), cache = path.join(parent, 'absent');
  for (const id of ['melo', 'kokoro']) {
    const selected = getSpeechModel(id);
    const result = await main(['--verify-only', '--model', id], {cache});
    assert.equal(result.ok, false);
    assert.equal(result.modelId, id);
    assert.equal(result.revision, selected.revision);
    assert.equal(result.license, selected.license);
    assert.equal(result.modelPath, path.join(cache, selected.directory, 'model.onnx'));
    assert.deepEqual(result.weights.map(({name, size, sha256}) => ({name, size, sha256})), selected.weights.map(({name, size, sha256}) => ({name, size, sha256})));
    assert.deepEqual(result.assets.manifest, selected.assets);
    assert.equal(result.assets.ok, false);
    assert(result.weights.every(weight => weight.verified === false));
    assert.match(result.error, /--download/);
    await missing(cache);
  }
});

test('CLI preflight finds later selected corruption even with earlier files missing, without changing partials', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('no network'));
  for (const spec of [SPEECH_MODELS.kokoro.weights[1], SPEECH_MODELS.kokoro.assets.at(-1)]) {
    const cache = await temporary(t), directory = path.join(cache, SPEECH_MODELS.kokoro.directory);
    await mkdir(directory);
    const file = path.join(directory, spec.name), partial = path.join(directory, 'model.onnx.partial');
    await writeFile(file, 'corrupt');
    await writeFile(partial, 'legacy-prefix');
    const before = await lstat(file), prefixBefore = await lstat(partial);
    const result = await main(['--verify-only', '--model', 'kokoro'], {cache});
    assert.equal(result.ok, false);
    assert.match(result.error, /大小校验失败/);
    assert(result.error.includes(spec.name));
    assert.deepEqual((await readdir(directory)).sort(), [spec.name, 'model.onnx.partial'].sort());
    assert.equal(await readFile(file, 'utf8'), 'corrupt');
    assert.equal(await readFile(partial, 'utf8'), 'legacy-prefix');
    assert.equal((await lstat(file)).mtimeMs, before.mtimeMs);
    assert.equal((await lstat(partial)).mtimeMs, prefixBefore.mtimeMs);
    await missing(path.join(cache, SPEECH_MODELS.melo.directory));
  }
});
