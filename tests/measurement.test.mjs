import test from 'node:test';
import assert from 'node:assert/strict';
import {z} from 'zod';
import {measurementSchema, validateMeasurement, measurementState} from '../engine/measurement.mjs';

const fixture = () => ({
  type: 'measurement',
  objectLabel: '同一块布',
  unitLabel: '单位',
  objectLength: 24,
  rulers: [
    {label: '甲尺', unitLength: 4},
    {label: '乙尺', unitLength: 6},
  ],
  standardUnitLength: 5,
  events: [
    {action: 'compare', atSeconds: 1, transitionSeconds: 2},
    {action: 'standardize', atSeconds: 4, transitionSeconds: 2},
    {action: 'conclude', atSeconds: 7, transitionSeconds: 2},
  ],
});
const set = (object, path, value) => {
  const keys = path.split('.');
  const key = keys.pop();
  keys.reduce((part, name) => part[name], object)[key] = value;
};
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

test('strict object schema supports discriminated unions and defaults without mutation', () => {
  const visual = fixture();
  visual.events.forEach(event => delete event.transitionSeconds);
  const before = structuredClone(visual);
  const parsed = measurementSchema.parse(visual);
  assert.ok(measurementSchema instanceof z.ZodObject);
  assert.deepEqual(parsed.events.map(event => event.transitionSeconds), [1, 1, 1]);
  assert.deepEqual(visual, before);
  const union = z.discriminatedUnion('type', [measurementSchema, z.object({type: z.literal('other')}).strict()]);
  assert.deepEqual(union.parse(visual), parsed);
  assert.deepEqual(union.parse({type: 'other'}), {type: 'other'});
  assert.deepEqual(validateMeasurement(visual, 8), []);
  assert.equal(measurementState(visual, 5).standardProgress, 1);
});

test('unknown fields are rejected at every object level', () => {
  for (const path of ['unknown', 'rulers.0.unknown', 'rulers.1.unknown', 'events.0.unknown', 'events.1.unknown', 'events.2.unknown']) {
    const visual = fixture();
    set(visual, path, true);
    assert.equal(measurementSchema.safeParse(visual).success, false, path);
    assert.ok(validateMeasurement(visual, 9).some(error => error.includes('unknown')), path);
    assert.throws(() => measurementState(visual, 0), z.ZodError);
  }
});

test('all non-default fields are required and malformed visuals return error strings', () => {
  for (const path of [
    'type', 'objectLabel', 'unitLabel', 'objectLength', 'rulers', 'standardUnitLength', 'events',
    'rulers.0.label', 'rulers.1.unitLength', 'events.0.action', 'events.1.atSeconds',
  ]) {
    const visual = fixture();
    set(visual, path, undefined);
    assert.equal(measurementSchema.safeParse(visual).success, false, path);
    assert.ok(validateMeasurement(visual, 9).length > 0, path);
  }
  for (const visual of [undefined, null, {}, [], 'measurement', 1, false, {...fixture(), type: 'diagram'}]) {
    const errors = validateMeasurement(visual, 9);
    assert.ok(errors.length > 0);
    assert.ok(errors.every(error => typeof error === 'string' && error.length > 0));
    assert.throws(() => measurementState(visual, 0), z.ZodError);
  }
});

test('exactly two rulers and three events are required', () => {
  for (const [key, required] of [['rulers', 2], ['events', 3]]) {
    for (const count of [0, 1, 2, 3, 4]) {
      const visual = fixture();
      visual[key] = Array.from({length: count}, () => structuredClone(visual[key][0]));
      assert.equal(measurementSchema.safeParse(visual).success, count === required, `${key}: ${count}`);
    }
    for (const value of [null, {}, 'items', [null, null, null]]) {
      const visual = fixture();
      visual[key] = value;
      assert.equal(measurementSchema.safeParse(visual).success, false, key);
    }
  }
});

test('text length counts Unicode characters, trims spaces and rejects blank or non-string text', () => {
  for (const [path, max] of [['objectLabel', 12], ['unitLabel', 4], ['rulers.0.label', 10], ['rulers.1.label', 10]]) {
    for (const count of [0, 1, max, max + 1]) {
      const visual = fixture();
      set(visual, path, '𠮷'.repeat(count));
      assert.equal(measurementSchema.safeParse(visual).success, count >= 1 && count <= max, `${path}: ${count}`);
    }
    for (const value of [' ', '　 ', null, 123, false]) {
      const visual = fixture();
      set(visual, path, value);
      assert.equal(measurementSchema.safeParse(visual).success, false, path);
    }
  }
  const visual = fixture();
  visual.objectLabel = '  同一块布  ';
  visual.unitLabel = ' 单位 ';
  visual.rulers[0].label = ' 甲尺 ';
  const parsed = measurementSchema.parse(visual);
  assert.equal(parsed.objectLabel, '同一块布');
  assert.equal(parsed.unitLabel, '单位');
  assert.equal(parsed.rulers[0].label, '甲尺');
});

test('all text rejects embedded and leading/trailing line breaks before trimming', () => {
  for (const path of ['objectLabel', 'unitLabel', 'rulers.0.label', 'rulers.1.label']) {
    for (const newline of ['\n', '\r', '\r\n', '\v', '\f', '\u0085', '\u2028', '\u2029']) {
      for (const value of [`甲${newline}乙`, `${newline}甲`, `甲${newline}`]) {
        const visual = fixture();
        set(visual, path, value);
        assert.equal(measurementSchema.safeParse(visual).success, false, `${path}: ${JSON.stringify(value)}`);
        assert.ok(validateMeasurement(visual, 9).some(error => error.includes(path) && error.includes('换行')));
      }
    }
  }
});

test('all lengths enforce finite inclusive 1..1000 without coercion', () => {
  for (const path of ['objectLength', 'standardUnitLength', 'rulers.0.unitLength', 'rulers.1.unitLength']) {
    for (const value of [1, 1.25, 999.5, 1000]) {
      const visual = fixture();
      set(visual, path, value);
      assert.equal(measurementSchema.safeParse(visual).success, true, `${path}: ${value}`);
    }
    for (const value of [-1, 0, 0.999, 1000.001, NaN, Infinity, -Infinity, '5', null, false]) {
      const visual = fixture();
      set(visual, path, value);
      assert.equal(measurementSchema.safeParse(visual).success, false, `${path}: ${value}`);
      assert.ok(validateMeasurement(visual, 9).some(error => error.includes(path)));
    }
  }
});

test('event actions and numeric bounds are enforced for every event', () => {
  for (let index = 0; index < 3; index++) {
    for (const [key, valid, invalid] of [
      ['action', ['compare', 'standardize', 'conclude'], ['', 'setup', 'Compare', 'standardise', null]],
      ['atSeconds', [0, 0.1, Number.MAX_VALUE], [-0.001, NaN, Infinity, -Infinity, '1', null]],
      ['transitionSeconds', [0.3, 1.25, 3], [0, -1, 0.2999, 3.0001, NaN, Infinity, -Infinity, '1', null]],
    ]) {
      for (const [values, success] of [[valid, true], [invalid, false]]) {
        for (const value of values) {
          const visual = fixture();
          visual.events[index][key] = value;
          assert.equal(measurementSchema.safeParse(visual).success, success, `${index}.${key}: ${value}`);
          if (!success) assert.ok(validateMeasurement(visual, 9).some(error => error.includes(`events.${index}.${key}`)));
        }
      }
    }
  }
});

test('duration must be a finite positive number even when the visual is malformed', () => {
  for (const duration of [0, -1, NaN, Infinity, -Infinity, '9', null, undefined, false]) {
    for (const visual of [fixture(), null]) {
      assert.ok(validateMeasurement(visual, duration).some(error => error.startsWith('durationSeconds:')));
    }
  }
  assert.deepEqual(validateMeasurement(fixture(), 9), []);
  assert.deepEqual(validateMeasurement(fixture(), 100), []);
});

test('relational validation, not schema parsing, enforces exactly compare/standardize/conclude order', () => {
  const expected = ['compare', 'standardize', 'conclude'];
  for (const first of expected) {
    for (const second of expected) {
      for (const third of expected) {
        const visual = fixture();
        const actions = [first, second, third];
        visual.events.forEach((event, index) => { event.action = actions[index]; });
        assert.ok(measurementSchema.safeParse(visual).success);
        const ordered = actions.every((action, index) => action === expected[index]);
        assert.equal(validateMeasurement(visual, 9).some(error => error.includes('.action')), !ordered);
      }
    }
  }
});

test('initial ruler units must differ but labels and a standard matching one initial unit are allowed', () => {
  const visual = fixture();
  visual.rulers[1].unitLength = visual.rulers[0].unitLength;
  assert.ok(measurementSchema.safeParse(visual).success);
  assert.ok(validateMeasurement(visual, 9).some(error => /必须不同/.test(error)));
  visual.rulers[1].unitLength = 6;
  visual.rulers[1].label = visual.rulers[0].label;
  for (const standard of [4, 6]) {
    visual.standardUnitLength = standard;
    assert.deepEqual(validateMeasurement(visual, 9), []);
  }
});

test('both initial readings and the standard reading have inclusive 2..12 bounds', () => {
  for (const path of ['rulers.0.unitLength', 'rulers.1.unitLength', 'standardUnitLength']) {
    for (const [unitLength, valid] of [[2, true], [12, true], [2.25, true], [1.9999, false], [12.0001, false]]) {
      const visual = fixture();
      set(visual, path, unitLength);
      assert.ok(measurementSchema.safeParse(visual).success);
      const errors = validateMeasurement(visual, 9);
      assert.equal(errors.length === 0, valid, `${path}: ${unitLength}`);
      if (!valid) assert.ok(errors.some(error => error.startsWith(`${path}:`) && error.includes('2–12')));
    }
  }
  const visual = fixture();
  visual.rulers[0].unitLength = 1;
  visual.rulers[1].unitLength = 24;
  visual.standardUnitLength = 100;
  assert.equal(validateMeasurement(visual, 9).filter(error => error.includes('2–12')).length, 3);
});

test('fractional lengths and readings stay fractional rather than implying integer counts', () => {
  const visual = fixture();
  visual.objectLength = 27.5;
  visual.rulers[0].unitLength = 4.4;
  visual.rulers[1].unitLength = 6.25;
  visual.standardUnitLength = 5.5;
  assert.deepEqual(validateMeasurement(visual, 9), []);
  const start = measurementState(visual, -1);
  close(start.rulers[0].reading, 6.25);
  close(start.rulers[1].reading, 4.4);
  assert.equal(start.objectLength, 27.5);
  const end = measurementState(visual, 6);
  assert.deepEqual(end.rulers.map(ruler => ruler.unitLength), [5.5, 5.5]);
  assert.deepEqual(end.rulers.map(ruler => ruler.reading), [5, 5]);
  assert.equal(measurementState(fixture(), 6).rulers[0].reading, 4.8);
});

test('events may touch or have gaps, but may not overlap or run backwards', () => {
  const visual = fixture();
  visual.events[1].atSeconds = 3;
  visual.events[2].atSeconds = 5;
  assert.deepEqual(validateMeasurement(visual, 7), []);
  for (const [index, start] of [[1, 1], [1, 2.999999], [1, 0], [2, 4.999999], [2, 0]]) {
    const candidate = structuredClone(visual);
    candidate.events[index].atSeconds = start;
    assert.ok(validateMeasurement(candidate, 9).some(error => error.includes(`events.${index}.atSeconds`) && error.includes('重叠')));
  }
  visual.events.forEach(event => delete event.transitionSeconds);
  visual.events[1].atSeconds = 1.5;
  assert.ok(validateMeasurement(visual, 9).some(error => error.includes('重叠')));
});

test('every event must complete inside the scene, including default transitions and one-frame overruns', () => {
  for (let index = 0; index < 3; index++) {
    const visual = fixture();
    visual.events[index].atSeconds = 10;
    assert.ok(validateMeasurement(visual, 9).some(error => error.startsWith(`events.${index}:`) && error.includes('完成时刻')));
  }
  for (const fps of [24, 30, 60, 120]) {
    assert.ok(validateMeasurement(fixture(), 9 - 1 / fps).some(error => error.includes('完成时刻')));
  }
  assert.ok(validateMeasurement(fixture(), 9 - 1e-6).some(error => error.includes('完成时刻')));
  const visual = fixture();
  visual.events.forEach(event => delete event.transitionSeconds);
  assert.deepEqual(validateMeasurement(visual, 8), []);
  assert.ok(validateMeasurement(visual, 8 - 1 / 30).some(error => error.includes('完成时刻')));
});

test('decimal touching and completion boundaries tolerate arithmetic noise but not a frame', () => {
  const visual = fixture();
  visual.events = [
    {action: 'compare', atSeconds: 0.2, transitionSeconds: 0.4},
    {action: 'standardize', atSeconds: 0.6, transitionSeconds: 0.3},
    {action: 'conclude', atSeconds: 0.9, transitionSeconds: 0.4},
  ];
  assert.deepEqual(validateMeasurement(visual, 1.3), []);
  assert.ok(validateMeasurement(visual, 1.3 - 1 / 30).some(error => error.includes('完成时刻')));
  assert.equal(measurementState(visual, 0.6).compareProgress, 1);
  assert.equal(measurementState(visual, 0.9).standardProgress, 1);
  assert.equal(measurementState(visual, 1.3).conclusionProgress, 1);
  for (const [end, key] of [[0.6, 'compareProgress'], [0.9, 'standardProgress'], [1.3, 'conclusionProgress']]) {
    assert.ok(measurementState(visual, end - 1e-6)[key] < 1, key);
    assert.ok(measurementState(visual, end - 1 / 30)[key] < 1, key);
  }
  visual.events[1].atSeconds -= 1 / 30;
  assert.ok(validateMeasurement(visual, 1.3).some(error => error.includes('重叠')));
});

test('phase starts at each event and persists through gaps; progress is clamped and endpoints exact', () => {
  const visual = fixture();
  const expectations = [
    [-1, 'setup', 0, 0, 0],
    [0, 'setup', 0, 0, 0],
    [0.999, 'setup', 0, 0, 0],
    [1, 'compare', 0, 0, 0],
    [1.5, 'compare', 0.25, 0, 0],
    [2, 'compare', 0.5, 0, 0],
    [2.5, 'compare', 0.75, 0, 0],
    [3, 'compare', 1, 0, 0],
    [3.5, 'compare', 1, 0, 0],
    [4, 'standardize', 1, 0, 0],
    [4.5, 'standardize', 1, 0.15625, 0],
    [5, 'standardize', 1, 0.5, 0],
    [5.5, 'standardize', 1, 0.84375, 0],
    [6, 'standardize', 1, 1, 0],
    [6.5, 'standardize', 1, 1, 0],
    [7, 'conclude', 1, 1, 0],
    [7.5, 'conclude', 1, 1, 0.25],
    [8, 'conclude', 1, 1, 0.5],
    [8.5, 'conclude', 1, 1, 0.75],
    [9, 'conclude', 1, 1, 1],
    [100, 'conclude', 1, 1, 1],
    [Number.MAX_VALUE, 'conclude', 1, 1, 1],
  ];
  for (const [seconds, phase, compareProgress, standardProgress, conclusionProgress] of expectations) {
    const state = measurementState(visual, seconds);
    assert.deepEqual({phase: state.phase, compareProgress: state.compareProgress, standardProgress: state.standardProgress, conclusionProgress: state.conclusionProgress},
      {phase, compareProgress, standardProgress, conclusionProgress}, `at ${seconds}`);
    assert.equal(state.objectLength, 24);
    assert.deepEqual(state.rulers.map(ruler => ruler.label), ['甲尺', '乙尺']);
    assert.equal(state.matched, standardProgress === 1);
  }
});

test('negative seek times remain setup even when compare starts at zero', () => {
  const visual = fixture();
  visual.events[0].atSeconds = 0;
  for (const seconds of [-Number.MAX_VALUE, -1, -Number.EPSILON, -Number.MIN_VALUE]) {
    const state = measurementState(visual, seconds);
    assert.equal(state.phase, 'setup');
    assert.deepEqual([state.compareProgress, state.standardProgress, state.conclusionProgress], [0, 0, 0]);
    assert.deepEqual(state.rulers.map(ruler => ruler.unitLength), [4, 6]);
    assert.equal(state.matched, false);
  }
  assert.equal(measurementState(visual, 0).phase, 'compare');
  assert.equal(measurementState(visual, 0).compareProgress, 0);
});

test('both ruler units interpolate in either direction using smoothstep, with exact standard endpoints', () => {
  const visual = fixture();
  for (const standard of [2.5, 4, 5, 6, 8.25]) {
    visual.standardUnitLength = standard;
    assert.deepEqual(validateMeasurement(visual, 9), []);
    for (const [seconds, progress] of [[4, 0], [4.5, 0.15625], [5, 0.5], [5.5, 0.84375], [6, 1], [100, 1]]) {
      const state = measurementState(visual, seconds);
      assert.equal(state.standardProgress, progress);
      state.rulers.forEach((ruler, index) => {
        const initial = visual.rulers[index].unitLength;
        const expected = progress === 1 ? standard : initial + (standard - initial) * progress;
        assert.equal(ruler.unitLength, expected);
        assert.equal(ruler.reading, visual.objectLength / ruler.unitLength);
        assert.ok(ruler.unitLength >= Math.min(initial, standard) && ruler.unitLength <= Math.max(initial, standard));
      });
      assert.equal(state.matched, progress === 1);
    }
  }
  visual.objectLength = 999;
  visual.rulers[0].unitLength = 333.333333333;
  visual.rulers[1].unitLength = 111.111111111;
  visual.standardUnitLength = 99.9;
  assert.deepEqual(validateMeasurement(visual, 9), []);
  assert.deepEqual(measurementState(visual, 6).rulers.map(ruler => ruler.unitLength), [99.9, 99.9]);
});

test('readings vary inversely with units while the object stays fixed, then match exactly', () => {
  const visual = fixture();
  let previous = measurementState(visual, 4);
  for (let frame = 1; frame <= 120; frame++) {
    const state = measurementState(visual, 4 + frame / 60);
    assert.equal(state.objectLength, visual.objectLength);
    assert.ok(state.rulers[0].unitLength >= previous.rulers[0].unitLength);
    assert.ok(state.rulers[0].reading <= previous.rulers[0].reading);
    assert.ok(state.rulers[1].unitLength <= previous.rulers[1].unitLength);
    assert.ok(state.rulers[1].reading >= previous.rulers[1].reading);
    close(state.rulers[0].reading / state.rulers[1].reading, state.rulers[1].unitLength / state.rulers[0].unitLength);
    for (const ruler of state.rulers) {
      assert.equal(ruler.reading, visual.objectLength / ruler.unitLength);
      close(ruler.reading * ruler.unitLength, visual.objectLength);
      assert.ok(ruler.reading >= 2 && ruler.reading <= 12);
    }
    assert.equal(state.matched, frame === 120);
    previous = state;
  }
  assert.equal(previous.rulers[0].unitLength, previous.rulers[1].unitLength);
  assert.equal(previous.rulers[0].reading, previous.rulers[1].reading);
  assert.equal(previous.rulers[0].reading, 4.8);
});

test('all APIs preserve frozen input; state is seekable and independent of previous outputs', () => {
  const candidate = fixture();
  delete candidate.events[0].transitionSeconds;
  const visual = freeze(candidate);
  const before = structuredClone(visual);
  measurementSchema.parse(visual);
  assert.deepEqual(validateMeasurement(visual, 9), []);
  const baseline = measurementState(visual, 4.5);
  const times = [8, -1, 4.5, 1, 100, 5.5, 0, 4.5, 7];
  const states = times.map(seconds => measurementState(visual, seconds));
  for (let index = times.length - 1; index >= 0; index--) {
    assert.deepEqual(measurementState(visual, times[index]), states[index]);
  }
  assert.deepEqual(visual, before);
  const mutated = measurementState(visual, 4.5);
  mutated.objectLength = 1;
  mutated.rulers[0].unitLength = 1000;
  mutated.rulers[0].reading = 0;
  mutated.rulers[0].label = '不同';
  mutated.rulers.push({label: '额外', unitLength: 1, reading: 1});
  assert.deepEqual(measurementState(visual, 4.5), baseline);
  assert.deepEqual(visual, before);
});

test('state rejects nonfinite or nonnumeric seek times', () => {
  for (const seconds of [NaN, Infinity, -Infinity, '2', undefined, null, false, {}]) {
    assert.throws(() => measurementState(fixture(), seconds), RangeError);
  }
});
