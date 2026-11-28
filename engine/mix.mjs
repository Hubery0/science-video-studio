import {readFile, writeFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {hash, exists, safeAsset} from './io.mjs';
import {pcmWave} from './local_speech.mjs';
import {mixSchema} from './schema.mjs';
import {synthSfx} from './sfx.mjs';

export {mixSchema};

export function decodeWav(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') throw new Error('混音输入必须为 PCM WAV');
  let fmt = null, data = null;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const length = buffer.readUInt32LE(offset + 4);
    if (offset + 8 + length > buffer.length) throw new Error('WAV 文件不完整');
    if (id === 'fmt ') fmt = {channels: buffer.readUInt16LE(offset + 10), sampleRate: buffer.readUInt32LE(offset + 12), bits: buffer.readUInt16LE(offset + 22), format: buffer.readUInt16LE(offset + 8)};
    if (id === 'data') data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 8 + length + (length % 2);
  }
  if (!fmt || !data || fmt.format !== 1 || ![16, 24, 32].includes(fmt.bits) || fmt.channels < 1) throw new Error('混音只支持 16/24/32 位 PCM WAV');
  const bytes = fmt.bits / 8;
  const frames = Math.floor(data.length / (bytes * fmt.channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < fmt.channels; c++) {
      const at = (i * fmt.channels + c) * bytes;
      let value;
      if (fmt.bits === 16) value = data.readInt16LE(at) / 32768;
      else if (fmt.bits === 24) value = (data[at] | (data[at + 1] << 8) | (data[at + 2] << 16)) / 8388608;
      else value = data.readInt32LE(at) / 2147483648;
      sum += value;
    }
    samples[i] = sum / fmt.channels;
  }
  return {sampleRate: fmt.sampleRate, samples};
}

function biquad(samples, b0, b1, b2, a1, a2) {
  const out = new Float32Array(samples.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

// ITU-R BS.1770 K-weighting: high shelf + high pass, RBJ design at the actual sample rate.
export function kWeight(samples, sampleRate) {
  const shelf = {f0: 1681.974450955533, gain: 3.99984385397334, q: 0.7071752369554196};
  const A = 10 ** (shelf.gain / 40);
  const w = 2 * Math.PI * shelf.f0 / sampleRate;
  const cw = Math.cos(w), sw = Math.sin(w);
  const alpha = sw / (2 * shelf.q);
  const root = 2 * Math.sqrt(A) * alpha;
  const a0 = (A + 1) - (A - 1) * cw + root;
  const shelfOut = biquad(samples,
    A * ((A + 1) + (A - 1) * cw + root) / a0,
    -2 * A * ((A - 1) + (A + 1) * cw) / a0,
    A * ((A + 1) + (A - 1) * cw - root) / a0,
    2 * ((A - 1) - (A + 1) * cw) / a0,
    ((A + 1) - (A - 1) * cw - root) / a0);
  const hp = {f0: 38.13547087602444, q: 0.5003270373238773};
  const w2 = 2 * Math.PI * hp.f0 / sampleRate;
  const cw2 = Math.cos(w2), alpha2 = Math.sin(w2) / (2 * hp.q);
  const a02 = 1 + alpha2;
  return biquad(shelfOut, (1 + cw2) / 2 / a02, -(1 + cw2) / a02, (1 + cw2) / 2 / a02, -2 * cw2 / a02, (1 - alpha2) / a02);
}

export function integratedLufs(samples, sampleRate) {
  const weighted = kWeight(samples, sampleRate);
  const block = Math.round(0.4 * sampleRate);
  const step = Math.round(0.1 * sampleRate);
  if (weighted.length < block) return -Infinity;
  const powers = [];
  for (let start = 0; start + block <= weighted.length; start += step) {
    let sum = 0;
    for (let i = start; i < start + block; i++) sum += weighted[i] * weighted[i];
    powers.push(sum / block);
  }
  const loudness = z => -0.691 + 10 * Math.log10(z);
  const absolute = powers.filter(z => loudness(z) > -70);
  if (!absolute.length) return -Infinity;
  const mean = absolute.reduce((a, b) => a + b, 0) / absolute.length;
  const gated = absolute.filter(z => loudness(z) > loudness(mean) - 10);
  if (!gated.length) return -Infinity;
  return loudness(gated.reduce((a, b) => a + b, 0) / gated.length);
}

const OVERSAMPLE = 4;
const TAPS = 32;
const polyphase = (() => {
  const length = TAPS * OVERSAMPLE + 1;
  const center = (length - 1) / 2;
  const kernel = new Float32Array(length);
  for (let t = 0; t < length; t++) {
    const x = (t - center) / OVERSAMPLE;
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    kernel[t] = sinc * (0.54 - 0.46 * Math.cos(2 * Math.PI * t / (length - 1)));
  }
  return Array.from({length: OVERSAMPLE}, (_, phase) => {
    const r = (phase + center) % OVERSAMPLE;
    const shift = (phase + center - r) / OVERSAMPLE;
    return {shift, coefficients: Array.from({length: TAPS + 1}, (_, k) => kernel[r + OVERSAMPLE * k])};
  });
})();
function oversample(samples) {
  const out = new Float32Array(samples.length * OVERSAMPLE);
  for (let i = 0; i < samples.length; i++) {
    for (let phase = 0; phase < OVERSAMPLE; phase++) {
      const {shift, coefficients} = polyphase[phase];
      let sum = 0;
      for (let k = 0; k < coefficients.length; k++) {
        const index = i + shift - k;
        if (index >= 0 && index < samples.length) sum += samples[index] * coefficients[k];
      }
      out[i * OVERSAMPLE + phase] = sum;
    }
  }
  return out;
}

export function truePeakDbtp(samples, sampleRate) {
  if (!samples.length) return -Infinity;
  const up = oversample(samples);
  let peak = 0;
  for (let i = 0; i < up.length; i++) peak = Math.max(peak, Math.abs(up[i]));
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
}

export function limitTruePeak(samples, sampleRate, ceilingDbtp) {
  const ceiling = 10 ** (ceilingDbtp / 20);
  const up = oversample(samples);
  const target = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    let peak = 0;
    for (let p = 0; p < OVERSAMPLE; p++) peak = Math.max(peak, Math.abs(up[i * OVERSAMPLE + p]));
    target[i] = peak > ceiling ? ceiling / peak : 1;
  }
  const lookahead = Math.round(0.005 * sampleRate);
  const release = Math.exp(-1 / (0.05 * sampleRate));
  const gain = new Float32Array(samples.length);
  let smoothed = 1;
  for (let i = 0; i < samples.length; i++) {
    let future = 1;
    for (let j = i; j <= Math.min(samples.length - 1, i + lookahead); j++) future = Math.min(future, target[j]);
    smoothed = future < smoothed ? future : smoothed * release + future * (1 - release);
    gain[i] = smoothed;
  }
  const out = new Float32Array(samples.length);
  let reduction = 0;
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] * gain[i];
    reduction = Math.max(reduction, -20 * Math.log10(gain[i]));
  }
  return {samples: out, reductionDb: reduction};
}

export function resampleLinear(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const length = Math.round(samples.length * toRate / fromRate);
  const out = new Float32Array(length);
  const ratio = fromRate / toRate;
  for (let i = 0; i < length; i++) {
    const position = i * ratio;
    const left = Math.floor(position);
    const frac = position - left;
    const a = samples[Math.min(left, samples.length - 1)];
    const b = samples[Math.min(left + 1, samples.length - 1)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export function duckGain(durationSeconds, sampleRate, windows, {levelDb, duckDb, rampSeconds}) {
  const length = Math.round(durationSeconds * sampleRate);
  const base = 10 ** (levelDb / 20);
  const ducked = base * 10 ** (duckDb / 20);
  const ramp = Math.max(1, Math.round(rampSeconds * sampleRate));
  const gain = new Float32Array(length).fill(base);
  for (const window of windows) {
    const from = Math.max(0, Math.round((window.startSeconds - 0.12) * sampleRate));
    const to = Math.min(length, Math.round((window.endSeconds + 0.2) * sampleRate));
    for (let i = from; i < to; i++) gain[i] = ducked;
    for (let r = 0; r < ramp; r++) {
      const shape = 0.5 - 0.5 * Math.cos(Math.PI * (r + 1) / (ramp + 1));
      const down = from - ramp + r;
      if (down >= 0 && down < length) gain[down] = base + (ducked - base) * shape;
      const up = to + r;
      if (up >= 0 && up < length) gain[up] = ducked + (base - ducked) * shape;
    }
  }
  return gain;
}

const SFX_LENGTH = {whoosh: 0.65, hit: 0.9, riser: 1.6, tick: 0.09};

/**
 * 按镜头语义自动配转场音效（不需要手动配置）。
 *   冲击/定格 → hit　甩镜/划像 → whoosh　推近/揭示 → riser　首镜 → riser 起势
 */
export function planSfx(scene, {isFirst = false, isLast = false, gainDb = -20} = {}) {
  const action = scene?.direction?.action ?? '';
  const cues = [];
  if (/冲击|crash|定格|freeze/i.test(action)) cues.push({kind: 'hit', gainDb: gainDb + 2});
  else if (/甩|whip/i.test(action)) cues.push({kind: 'whoosh', gainDb: gainDb + 1});
  else if (/推近|推进|揭示|变焦|zoom|push/i.test(action)) cues.push({kind: 'riser', gainDb: gainDb - 2});
  if (isFirst && !cues.length) cues.push({kind: 'riser', gainDb: gainDb - 2});
  if (isLast && !cues.length) cues.push({kind: 'whoosh', gainDb: gainDb - 4});
  if (!cues.length && scene?.transition === 'wipe') cues.push({kind: 'whoosh', gainDb: gainDb - 3});
  return cues.map(cue => ({...cue, atSeconds: 0}));
}

export function mixBuffers({narration, narrationOffsetSeconds, bgm, bgmOffsetSeconds, durationSeconds, windows, settings, sfx = []}) {
  const sampleRate = narration ? narration.sampleRate : bgm.sampleRate;
  const length = Math.round(durationSeconds * sampleRate);
  const mix = new Float32Array(length);
  if (narration) {
    const start = Math.round(narrationOffsetSeconds * sampleRate);
    for (let i = 0; i < narration.samples.length && start + i < length; i++) mix[start + i] += narration.samples[i];
  }
  // 转场音效：在混音阶段叠加，走同一条 LUFS 归一化，不会和旁白抢
  for (const cue of sfx) {
    const {samples: cueSamples} = synthSfx({
      kind: cue.kind,
      durationSeconds: cue.seconds ?? SFX_LENGTH[cue.kind] ?? 0.9,
      sampleRate,
      seed: cue.seed ?? 11,
    });
    const start = Math.round((cue.atSeconds ?? 0) * sampleRate);
    const gain = Math.pow(10, (cue.gainDb ?? -20) / 20);
    for (let i = 0; i < cueSamples.length && start + i < length; i += 1) {
      mix[start + i] += cueSamples[i] * gain;
    }
  }

  let bgmReport = null;
  if (bgm) {
    const bgmSettings = {levelDb: -18, duckDb: -10, rampSeconds: 0.15, ...settings, ...(settings.bgm || {})};
    const resampled = resampleLinear(bgm.samples, bgm.sampleRate, sampleRate);
    const offset = Math.round(bgmOffsetSeconds * sampleRate);
    const gain = duckGain(durationSeconds, sampleRate, windows, bgmSettings);
    const crossfade = Math.round(0.01 * sampleRate);
    for (let i = 0; i < length; i++) {
      const position = offset + i;
      const looped = ((position % resampled.length) + resampled.length) % resampled.length;
      let value = resampled[looped];
      if (resampled.length > crossfade * 2 && looped < crossfade) {
        const tail = resampled[resampled.length - crossfade + looped];
        const shape = looped / crossfade;
        value = tail * (1 - shape) + value * shape;
      }
      mix[i] += value * gain[i];
    }
    bgmReport = {levelDb: bgmSettings.levelDb, duckDb: bgmSettings.duckDb, windows: windows.length};
  }
  const inputLufs = integratedLufs(mix, sampleRate);
  const gainDb = Number.isFinite(inputLufs) ? settings.targetLufs - inputLufs : 0;
  const scaled = new Float32Array(length);
  const linear = 10 ** (gainDb / 20);
  for (let i = 0; i < length; i++) scaled[i] = mix[i] * linear;
  const limited = limitTruePeak(scaled, sampleRate, settings.ceilingDbtp);
  const outputLufs = integratedLufs(limited.samples, sampleRate);
  const peakDbtp = truePeakDbtp(limited.samples, sampleRate);
  return {
    wav: pcmWave(limited.samples, sampleRate),
    report: {sampleRate, durationSeconds: length / sampleRate, inputLufs, gainDb, outputLufs, peakDbtp, limiterReductionDb: limited.reductionDb, bgm: bgmReport},
  };
}

export async function applyMix({project, specPath, scenes, assets, assetsDir, cache}) {
  const settings = mixSchema.parse(project.mix);
  const implementation = await readFile(new URL(import.meta.url));
  const bgm = settings.bgm ? decodeWav(await readFile(await safeAsset(path.dirname(specPath), settings.bgm.audio))) : null;
  const bgmSha = bgm ? hash(Buffer.from(bgm.samples.buffer)) : null;
  const reports = [];
  let globalStart = 0;
  for (const scene of scenes) {
    const record = assets[scene.id];
    const sceneSeconds = scene.durationInFrames / project.fps;
    const windows = record.cues.map(cue => ({startSeconds: cue.start / project.fps, endSeconds: (cue.start + cue.durationInFrames) / project.fps}));
    let narration = null, narrationOffset = 0, narrationSha = null, trackStart = 0, trackFrames = 0;
    if (record.narration) {
      const file = path.join(assetsDir, record.narration.asset);
      const buffer = await readFile(file);
      narration = decodeWav(buffer);
      narrationSha = hash(buffer);
      narrationOffset = record.narration.start / project.fps;
      trackStart = record.narration.start;
      trackFrames = record.narration.durationInFrames;
    } else if (record.cues.some(cue => cue.file)) {
      const rate = decodeWav(await readFile(record.cues.find(cue => cue.file).file)).sampleRate;
      const buffers = [];
      for (const cue of record.cues) {
        if (!cue.file) continue;
        const decoded = decodeWav(await readFile(cue.file));
        buffers.push({start: cue.start, decoded: decoded.sampleRate === rate ? decoded : {sampleRate: rate, samples: resampleLinear(decoded.samples, decoded.sampleRate, rate)}});
      }
      const end = Math.max(...buffers.map(b => b.start / project.fps + b.decoded.samples.length / rate));
      const samples = new Float32Array(Math.round(end * rate));
      for (const buffer of buffers) {
        const start = Math.round(buffer.start / project.fps * rate);
        for (let i = 0; i < buffer.decoded.samples.length; i++) samples[start + i] += buffer.decoded.samples[i];
      }
      narration = {sampleRate: rate, samples};
      narrationSha = hash(Buffer.from(samples.buffer));
      narrationOffset = 0;
      trackStart = 0;
      trackFrames = Math.round(end * project.fps);
    }
    if (!narration && !bgm) throw new Error(`${scene.id}: 无声且无 BGM 时混音没有输入`);
    const sceneIndex = scenes.findIndex(item => item.id === scene.id);
    const sfxPlan = planSfx(scene, {isFirst: sceneIndex === 0, isLast: sceneIndex === scenes.length - 1});
    const durationSeconds = bgm ? sceneSeconds : (narration.samples.length / narration.sampleRate);
    const key = hash({implementation: hash(implementation), narrationSha, bgmSha, settings, windows: narration ? windows : [], durationSeconds, sceneStart: globalStart / project.fps, sfxPlan});
    const location = path.join(cache, 'mix', key);
    let result;
    const reused = await exists(path.join(location, 'audio.wav'));
    if (reused) {
      result = {wav: await readFile(path.join(location, 'audio.wav')), report: JSON.parse(await readFile(path.join(location, 'report.json'), 'utf8'))};
    } else {
      result = mixBuffers({
        narration,
        narrationOffsetSeconds: narrationOffset,
        bgm,
        bgmOffsetSeconds: globalStart / project.fps,
        durationSeconds,
        windows: narration ? windows : [],
        settings,
        sfx: sfxPlan,
      });
      await mkdir(location, {recursive: true});
      await writeFile(path.join(location, 'audio.wav'), result.wav, {flag: 'wx'});
      await writeFile(path.join(location, 'report.json'), JSON.stringify(result.report, null, 2), {flag: 'wx'});
    }
    const asset = `audio/${scene.id}-mixed.wav`;
    await writeFile(path.join(assetsDir, asset), result.wav);
    if (bgm) {
      record.narration = {asset, start: 0, durationInFrames: scene.durationInFrames};
    } else {
      record.narration = {asset, start: trackStart, durationInFrames: trackFrames};
    }
    for (const cue of record.cues) {delete cue.asset; delete cue.file;}
    reports.push({id: scene.id, ...result.report, cached: reused});
    globalStart += scene.durationInFrames;
  }
  return reports;
}