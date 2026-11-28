/**
 * 分金表（allocation）。
 *
 * 倒推类解释的最大问题是：观众要在脑子里同时记住"上一轮谁拿了几枚"。
 * 这张表把每一轮的结果**累积**显示出来，当前轮高亮、历史轮压暗，
 * 于是"为什么给他一枚"不再靠听，而是靠看。
 *
 * 纯函数解析：给定进度返回该帧应该显示哪些行、每个格子是什么。
 */
import {z} from 'zod';

const cell = z.number().int().min(0).max(9999).nullable();

export const allocationSchema = z.object({
  type: z.literal('allocation'),
  /** 列名，通常是海盗编号。 */
  columns: z.array(z.string().min(1).max(8)).min(2).max(7),
  rows: z.array(z.object({
    label: z.string().min(1).max(10),
    values: z.array(cell).min(2).max(7),
  }).strict()).min(1).max(6),
  /** 需要强调的行下标；省略则强调最后一行。 */
  highlight: z.number().int().min(0).optional(),
}).strict().superRefine((value, ctx) => {
  value.rows.forEach((row, index) => {
    if (row.values.length !== value.columns.length) ctx.addIssue({code: z.ZodIssueCode.custom, path: ['rows', index, 'values'], message: `第 ${index + 1} 行的格子数必须等于列数 ${value.columns.length}`});
  });
  if (value.highlight !== undefined && value.highlight >= value.rows.length) ctx.addIssue({code: z.ZodIssueCode.custom, path: ['highlight'], message: 'highlight 超出行数'});
});

const clamp01 = value => (value < 0 ? 0 : value > 1 ? 1 : value);
const easeOut = t => 1 - (1 - t) ** 3;

/**
 * @param {object} visual
 * @param {{progress:number, fps?:number, seconds?:number}} options progress 是镜头内进度 0..1
 */
export function allocationFrame(visual, {progress = 0, fps = 30, seconds = 0} = {}) {
  const parsed = allocationSchema.parse(visual);
  const highlight = parsed.highlight ?? parsed.rows.length - 1;
  const p = clamp01(progress);
  const rowCount = parsed.rows.length;
  // 每行占一段窗口：所有行必须在镜头前 45% 内出齐，剩下的时间留给阅读。
  const span = rowCount === 1 ? 0.3 : 0.34 / Math.max(1, rowCount - 1);
  const rows = parsed.rows.map((row, index) => {
    const start = 0.04 + index * span;
    const t = easeOut(clamp01((p - start) / Math.min(0.14, span)));
    return {
      label: row.label,
      index,
      visible: t > 0,
      t,
      emphasis: index === highlight,
      historical: index < highlight,
      cells: row.values.map(value => ({
        value,
        text: value === null ? '—' : String(value),
        zero: value === 0,
        // 数字不做补间：定格时若显示 96（实际 99）会被当成算错。
        count: value,
      })),
    };
  });
  return {
    columns: parsed.columns,
    rows,
    highlight,
    progress: p,
    seconds,
    frame: Math.round(seconds * fps),
  };
}

export function validateAllocation() {
  const sample = {
    type: 'allocation',
    columns: ['第一号', '第二号', '第三号'],
    rows: [{label: '两人', values: [null, 100, 0]}, {label: '三人', values: [99, 0, 1]}],
  };
  allocationSchema.parse(sample);
  return {ok: true};
}
