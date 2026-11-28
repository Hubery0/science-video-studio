/**
 * 程序化配乐。
 *
 * 目标不是"作曲"，而是给讲解片铺一层不抢话的氛围床：柔和铺底 + 轻拨弦 + 极轻的节拍。
 * 全部由确定性振荡器合成成 PCM WAV，不依赖任何音乐素材，也不涉及版权。
 *
 * 音乐性上的克制：音量压在旁白之下（混音阶段还会再 duck），
 * 只保留中低频铺底与高频点缀，避免和人声抢 2–4kHz。
 */

const NOTE = {
  A3: 220.0, C4: 261.63, E4: 329.63,
  F3: 174.61, G3: 196.0, B3: 246.94, D4: 293.66, G4: 392.0,
  A2: 110.0,
};

/** i–VI–III–VII：A 小调最常见的四和弦循环，听感稳定不抢注意力。 */
const PROGRESSION = [
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['C4', 'E4', 'G4'],
  ['G3', 'B3', 'D4'],
];

const TAU = Math.PI * 2;

function prng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

/**
 * @param {{durationSeconds:number, bpm?:number, sampleRate?:number, seed?:number, level?:number}} options
 * @returns {Buffer} 16-bit PCM 单声道 WAV
 */
export function renderBed({durationSeconds, bpm = 96, sampleRate = 44100, seed = 202601, level = 0.36} = {}) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error('durationSeconds 必须为正数');
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 200) throw new Error('bpm 必须位于 40–200');
  const total = Math.ceil(durationSeconds * sampleRate);
  const samples = new Float32Array(total);
  const random = prng(seed);
  const beat = 60 / bpm;
  const bar = beat * 4;
  const chordBarSpan = 2;
  const fadeIn = Math.min(1.8, durationSeconds * 0.1);
  const fadeOut = Math.min(2.6, durationSeconds * 0.15);

  // ── 铺底 pad：每个和弦持续两小节，慢起慢落
  for (let index = 0; index * chordBarSpan * bar < durationSeconds; index += 1) {
    const chord = PROGRESSION[index % PROGRESSION.length];
    const start = index * chordBarSpan * bar;
    const length = chordBarSpan * bar;
    for (const name of chord) {
      const freq = NOTE[name];
      if (!freq) continue;
      const detune = 1 + (random() - 0.5) * 0.004;
      const from = Math.floor(start * sampleRate);
      const to = Math.min(total, Math.floor((start + length + 1.2) * sampleRate));
      for (let i = from; i < to; i += 1) {
        const t = i / sampleRate - start;
        const attack = Math.min(1, t / 0.9);
        const release = t > length ? Math.max(0, 1 - (t - length) / 1.2) : 1;
        const envelope = attack * release;
        if (envelope <= 0) continue;
        const phase = TAU * freq * detune * t;
        // 基音 + 极轻的二次谐波，避免纯正弦发闷
        samples[i] += (Math.sin(phase) + 0.18 * Math.sin(phase * 2)) * 0.032 * envelope;
      }
    }
  }

  // ── 拨弦：每拍一个高八度音，短促衰减
  for (let b = 0; b * beat < durationSeconds; b += 1) {
    const chord = PROGRESSION[Math.floor((b * beat) / (chordBarSpan * bar)) % PROGRESSION.length];
    const name = chord[b % chord.length];
    const freq = NOTE[name] * 2;
    if (!freq) continue;
    const start = b * beat;
    const length = 0.42;
    const from = Math.floor(start * sampleRate);
    const to = Math.min(total, Math.floor((start + length) * sampleRate));
    for (let i = from; i < to; i += 1) {
      const t = i / sampleRate - start;
      const envelope = Math.exp(-t / 0.11) * Math.min(1, t / 0.006);
      samples[i] += Math.sin(TAU * freq * t) * 0.022 * envelope;
    }
  }

  // ── 沙锤：八分音符反拍上的一点噪声
  for (let e = 1; e * beat * 0.5 < durationSeconds; e += 2) {
    const start = e * beat * 0.5;
    const from = Math.floor(start * sampleRate);
    const to = Math.min(total, from + Math.floor(0.05 * sampleRate));
    let previous = 0;
    for (let i = from; i < to; i += 1) {
      const t = (i - from) / sampleRate;
      const envelope = Math.exp(-t / 0.012);
      const noise = random() * 2 - 1;
      // 一阶差分做简易高通，去掉低频轰鸣
      samples[i] += (noise - previous) * 0.0035 * envelope;
      previous = noise;
    }
  }

  // ── 小节脉冲：给节奏一个很轻的重心
  for (let s = 0; s * bar < durationSeconds; s += 1) {
    const start = s * bar;
    const from = Math.floor(start * sampleRate);
    const to = Math.min(total, from + Math.floor(0.55 * sampleRate));
    for (let i = from; i < to; i += 1) {
      const t = (i - from) / sampleRate;
      const envelope = Math.exp(-t / 0.16);
      samples[i] += Math.sin(TAU * NOTE.A2 * t) * 0.05 * envelope;
    }
  }

  // ── 母带：软限幅 + 首尾淡入淡出 + 归一
  let peak = 0;
  for (let i = 0; i < total; i += 1) {
    const t = i / sampleRate;
    let fade = 1;
    if (t < fadeIn) fade = t / fadeIn;
    if (t > durationSeconds - fadeOut) fade = Math.max(0, (durationSeconds - t) / fadeOut);
    samples[i] = Math.tanh(samples[i] * 1.6) * fade;
    const value = Math.abs(samples[i]);
    if (value > peak) peak = value;
  }
  const gain = peak > 0 ? level / peak : 1;

  const pcm = Buffer.alloc(44 + total * 2);
  pcm.write('RIFF', 0, 'ascii');
  pcm.writeUInt32LE(36 + total * 2, 4);
  pcm.write('WAVE', 8, 'ascii');
  pcm.write('fmt ', 12, 'ascii');
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sampleRate, 24);
  pcm.writeUInt32LE(sampleRate * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36, 'ascii');
  pcm.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * gain));
    pcm.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return pcm;
}

export const MUSIC_PRESETS = Object.freeze({
  bed: {label: '氛围铺底', bpm: 96},
  calm: {label: '更慢更静', bpm: 82},
  drive: {label: '更推进', bpm: 112},
});
