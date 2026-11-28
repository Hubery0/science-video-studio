import {parseArgs} from 'node:util';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {readFile, writeFile, realpath, access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {z} from 'zod';
import {wavDuration} from './io.mjs';
import {getSpeechModel, SPEECH_MODELS} from './speech_models.mjs';
import {SPEAKERS, PRESETS, speakerSchema, resolveSpeaker, speechIdentity} from './narration_profiles.mjs';
import {verifyFile} from './setup_speech.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const speechSchema = z.object({
  text: z.string().trim().min(1).max(2000).regex(/^[\p{Script=Han}，。！？,.!?\s]+$/u, '请先将数字、单位和英文改写为中文读法').refine(text => /\p{Script=Han}/u.test(text), '旁白必须包含汉字'),
  speed: z.number().min(0.8).max(1.3).default(1),
  speaker: speakerSchema.default('melo-zh'),
}).strict();
const jobSchema = speechSchema.extend({
  audio: z.string().regex(/^[a-zA-Z0-9_-]+\.wav$/),
  timing: z.string().regex(/^[a-zA-Z0-9_-]+\.json$/),
}).strict();

export const speechClauses = text => text.trim().match(/[^，。！？,.!?]+[，。！？,.!?]?/gu)?.map(s => s.trim()).filter(Boolean) || [];
export const speechBatches = text => {
  const clauses = speechClauses(text);
  return Array.from({length: Math.ceil(clauses.length / 2)}, (_, i) => clauses.slice(i * 2, i * 2 + 2).join(''));
};

export function measuredCues(text, chunks, sampleRate, sampleCount) {
  const batches = speechBatches(text);
  if (!Number.isInteger(sampleRate) || sampleRate <= 0 || !Number.isInteger(sampleCount) || sampleCount <= 0 || chunks.length !== batches.length || chunks.some(n => !Number.isInteger(n) || n <= 0) || chunks.reduce((a, b) => a + b, 0) !== sampleCount) throw new Error('模型回调与文本分段不一致，不能生成可信字幕时间');
  let offset = 0;
  return chunks.map((length, i) => {
    const startSeconds = offset / sampleRate;
    offset += length;
    return {text: batches[i], startSeconds, endSeconds: offset / sampleRate};
  });
}

export function pcmWave(samples, sampleRate) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF'); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((sample, i) => {
    if (!Number.isFinite(sample)) throw new Error('语音模型返回无效采样');
    const value = Math.max(-1, Math.min(1, sample));
    buffer.writeInt16LE(Math.round(value * (value < 0 ? 32768 : 32767)), 44 + i * 2);
  });
  return buffer;
}

export async function speechStatus(options = {}, modelId = 'melo') {
  const spec = getSpeechModel(modelId);
  const runtime = path.resolve(options.runtime || path.join(root, '.cache/tts-local/node_modules/sherpa-onnx-node'));
  const model = path.resolve(options.model || path.join(root, '.cache/tts-local', spec.directory));
  const missing = [];
  for (const file of [path.join(runtime, 'package.json'), ...[...spec.weights, ...spec.assets].map(asset => path.join(model, asset.name))]) {
    if (!await access(file).then(() => true, () => false)) missing.push(file);
  }
  return {available: missing.length === 0, modelId, runtime, model, missing, check: 'file-presence-only; synthesis verifies runtime version and all pinned model assets'};
}

export async function voiceCatalog(options = {}) {
  if (options.model) throw new Error('voices 不接受单一 --model 目录；请用 produce --dry-run 检查指定目录');
  const models = await Promise.all(Object.values(SPEECH_MODELS).map(async model => ({
    id: model.id, label: model.label, license: model.license,
    downloadBytes: [...model.weights, ...model.assets].reduce((sum, asset) => sum + asset.size, 0),
    status: await speechStatus(options, model.id),
  })));
  return {ok: true, defaultSpeaker: 'melo-zh', presets: PRESETS, speakers: SPEAKERS, models, capabilities: {speakerSelection: true, speed: {min: 0.8, max: 1.3}, emotionalInstructions: false, voiceCloning: false}, limitations: ['音色列表是模型声明，不代表逐个通过试听', '节奏预设仅控制语速和镜头前后留白，不控制情绪', 'Kokoro 整段合成与字幕边界须在本机模型安装后验证；不匹配时停止，不估算时间']};
}

export function speechConfig(modelId, directory) {
  const spec = getSpeechModel(modelId);
  const model = {model: path.join(directory, 'model.onnx'), tokens: path.join(directory, 'tokens.txt')};
  if (spec.family === 'vits') model.lexicon = path.join(directory, 'lexicon.txt');
  else Object.assign(model, {voices: path.join(directory, 'voices.bin'), lexicon: ['lexicon-us-en.txt', 'lexicon-zh.txt'].map(name => path.join(directory, name)).join(','), lang: 'zh'});
  return {model: {[spec.family]: model, numThreads: 2, provider: 'cpu', debug: false}, maxNumSentences: 2, silenceScale: 1};
}

export async function synthesizeSpeech(input, options = {}) {
  const job = speechSchema.parse(input);
  const speaker = resolveSpeaker(job.speaker);
  const spec = getSpeechModel(speaker.modelId);
  const status = await speechStatus(options, speaker.modelId);
  if (!status.available) throw new Error(`本地音色 ${speaker.id} 尚未就绪，缺少: ${status.missing.join(', ')}；经授权后运行 setup_speech.mjs --model ${spec.id} --download；不会自动下载或替换音色`);
  const {runtime, model} = status;
  const pkg = JSON.parse(await readFile(path.join(runtime, 'package.json'), 'utf8'));
  if (pkg.name !== 'sherpa-onnx-node' || pkg.version !== '2.0.2') throw new Error('本地配音要求 sherpa-onnx-node 2.0.2');
  for (const asset of [...spec.weights, ...spec.assets]) await verifyFile(path.join(model, asset.name), asset);
  const sherpa = (await import(pathToFileURL(path.join(runtime, 'sherpa-onnx.js')).href)).default;
  const tts = new sherpa.OfflineTts(speechConfig(spec.id, model));
  if (!Number.isInteger(tts.numSpeakers) || speaker.sid >= tts.numSpeakers) throw new Error(`模型不提供所选音色: ${speaker.id}`);
  const chunks = [];
  const audio = await tts.generateAsync({text: job.text, sid: speaker.sid, speed: job.speed, onProgress: ({samples}) => {chunks.push(samples.length); return 1;}});
  const cues = measuredCues(job.text, chunks, audio.sampleRate, audio.samples.length);
  const wav = pcmWave(audio.samples, audio.sampleRate);
  const durationSeconds = wavDuration(wav);
  const metadata = {...speechIdentity(job), speed: job.speed, text: job.text, sampleRate: audio.sampleRate, samples: audio.samples.length, durationSeconds, timingBasis: 'Measured synthesis callback sample counts; expected two frontend clauses per batch, no inserted gaps; not word-level forced alignment; caption boundaries require playback review', cues};
  metadata.audioSha256 = createHash('sha256').update(wav).digest('hex');
  return {wav, metadata};
}

async function main() {
  const {values} = parseArgs({options: {job: {type: 'string'}, runtime: {type: 'string'}, model: {type: 'string'}}, strict: true});
  if (!values.job) throw new Error('用法：node engine/local_speech.mjs --job <中文语音任务.json> [--runtime <运行库目录>] [--model <模型目录>]');
  const jobPath = await realpath(values.job);
  const job = jobSchema.parse(JSON.parse(await readFile(jobPath, 'utf8')));
  const audioPath = path.join(path.dirname(jobPath), job.audio);
  const timingPath = path.join(path.dirname(jobPath), job.timing);
  for (const file of [audioPath, timingPath]) if (await access(file).then(() => true, () => false)) throw new Error(`输出已存在，不覆盖：${file}`);
  const {wav, metadata} = await synthesizeSpeech({text: job.text, speed: job.speed, speaker: job.speaker}, values);
  await writeFile(audioPath, wav, {flag: 'wx'});
  await writeFile(timingPath, JSON.stringify(metadata, null, 2), {flag: 'wx'});
  console.log(JSON.stringify({ok: true, audio: audioPath, timing: timingPath, durationSeconds: metadata.durationSeconds, cues: metadata.cues.length}));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {console.error(JSON.stringify({ok: false, error: error.message})); process.exitCode = 1;});
