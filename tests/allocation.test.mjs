import test from 'node:test';
import assert from 'node:assert/strict';

import {allocationSchema, allocationFrame, validateAllocation} from '../engine/allocation.mjs';
import {renderBed, MUSIC_PRESETS} from '../engine/music.mjs';
import {wavDuration} from '../engine/io.mjs';
import {resolveTheme, getStylePack, STYLE_IDS} from '../engine/styles.mjs';

const table = rows => ({
  type: 'allocation',
  columns: ['第一号', '第二号', '第三号', '第四号', '第五号'],
  rows,
});

const FOUR_ROWS = [
  {label: '两人', values: [null, null, null, 100, 0]},
  {label: '三人', values: [null, null, 99, 0, 1]},
  {label: '四人', values: [null, 99, 0, 1, 0]},
  {label: '五人', values: [98, 0, 1, 0, 1]},
];

test('分金表 schema 要求每行格子数与列数一致', () => {
  assert.equal(allocationSchema.safeParse(table(FOUR_ROWS)).success, true);
  const bad = allocationSchema.safeParse(table([{label: '两人', values: [1, 2]}]));
  assert.equal(bad.success, false);
  assert.match(bad.error.issues[0].message, /格子数/);
  assert.equal(allocationSchema.safeParse(table([])).success, false);
  assert.equal(allocationSchema.safeParse({type: 'allocation', columns: ['a'], rows: [{label: 'x', values: [1]}]}).success, false);
});

test('highlight 超出行数时报错', () => {
  const result = allocationSchema.safeParse({...table(FOUR_ROWS), highlight: 9});
  assert.equal(result.success, false);
});

test('数字不做补间：任何进度下显示的都与配置值一致', () => {
  for (const progress of [0.05, 0.15, 0.3, 0.5, 0.9]) {
    const frame = allocationFrame(table(FOUR_ROWS), {progress});
    for (const [rowIndex, row] of frame.rows.entries()) {
      row.cells.forEach((cell, cellIndex) => {
        assert.equal(cell.count, FOUR_ROWS[rowIndex].values[cellIndex], `progress=${progress} 第 ${rowIndex} 行第 ${cellIndex} 格`);
      });
    }
  }
});

test('所有行在镜头前 45% 内出齐，留给阅读的时间足够', () => {
  const frame = allocationFrame(table(FOUR_ROWS), {progress: 0.45});
  for (const row of frame.rows) {
    assert.ok(row.visible, `${row.label} 在 45% 处仍不可见`);
    assert.ok(row.t > 0.9, `${row.label} 在 45% 处尚未完成入场（t=${row.t.toFixed(2)}）`);
  }
});

test('初始进度下不显示任何行，避免提前剧透', () => {
  const frame = allocationFrame(table(FOUR_ROWS), {progress: 0});
  assert.ok(frame.rows.every(row => !row.visible));
});

test('最后一行默认被高亮，历史行标记为 historical', () => {
  const frame = allocationFrame(table(FOUR_ROWS), {progress: 0.6});
  assert.equal(frame.highlight, 3);
  assert.equal(frame.rows[3].emphasis, true);
  assert.equal(frame.rows[0].historical, true);
  assert.equal(frame.rows[3].historical, false);
});

test('显式 highlight 覆盖默认值', () => {
  const frame = allocationFrame({...table(FOUR_ROWS), highlight: 1}, {progress: 0.6});
  assert.equal(frame.highlight, 1);
  assert.equal(frame.rows[1].emphasis, true);
  assert.equal(frame.rows[3].emphasis, false);
});

test('空值渲染成占位符，零值被单独标记', () => {
  const frame = allocationFrame(table([{label: '两人', values: [null, null, null, 0, 100]}]), {progress: 1});
  const cells = frame.rows[0].cells;
  assert.equal(cells[0].text, '—');
  assert.equal(cells[3].zero, true);
  assert.equal(cells[4].zero, false);
});

test('自检与单行表格可用', () => {
  assert.deepEqual(validateAllocation(), {ok: true});
  const frame = allocationFrame(table([{label: '两人', values: [null, null, null, 100, 0]}]), {progress: 0.5});
  assert.equal(frame.rows.length, 1);
  assert.ok(frame.rows[0].visible);
});

test('配乐生成合法 WAV，时长与请求一致', () => {
  const buffer = renderBed({durationSeconds: 3, bpm: 96, sampleRate: 22050});
  assert.equal(buffer.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buffer.toString('ascii', 8, 12), 'WAVE');
  assert.ok(Math.abs(wavDuration(buffer) - 3) < 1e-6);
});

test('配乐是确定性的：同参数两次生成完全一致', () => {
  const a = renderBed({durationSeconds: 2, bpm: 100, sampleRate: 22050});
  const b = renderBed({durationSeconds: 2, bpm: 100, sampleRate: 22050});
  assert.ok(a.equals(b));
});

test('配乐不是静音，且峰值受限不削波', () => {
  const buffer = renderBed({durationSeconds: 2, bpm: 96, sampleRate: 22050, level: 0.5});
  let peak = 0;
  let energy = 0;
  for (let i = 44; i + 1 < buffer.length; i += 2) {
    const value = Math.abs(buffer.readInt16LE(i));
    peak = Math.max(peak, value);
    energy += value;
  }
  assert.ok(energy > 0, '配乐不应是纯静音');
  assert.ok(peak <= 32767);
  assert.ok(peak / 32767 <= 0.55, `峰值 ${peak / 32767} 应受控`);
});

test('配乐参数校验', () => {
  assert.throws(() => renderBed({durationSeconds: 0}), /durationSeconds/);
  assert.throws(() => renderBed({durationSeconds: 5, bpm: 500}), /bpm/);
  assert.deepEqual(Object.keys(MUSIC_PRESETS), ['bed', 'calm', 'drive']);
});

test('高级风格包使用 Claude 实测 token', () => {
  const atelier = getStylePack('atelier');
  assert.equal(atelier.palette.background, '#F0EEE6');
  assert.equal(atelier.palette.foreground, '#141413');
  assert.equal(atelier.palette.accent, '#D97757');
  assert.equal(atelier.palette.muted, '#5E5D59');
  assert.equal(atelier.palette.secondary, '#788C5D');
  assert.equal(atelier.motion.ease, 'cubic-bezier(0.16, 1, 0.3, 1)');
  assert.ok(atelier.surface.corners >= 12);
  const theme = resolveTheme({pack: 'atelier'});
  assert.equal(theme.composition.anchor, 'overlay');
  assert.ok(STYLE_IDS.includes('atelier') && STYLE_IDS.includes('ink-coral') && STYLE_IDS.includes('gallery'));
});
