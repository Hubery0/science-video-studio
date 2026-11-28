import {z} from 'zod';

const text = max => z.string()
  .refine(value => !/[\r\n\v\f\u0085\u2028\u2029]/u.test(value), '文字不得包含换行')
  .transform(value => value.trim())
  .refine(value => [...value].length >= 1 && [...value].length <= max, `文字长度必须为 1–${max} 字`);
const length = z.number().finite().min(1).max(1000);
const actions = ['compare', 'standardize', 'conclude'];

// Keep cross-field checks outside the object so it can join a discriminated union.
export const measurementSchema = z.object({
  type: z.literal('measurement'),
  objectLabel: text(12),
  unitLabel: text(4),
  objectLength: length,
  rulers: z.array(z.object({
    label: text(10),
    unitLength: length,
  }).strict()).length(2),
  standardUnitLength: length,
  events: z.array(z.object({
    action: z.enum(actions),
    atSeconds: z.number().finite().nonnegative(),
    transitionSeconds: z.number().finite().min(0.3).max(3).default(1),
  }).strict()).length(3),
}).strict();

const timeTolerance = (a, b) => Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b)) * 4;

/** @param {unknown} visual @param {number} durationSeconds @returns {string[]} */
export function validateMeasurement(visual, durationSeconds) {
  const errors = [];
  const validDuration = Number.isFinite(durationSeconds) && durationSeconds > 0;
  if (!validDuration) errors.push('durationSeconds: 镜头时长必须是有限正数');
  const parsed = measurementSchema.safeParse(visual);
  if (!parsed.success) {
    return [...errors, ...parsed.error.issues.map(issue => `${issue.path.join('.') || 'visual'}: ${issue.message}`)];
  }
  const {objectLength, rulers, standardUnitLength, events} = parsed.data;
  if (rulers[0].unitLength === rulers[1].unitLength) {
    errors.push('rulers: 两把初始尺的 unitLength 必须不同');
  }
  const checkReading = (unitLength, path) => {
    const reading = objectLength / unitLength;
    if (reading < 2 || reading > 12) errors.push(`${path}: objectLength/unitLength 必须在 2–12 之间（允许小数）`);
  };
  rulers.forEach((ruler, i) => checkReading(ruler.unitLength, `rulers.${i}.unitLength`));
  checkReading(standardUnitLength, 'standardUnitLength');
  events.forEach((event, i) => {
    if (event.action !== actions[i]) errors.push(`events.${i}.action: 事件顺序必须为 compare/standardize/conclude`);
    if (i > 0) {
      const previousEnd = events[i - 1].atSeconds + events[i - 1].transitionSeconds;
      if (previousEnd - event.atSeconds > timeTolerance(previousEnd, event.atSeconds)) {
        errors.push(`events.${i}.atSeconds: 事件必须按时间顺序排列且不能重叠`);
      }
    }
    const end = event.atSeconds + event.transitionSeconds;
    if (validDuration && end - durationSeconds > timeTolerance(end, durationSeconds)) {
      errors.push(`events.${i}: 事件完成时刻超出镜头时长`);
    }
  });
  return errors;
}

const eventProgress = (event, seconds) => {
  if (seconds < event.atSeconds) return 0;
  const end = event.atSeconds + event.transitionSeconds;
  if (seconds >= end - timeTolerance(seconds, end)) return 1;
  return Math.max(0, Math.min(1, (seconds - event.atSeconds) / event.transitionSeconds));
};

/** @param {z.input<typeof measurementSchema>} visual @param {number} seconds */
export function measurementState(visual, seconds) {
  if (!Number.isFinite(seconds)) throw new RangeError('seconds 必须是有限数值');
  const measurement = measurementSchema.parse(visual);
  const [compare, standardize, conclude] = measurement.events;
  const compareProgress = eventProgress(compare, seconds);
  const linearStandardProgress = eventProgress(standardize, seconds);
  const standardProgress = linearStandardProgress * linearStandardProgress * (3 - 2 * linearStandardProgress);
  const conclusionProgress = eventProgress(conclude, seconds);
  const phase = seconds >= conclude.atSeconds ? 'conclude'
    : seconds >= standardize.atSeconds ? 'standardize'
      : seconds >= compare.atSeconds ? 'compare' : 'setup';
  return {
    phase,
    compareProgress,
    standardProgress,
    conclusionProgress,
    objectLength: measurement.objectLength,
    rulers: measurement.rulers.map(ruler => {
      // Assign the endpoint directly so both units are exactly equal on completion.
      const unitLength = standardProgress === 1 ? measurement.standardUnitLength
        : ruler.unitLength + (measurement.standardUnitLength - ruler.unitLength) * standardProgress;
      return {label: ruler.label, unitLength, reading: measurement.objectLength / unitLength};
    }),
    matched: standardProgress === 1,
  };
}
