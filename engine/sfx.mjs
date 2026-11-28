/**
 * 转场音效：程序化合成，不依赖任何外部音频文件。
 *
 * 三种基础音效覆盖大部分转场：
 *   whoosh —— 甩镜/划像/快切，噪声扫频 + 快速衰减
 *   hit    —— 冲击入画/定格，低频撞击 + 短噪声
 *   riser  —— 推近/揭示，正弦上扫 + 噪声渐强
 *   tick   —— 文字逐条出现，极短点击
 *
 * 输出 16-bit PCM WAV，可直接放进 assets/sfx/，由 mix 阶段叠加。
 */

const TAU = Math.PI * 2;

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** 一阶低通：cutoff 可逐样本变化，用来做扫频 */
function lowpass(samples, sampleRate, cutoffAt) {
  const out = new Float32Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const fc = clamp(cutoffAt(i / samples.length), 80, sampleRate * 0.45);
    const alpha = (TAU * fc) / (TAU * fc + sampleRate);
    y += alpha * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

function envelope(i, total, attack, release, shape = 1) {
  const t = i / total;
  const a = attack > 0 ? Math.min(1, t / attack) : 1;
  const r = release > 0 ? Math.min(1, (1 - t) / release) : 1;
  return Math.pow(Math.min(a, r), shape);
}

/** 生成单个音效，返回 [-1,1] 采样 */
export function synthSfx({kind = 'whoosh', durationSeconds = 1.2, sampleRate = 44100, seed = 1} = {}) {
  const total = Math.max(1, Math.round(durationSeconds * sampleRate));
  const random = prng(seed);
  const out = new Float32Array(total);

  if (kind === 'whoosh') {
    const noise = new Float32Array(total);
    for (let i = 0; i < total; i += 1) noise[i] = random() * 2 - 1;
    const swept = lowpass(noise, sampleRate, p => 500 + 5200 * Math.sin(Math.PI * p) ** 2);
    for (let i = 0; i < total; i += 1) {
      const env = envelope(i, total, 0.28, 0.55, 1.6);
      out[i] = swept[i] * env * 0.85;
    }
    return {samples: out, sampleRate};
  }

  if (kind === 'hit') {
    for (let i = 0; i < total; i += 1) {
      const t = i / sampleRate;
      const body = Math.sin(TAU * 58 * t) * Math.exp(-t * 7.5) * 0.9;
      const sub = Math.sin(TAU * 32 * t) * Math.exp(-t * 5) * 0.5;
      const crack = i < sampleRate * 0.03 ? (random() * 2 - 1) * Math.exp(-t * 90) * 0.7 : 0;
      out[i] = clamp(body + sub + crack, -1, 1);
    }
    return {samples: out, sampleRate};
  }

  if (kind === 'riser') {
    let phase = 0;
    for (let i = 0; i < total; i += 1) {
      const p = i / total;
      const freq = 220 * Math.pow(6, p);
      phase += (TAU * freq) / sampleRate;
      const tone = Math.sin(phase) * 0.5 + Math.sin(phase * 2.01) * 0.18;
      const air = (random() * 2 - 1) * 0.22 * p;
      out[i] = clamp((tone + air) * Math.pow(p, 1.8) * 0.9, -1, 1);
    }
    return {samples: out, sampleRate};
  }

  if (kind === 'tick') {
    for (let i = 0; i < total; i += 1) {
      const t = i / sampleRate;
      const click = Math.exp(-t * 220) * 0.6;
      out[i] = clamp((Math.sin(TAU * 1800 * t) * 0.4 + (random() * 2 - 1) * 0.6) * click, -1, 1);
    }
    return {samples: out, sampleRate};
  }

  throw new Error(`未知音效：${kind}（可选 whoosh / hit / riser / tick）`);
}

/** Float32 → 16-bit PCM WAV */
export function wavFromSamples({samples, sampleRate}) {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * bytesPerSample, 28);
  buffer.writeUInt16LE(bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i += 1) {
    const value = clamp(samples[i], -1, 1);
    buffer.writeInt16LE(Math.round(value * 32767), 44 + i * bytesPerSample);
  }
  return buffer;
}

export const SFX_PRESETS = {
  whoosh: {durationSeconds: 0.65, use: '甩镜 / 划像 / 快切'},
  hit: {durationSeconds: 0.9, use: '冲击入画 / 定格 / 章节起始'},
  riser: {durationSeconds: 1.6, use: '推近 / 揭示 / 情绪抬升'},
  tick: {durationSeconds: 0.09, use: '文字逐条出现 / 节点强调'},
};
