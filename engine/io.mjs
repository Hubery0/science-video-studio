import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access, readFile, realpath} from 'node:fs/promises';
import path from 'node:path';

export const exists = p => access(p).then(() => true, () => false);
export const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex').slice(0, 24);

/**
 * 容忍 UTF-8 BOM 的 JSON 解析。
 * Windows 上 PowerShell 的 Set-Content 与记事本都会写 BOM，直接 JSON.parse 会报
 * "Unexpected token"，而这个报错完全看不出根因。
 */
export function parseJson(text) {
  return JSON.parse(String(text).replace(/^\uFEFF/, ''));
}

export const readJson = async file => parseJson(await readFile(file, 'utf8'));

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {shell: false, windowsHide: true, ...options});
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', data => {output = (output + data.toString()).slice(-6000);});
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(output.trim()) : reject(new Error(`${path.basename(command)} 退出码 ${code}: ${output.slice(-2500)}`)));
  });
}

export async function safeAsset(root, relativePath) {
  const base = await realpath(root);
  const asset = await realpath(path.resolve(root, relativePath));
  const relative = path.relative(base, asset);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('素材路径超出项目目录');
  return asset;
}

export function wavDuration(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') throw new Error('配音输入必须为 PCM WAV 文件');
  let byteRate = 0;
  let sampleBlockAlign = 0;
  let size = 0;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const length = buffer.readUInt32LE(offset + 4);
    if (offset + 8 + length > buffer.length) throw new Error('WAV 文件不完整');
    if (id === 'fmt ') {
      if (length < 16 || buffer.readUInt16LE(offset + 8) !== 1) throw new Error('只支持未压缩 PCM WAV 配音');
      const channels = buffer.readUInt16LE(offset + 10);
      const sampleRate = buffer.readUInt32LE(offset + 12);
      const blockAlign = buffer.readUInt16LE(offset + 20);
      sampleBlockAlign = blockAlign;
      const bits = buffer.readUInt16LE(offset + 22);
      byteRate = buffer.readUInt32LE(offset + 16);
      if (channels < 1 || channels > 8 || ![8, 16, 24, 32].includes(bits) || sampleRate < 1 || sampleRate > 384000 || blockAlign !== channels * bits / 8 || byteRate !== sampleRate * blockAlign) throw new Error('PCM WAV 头部参数不一致');
    }
    if (id === 'data') size += length;
    offset += 8 + length + (length % 2);
  }
  if (!byteRate || !size || size % sampleBlockAlign !== 0) throw new Error('WAV 配音为空或格式无效');
  return size / byteRate;
}

export const audioDuration = async file => wavDuration(await readFile(file));

/**
 * 只读 MP4 头部信息（不依赖 ffmpeg）。
 *
 * moov 可能在文件头（faststart）也可能在尾，所以先读前 1MB，找不到再读尾 8MB。
 * 找不到 mvhd 时返回 null 而不是猜一个时长——猜出来的时长会让帧数校验变成假通过。
 */
export async function mp4Info(file) {
  const {open} = await import('node:fs/promises');
  const handle = await open(file, 'r');
  try {
    const {size} = await handle.stat();
    const read = async (position, length) => {
      const buffer = Buffer.alloc(Math.max(0, Math.min(length, size - position)));
      if (!buffer.length) return Buffer.alloc(0);
      await handle.read(buffer, 0, buffer.length, position);
      return buffer;
    };
    let buffer = await read(0, 1 << 20);
    let base = 0;
    let mvhd = buffer.indexOf(Buffer.from('mvhd'));
    if (mvhd < 0) {
      const tailLength = Math.min(size, 8 << 20);
      buffer = await read(size - tailLength, tailLength);
      base = size - tailLength;
      mvhd = buffer.indexOf(Buffer.from('mvhd'));
    }
    if (mvhd < 0) return null;
    const version = buffer[mvhd + 4];
    let timescale;
    let duration;
    if (version === 1) {
      timescale = buffer.readUInt32BE(mvhd + 24);
      duration = Number(buffer.readBigUInt64BE(mvhd + 28));
    } else {
      timescale = buffer.readUInt32BE(mvhd + 16);
      duration = buffer.readUInt32BE(mvhd + 20);
    }
    if (!timescale) return null;
    const tkhd = buffer.indexOf(Buffer.from('tkhd'));
    let width = null;
    let height = null;
    // tkhd 布局：tag(4) versionFlags(4) creation(4) modification(4) trackId(4) reserved(4)
    // duration(4) reserved(8) layer(2) altGroup(2) volume(2) reserved(2) matrix(36) width(4) height(4)
    // 所以宽高在 tag 起点 +80 / +84；+76 落在变换矩阵上，读出来会是 1.0 的定点数（16384）。
    if (tkhd >= 0 && tkhd + 88 <= buffer.length) {
      const w = buffer.readUInt32BE(tkhd + 80) / 65536;
      const h = buffer.readUInt32BE(tkhd + 84) / 65536;
      if (w > 0 && h > 0 && w < 20000 && h < 20000) { width = Math.round(w); height = Math.round(h); }
    }
    return {durationSeconds: duration / timescale, timescale, duration, width, height, moovOffset: base + mvhd - 4, bytes: size};
  } finally {
    await handle.close();
  }
}

export function srtTime(frame, fps) {
  const ms = Math.round(frame * 1000 / fps);
  return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
}
