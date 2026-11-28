import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {createHash, randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, mkdir, readdir, readFile, writeFile, open, link, unlink} from 'node:fs/promises';

import {SPEECH_MODELS, getSpeechModel} from './speech_models.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE = path.join(root, '.cache', 'tts-local');
export const REVISION = SPEECH_MODELS.melo.revision;
export const MODEL = SPEECH_MODELS.melo.weights[0];
export const ASSETS = SPEECH_MODELS.melo.assets;
const pinnedAssets = Object.values(SPEECH_MODELS).flatMap(model => model.assets);
const pinnedFiles = Object.values(SPEECH_MODELS).flatMap(model => [...model.weights, ...model.assets]);
const maxFileBytes = Math.max(...pinnedFiles.map(file => file.size));

const redirectHosts = new Set(['huggingface.co', 'cdn-lfs.huggingface.co', 'cdn-lfs.hf.co', 'cdn-lfs-us-1.hf.co', 'cdn-lfs-eu-1.hf.co', 'cas-bridge.xethub.hf.co']);
export function validateUrl(value, initial = false) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !redirectHosts.has(url.hostname)) throw new Error('拒绝非受信 HTTPS 模型 URL');
  if (initial && !pinnedFiles.some(asset => `${url.origin}${url.pathname}` === asset.url)) throw new Error('拒绝非固定 revision 的模型 URL');
  return url;
}

export function describeError(error) {
  const messages = [];
  for (let current = error; current && messages.length < 5; current = current.cause) messages.push(`${current.code ? `${current.code}: ` : ''}${current.message || String(current)}`);
  return messages.join(' -> ');
}

function integer(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} 必须是 ${min}..${max} 的整数`);
  return value;
}

async function fileSize(file) {
  try {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`不是普通文件：${file}`);
    return stat.size;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function verifyFile(file, spec) {
  const size = await fileSize(file);
  if (size !== spec.size) throw new Error(`大小校验失败：${file}；expected=${spec.size}, actual=${size}`);
  const hash = createHash(spec.oid ? 'sha1' : 'sha256');
  if (spec.oid) hash.update(`blob ${size}\0`);
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const digest = hash.digest('hex');
  if (digest !== (spec.oid || spec.sha256)) throw new Error(`哈希校验失败，不覆盖或发布：${file}；actual=${digest}`);
  return {path: file, bytes: size, ...(spec.oid ? {gitBlobOid: digest} : {sha256: digest})};
}

export function validateRangeResponse(response, start, end, total) {
  if (response.status !== 206) throw new Error(`范围请求必须返回 HTTP 206，实际 HTTP ${response.status}`);
  const expected = `bytes ${start}-${end}/${total}`;
  if (response.headers.get('content-range') !== expected) throw new Error(`Content-Range 不匹配：expected=${expected}, actual=${response.headers.get('content-range')}`);
  const length = response.headers.get('content-length');
  if (length !== null && length !== String(end - start + 1)) throw new Error(`Content-Length 不匹配：${length}`);
  const encoding = response.headers.get('content-encoding');
  if (encoding && encoding !== 'identity') throw new Error(`拒绝压缩的范围响应：${encoding}`);
}

// Buffers one bounded range; truncated/oversized responses never become reusable parts.
export async function fetchRange(url, start, end, total, {fetchImpl = fetch, timeoutMs = 45000, attempts = 3, signal, onProgress = () => {}} = {}) {
  const initialUrl = validateUrl(url, true);
  const pinned = pinnedFiles.find(file => file.url === `${initialUrl.origin}${initialUrl.pathname}`);
  integer(total, 'total', 1, pinned.size);
  integer(start, 'start', 0, total - 1);
  integer(end, 'end', start, Math.min(total - 1, start + 8 * 1024 * 1024 - 1));
  integer(timeoutMs, 'timeoutMs', 1, 120000);
  integer(attempts, 'attempts', 1, 5);
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('必须开启 TLS 证书校验');
  for (let attempt = 1; attempt <= attempts; attempt++) {
    signal?.throwIfAborted();
    let response;
    try {
      const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
      // A per-range cache key prevents proxies from replaying another range's signed redirect.
      let current = new URL(url);
      current.searchParams.set('download', 'true');
      current.searchParams.set('range', `${start}-${end}`);
      current.searchParams.set('attempt', String(attempt));
      for (let redirects = 0; ; redirects++) {
        validateUrl(current);
        response = await fetchImpl(current.href, {redirect: 'manual', signal: requestSignal, headers: {Range: `bytes=${start}-${end}`, 'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'}});
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location || redirects >= 5) throw new Error('重定向缺少 Location 或超过 5 次');
        current = validateUrl(new URL(location, current));
      }
      // Non-LFS assets may ignore Range; accept only complete pinned small objects.
      const wholeAsset = start === 0 && end === total - 1 && pinnedAssets.includes(pinned) && pinned.size === total;
      if (response.status === 200 && wholeAsset) {
        const length = response.headers.get('content-length');
        if (length !== null && length !== String(total)) throw new Error(`辅助文件 Content-Length 不匹配：${length}`);
        const encoding = response.headers.get('content-encoding');
        if (encoding && encoding !== 'identity') throw new Error('拒绝压缩的辅助文件响应');
      } else validateRangeResponse(response, start, end, total);
      if (!response.body) throw new Error('范围响应没有正文');
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > end - start + 1) throw new Error('范围响应正文过长');
        chunks.push(Buffer.from(chunk));
      }
      if (size !== end - start + 1) throw new Error(`范围响应截断：expected=${end - start + 1}, actual=${size}`);
      return Buffer.concat(chunks, size);
    } catch (error) {
      if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
      signal?.throwIfAborted();
      if (attempt === attempts) throw new Error(`下载范围 ${start}-${end} 失败（${attempts} 次，单次超时 ${timeoutMs}ms）`, {cause: error});
      onProgress({event: 'retry', start, end, attempt, error: describeError(error)});
    }
  }
}

// Final SHA256 verification also covers every reused prefix and part.
export function planRanges(prefixSize, parts, total, chunkSize = 2 * 1024 * 1024) {
  integer(total, 'total', 1, maxFileBytes);
  integer(prefixSize, 'prefixSize', 0, total);
  integer(chunkSize, 'chunkSize', 1, 8 * 1024 * 1024);
  const ordered = parts.map(part => {
    const match = /^(0|[1-9]\d*)-(0|[1-9]\d*)$/.exec(part.name);
    if (!match) throw new Error(`无效分块名称：${part.name}`);
    const start = Number(match[1]), end = Number(match[2]);
    integer(start, 'part start', 0, total - 1);
    integer(end, 'part end', start, total - 1);
    if (part.size !== end - start + 1) throw new Error(`分块长度不匹配：${part.name}`);
    return {...part, start, end};
  }).sort((a, b) => a.start - b.start);
  let previousEnd = -1;
  for (const part of ordered) {
    if (part.start <= previousEnd) throw new Error('缓存分块互相重叠');
    previousEnd = part.end;
    if (part.start < prefixSize && part.end >= prefixSize) throw new Error('缓存分块跨越已有前缀边界');
  }
  const ranges = [];
  let cursor = prefixSize;
  const gap = end => {
    while (cursor < end) {
      const last = Math.min(end - 1, cursor + chunkSize - 1);
      ranges.push({start: cursor, end: last, reused: false});
      cursor = last + 1;
    }
  };
  for (const part of ordered.filter(part => part.start >= prefixSize)) {
    gap(part.start);
    ranges.push({...part, reused: true});
    cursor = part.end + 1;
  }
  gap(total);
  return ranges;
}

async function publish(staging, destination, spec) {
  const result = await verifyFile(staging, spec);
  try {
    // Unlike rename on POSIX, link is atomic and can never overwrite destination.
    await link(staging, destination);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return verifyFile(destination, spec);
  }
  return {...result, path: destination};
}

async function writeAll(handle, bytes) {
  let offset = 0;
  while (offset < bytes.length) {
    const {bytesWritten} = await handle.write(bytes, offset, bytes.length - offset);
    if (!bytesWritten) throw new Error('文件写入未前进');
    offset += bytesWritten;
  }
}

export async function prepareModel(directory, {download = false, spec = MODEL, chunkSize = 2 * 1024 * 1024, concurrency = 4, rangeFetcher = fetchRange, signal, onProgress = () => {}, ...requestOptions} = {}) {
  const destination = path.join(directory, spec.name);
  if (await fileSize(destination) !== null) return {...await verifyFile(destination, spec), reused: true};
  if (!download) throw new Error(`模型不存在：${destination}；请显式运行 --download`);
  integer(concurrency, 'concurrency', 1, 8);
  const prefix = `${destination}.partial`;
  const prefixSize = await fileSize(prefix) ?? 0;
  const partsDirectory = path.join(directory, spec.name === 'model.onnx' ? 'model-parts' : `${spec.name}-parts`);
  const names = await readdir(partsDirectory).catch(error => {if (error.code === 'ENOENT') return []; throw error;});
  const parts = [];
  for (const name of names) {
    // Staging files from interrupted writes are never reused.
    if (name.endsWith('.tmp')) continue;
    parts.push({name, size: await fileSize(path.join(partsDirectory, name))});
  }
  const ranges = planRanges(prefixSize, parts, spec.size, chunkSize);
  await mkdir(partsDirectory, {recursive: true});
  const reusedBytes = prefixSize + ranges.filter(range => range.reused).reduce((sum, range) => sum + range.end - range.start + 1, 0);
  onProgress({event: 'resume', prefixBytes: prefixSize, reusedBytes, remainingBytes: spec.size - reusedBytes});
  const pending = ranges.filter(range => !range.reused);
  let next = 0, failure;
  const stop = new AbortController();
  const workerSignal = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
  await Promise.all(Array.from({length: Math.min(concurrency, pending.length)}, async () => {
    while (!failure && next < pending.length) {
      const range = pending[next++];
      const name = `${range.start}-${range.end}`;
      const partFile = path.join(partsDirectory, name);
      const temp = `${partFile}.${randomUUID()}.tmp`;
      try {
        workerSignal.throwIfAborted();
        const data = await rangeFetcher(spec.url, range.start, range.end, spec.size, {...requestOptions, signal: workerSignal, onProgress});
        if (data.length !== range.end - range.start + 1) throw new Error(`分块长度不匹配：${name}`);
        await writeFile(temp, data, {flag: 'wx'});
        await link(temp, partFile).catch(async error => {
          if (error.code !== 'EEXIST' || await fileSize(partFile) !== data.length) throw error;
        });
        onProgress({event: 'part', start: range.start, end: range.end, bytes: data.length});
      } catch (error) {
        if (!failure) {failure = error; stop.abort(error);}
      } finally {
        await unlink(temp).catch(error => {if (error.code !== 'ENOENT') throw error;});
      }
    }
  }));
  if (failure) throw failure;
  signal?.throwIfAborted();
  const staging = `${destination}.${randomUUID()}.assembling`;
  const handle = await open(staging, 'wx');
  try {
    const inputs = [...(prefixSize ? [prefix] : []), ...ranges.map(range => path.join(partsDirectory, `${range.start}-${range.end}`))];
    for (const input of inputs) for await (const chunk of createReadStream(input)) await writeAll(handle, chunk);
    await handle.sync();
    await handle.close();
    const result = await publish(staging, destination, spec);
    return {...result, reused: false, reusedBytes, downloadedBytes: spec.size - reusedBytes};
  } finally {
    await handle.close();
    await unlink(staging).catch(error => {if (error.code !== 'ENOENT') throw error;});
  }
}

async function verifyExisting(directory, specs) {
  const verified = new Map();
  for (const spec of specs) {
    const destination = path.join(directory, spec.name);
    if (await fileSize(destination) !== null) verified.set(spec.name, await verifyFile(destination, spec));
  }
  return verified;
}

export async function prepareAssets(directory, {download = false, assets = ASSETS, rangeFetcher = fetchRange, ...options} = {}) {
  // Check even later existing assets before downloading the first missing one.
  const existing = await verifyExisting(directory, assets);
  const verified = [];
  for (const asset of assets) {
    const destination = path.join(directory, asset.name);
    if (existing.has(asset.name)) {verified.push(existing.get(asset.name)); continue;}
    if (!download) throw new Error(`缺少模型辅助文件：${destination}；请显式运行 --download`);
    options.signal?.throwIfAborted();
    const data = await rangeFetcher(asset.url, 0, asset.size - 1, asset.size, options);
    await mkdir(path.dirname(destination), {recursive: true});
    const temp = `${destination}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, data, {flag: 'wx'});
      verified.push(await publish(temp, destination, asset));
    } finally {
      await unlink(temp).catch(error => {if (error.code !== 'ENOENT') throw error;});
    }
  }
  return verified;
}

export async function checkRuntime(cache = CACHE) {
  const runtimePath = path.join(cache, 'node_modules', 'sherpa-onnx-node');
  const installCommand = `npm install --prefix "${cache}" --save-exact --no-audit --no-fund sherpa-onnx-node@2.0.2`;
  try {
    const pkg = JSON.parse(await readFile(path.join(runtimePath, 'package.json'), 'utf8'));
    if (pkg.name !== 'sherpa-onnx-node' || pkg.version !== '2.0.2') throw new Error(`运行库版本不匹配：${pkg.name}@${pkg.version}`);
    const runtime = (await import(pathToFileURL(path.join(runtimePath, 'sherpa-onnx.js')).href)).default;
    if (typeof runtime?.OfflineTts !== 'function') throw new Error('运行库无法提供 OfflineTts');
    return {ok: true, path: runtimePath, version: pkg.version, nativeModuleLoaded: true};
  } catch (error) {
    return {ok: false, path: runtimePath, error: describeError(error), installCommand, note: '未安装或无法加载；本命令不会自动运行 npm。以上命令只安装项目缓存内的固定版本及本机原生依赖。'};
  }
}

const usage = 'node engine/setup_speech.mjs --download | --verify-only [--model melo|kokoro] [--timeout-ms 45000] [--attempts 3] [--concurrency 4] [--max-seconds 480]';
export async function main(args = process.argv.slice(2), {cache = CACHE} = {}) {
  const {values} = parseArgs({args, options: {download: {type: 'boolean'}, 'verify-only': {type: 'boolean'}, model: {type: 'string'}, help: {type: 'boolean'}, 'timeout-ms': {type: 'string'}, attempts: {type: 'string'}, concurrency: {type: 'string'}, 'max-seconds': {type: 'string'}}, strict: true, allowPositionals: false});
  const selected = getSpeechModel(values.model);
  if (values.help) return {
    ok: true, usage, cache, modelId: selected.id, model: selected.weights[0], revision: selected.revision,
    models: Object.values(SPEECH_MODELS).map(model => {
      const weightBytes = model.weights.reduce((sum, file) => sum + file.size, 0);
      const assetBytes = model.assets.reduce((sum, file) => sum + file.size, 0);
      return {...model, weightBytes, assetBytes, totalBytes: weightBytes + assetBytes};
    }),
    runtimeInstallCommand: `npm install --prefix "${cache}" --save-exact --no-audit --no-fund sherpa-onnx-node@2.0.2`,
    note: '默认保留 Melo；Kokoro 多说话人为可选模型。只有 --download 联网；--verify-only 不写文件、不联网。运行库必须单独显式安装。保留每个权重的前缀和完整分块便于失败恢复；SHA256 通过才发布。TLS 校验保持开启，可信 CA 可通过命令级 NODE_EXTRA_CA_CERTS 指定。',
  };
  if (Boolean(values.download) === Boolean(values['verify-only'])) throw new Error(`必须且只能显式选择 --download 或 --verify-only；${usage}`);
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('必须开启 TLS 证书校验');
  const timeoutMs = integer(Number(values['timeout-ms'] ?? 45000), 'timeout-ms', 1, 120000);
  const attempts = integer(Number(values.attempts ?? 3), 'attempts', 1, 5);
  const concurrency = integer(Number(values.concurrency ?? 4), 'concurrency', 1, 8);
  const maxSeconds = integer(Number(values['max-seconds'] ?? 480), 'max-seconds', 1, 3600);
  const directory = path.join(cache, selected.directory);
  const runtime = await checkRuntime(cache);
  const identity = {
    modelId: selected.id, family: selected.family, license: selected.license, revision: selected.revision,
    weights: selected.weights.map(spec => ({...spec, path: path.join(directory, spec.name), verified: false})),
    assets: {ok: false, files: selected.assets.length, manifest: selected.assets, verification: 'pinned Git blob SHA1 or SHA256 and byte size'},
  };
  const options = {download: Boolean(values.download), timeoutMs, attempts, concurrency, signal: AbortSignal.timeout(maxSeconds * 1000), onProgress: event => process.stderr.write(`${JSON.stringify({modelId: selected.id, ...event})}\n`)};
  try {
    // Detect corruption before downloading any missing file.
    await verifyExisting(directory, [...selected.weights, ...selected.assets]);
    const assets = await prepareAssets(directory, {...options, assets: selected.assets});
    const weights = [];
    for (const spec of selected.weights) {
      const result = await prepareModel(directory, {...options, spec, onProgress: event => options.onProgress({file: spec.name, ...event})});
      weights.push({...spec, ...result, verified: true});
    }
    return {ok: runtime.ok, ...identity, model: weights[0], weights, assets: {...identity.assets, ok: true, results: assets}, runtime};
  } catch (error) {
    return {ok: false, error: describeError(error), ...identity, modelPath: path.join(directory, selected.weights[0].name), runtime};
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => ({ok: false, error: describeError(error)})).then(result => {
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  });
}
