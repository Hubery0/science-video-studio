/**
 * 节拍网格（beat grid）。
 *
 * 全片唯一的节奏时间源：画面卡点、字幕入场、音效打击点、转场，都从这张表推导，
 * 不允许各处各自用"每 12 帧"之类的魔法数。BPM 是参数，不是常量。
 */

const clampInt = (value, min, max, name) => {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${name} 必须位于 ${min}–${max}，收到 ${value}`);
  return value;
};

/**
 * @param {{fps:number, bpm:number, beatsOffset?:number, beatsPerBar?:number, durationInFrames:number}} input
 */
export function beatGrid({fps, bpm, beatsOffset = 0, beatsPerBar = 4, durationInFrames}) {
  clampInt(fps, 1, 120, 'fps');
  clampInt(bpm, 40, 240, 'bpm');
  clampInt(beatsPerBar, 1, 12, 'beatsPerBar');
  if (!Number.isFinite(durationInFrames) || durationInFrames <= 0) throw new Error('durationInFrames 必须为正数');
  if (!Number.isFinite(beatsOffset) || beatsOffset < 0 || beatsOffset >= 1) throw new Error('beatsOffset 必须位于 [0,1)');
  const beatFrames = (60 / bpm) * fps;
  const barFrames = beatFrames * beatsPerBar;
  const beats = [];
  for (let index = 0; ; index += 1) {
    const frame = beatsOffset * beatFrames + index * beatFrames;
    if (frame > durationInFrames) break;
    beats.push({
      index,
      frame: Math.round(frame),
      exactFrame: frame,
      seconds: frame / fps,
      bar: Math.floor(index / beatsPerBar) + 1,
      beatInBar: (index % beatsPerBar) + 1,
      downbeat: index % beatsPerBar === 0,
    });
  }
  return {
    fps, bpm, beatsPerBar, beatsOffset, durationInFrames,
    beatFrames, barFrames, beatSeconds: 60 / bpm, barSeconds: (60 / bpm) * beatsPerBar,
    beats,
    downbeats: beats.filter(b => b.downbeat).map(b => b.frame),
  };
}

/** 把任意帧吸附到网格；mode 决定向前、向后还是就近，越界时夹到 0..durationInFrames-1。 */
export function snapToBeat(frame, grid, mode = 'nearest') {
  if (!['nearest', 'floor', 'ceil'].includes(mode)) throw new Error(`未知吸附模式: ${mode}`);
  const max = grid.durationInFrames - 1;
  if (Math.abs(grid.beatFrames - Math.round(grid.beatFrames)) < 1e-9 && mode === 'nearest') {
    // 整数拍长可以走闭式解，避免长视频里逐拍扫描。
    const relative = frame - grid.beatsOffset * grid.beatFrames;
    const index = Math.round(relative / grid.beatFrames);
    return Math.min(max, Math.max(0, Math.round(grid.beatsOffset * grid.beatFrames + index * grid.beatFrames)));
  }
  const candidates = grid.beats.map(b => b.frame);
  if (!candidates.length) return Math.min(max, Math.max(0, Math.round(frame)));
  if (mode === 'floor') {
    const found = [...candidates].reverse().find(f => f <= frame);
    return found ?? 0;
  }
  if (mode === 'ceil') return candidates.find(f => f >= frame) ?? max;
  return candidates.reduce((best, f) => (Math.abs(f - frame) < Math.abs(best - frame) ? f : best), candidates[0]);
}

/**
 * 具名 cue 表：把"叙事标记"映到帧号，输出给画面与音频共用。
 * marks 形如 {hook: 0.5, payoff: 2.25}，值为小节数（可含小数，0.5 表示半小节）。
 */
export function cueTable(grid, marks = {}) {
  const frames = {};
  for (const [name, barPosition] of Object.entries(marks)) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`cue 名称必须为小写短横线格式: ${name}`);
    if (!Number.isFinite(barPosition) || barPosition < 0) throw new Error(`cue ${name} 的小节位置必须为非负数`);
    const frame = Math.round(barPosition * grid.barFrames + grid.beatsOffset * grid.beatFrames);
    if (frame >= grid.durationInFrames) throw new Error(`cue ${name} 落在片长之外（第 ${frame} 帧 ≥ ${grid.durationInFrames}）`);
    frames[name] = {frame, seconds: frame / grid.fps, bar: barPosition};
  }
  return {fps: grid.fps, bpm: grid.bpm, beatsPerBar: grid.beatsPerBar, durationInFrames: grid.durationInFrames, frames};
}

/** 卡点冲击包：短促、可叠加，用于强拍上的强调而不是整段动画。 */
export function impactAt(frame, atFrame, {kind = 'scale', frames = 10} = {}) {
  const elapsed = frame - atFrame;
  if (elapsed < 0 || elapsed > frames) return null;
  const t = elapsed / frames;
  const decay = (1 - t) ** 2;
  if (kind === 'flash') return {flash: decay};
  if (kind === 'shake') return {shake: decay * 14 * (elapsed % 2 ? 1 : -1)};
  if (kind === 'zoom') return {scale: 1 + 0.13 * decay};
  return {scale: 1 + 0.08 * decay, opacity: 0.85 + 0.15 * (1 - decay)};
}
