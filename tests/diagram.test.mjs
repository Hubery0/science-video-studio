import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {diagramSchema, validateDiagram, diagramState} from '../engine/diagram.mjs';

const fixture = () => ({
  type: 'diagram',
  nodes: [
    {id: 'input', label: '输入条件', detail: '条件改变', x: 0.15, y: 0.25},
    {id: 'process', label: '中间机制', detail: '关系逐步展开', x: 0.5, y: 0.65},
    {id: 'output', label: '结果', x: 0.85, y: 0.25},
  ],
  edges: [
    {id: 'first', from: 'input', to: 'process', label: '影响'},
    {id: 'second', from: 'process', to: 'output', label: '导致'},
    {id: 'context', from: 'input', to: 'output'},
  ],
  events: [
    {atSeconds: 1, edgeId: 'first', travelSeconds: 2},
    {atSeconds: 4, edgeId: 'second'},
    {atSeconds: 6, edgeId: 'first', travelSeconds: 0.5},
  ],
});
const progress = state => Object.fromEntries(state.edges.map(edge => [edge.id, edge.progress]));

const source = await readFile(new URL('../video/diagram.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true},
}).outputText.replace(/from ['"]react['"]/g, `from '${import.meta.resolve('react')}'`)
  .replace(/from ['"]\.\.\/engine\/diagram\.mjs['"]/g, `from '${new URL('../engine/diagram.mjs', import.meta.url).href}'`);
const {DiagramScene} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const theme = {background: '#f2eadc', foreground: '#312c26', muted: '#756d60', accent: '#af512b', secondary: '#326963'};
const props = (treatment = 'blueprint', width = 1280, height = 720) => ({
  visual: diagramSchema.parse({...fixture(), treatment}), seconds: 2, width, height,
  heading: '不同领域共享的因果结构', eyebrow: '机制与关系', theme, fontFamily: 'sans-serif',
});
const render = value => renderToStaticMarkup(React.createElement(DiagramScene, value));
const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const nodeTags = html => [...html.matchAll(/<g\b[^>]*data-diagram-node="[^"]+"[^>]*>/g)].map(match => match[0]);
const labelGroups = html => [...html.matchAll(/<g data-diagram-label="[^"]+">[\s\S]*?<\/g>/g)].map(match => match[0]);

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test('strict schema supplies defaults without changing input', () => {
  const visual = fixture();
  const parsed = diagramSchema.parse(visual);
  assert.equal(parsed.treatment, 'blueprint');
  assert.equal(parsed.events[1].travelSeconds, 1);
  assert.equal(visual.treatment, undefined);
  assert.equal(visual.events[1].travelSeconds, undefined);
  assert.deepEqual(validateDiagram(visual, 6.5), []);
  assert.ok(diagramSchema.safeParse({...visual, treatment: 'cut-paper'}).success);
  assert.equal(diagramSchema.safeParse({...visual, treatment: 'random'}).success, false);
  assert.equal(diagramSchema.safeParse({...visual, type: 'chart'}).success, false);
});

test('unknown fields are rejected at every object level', () => {
  for (const part of ['visual', 'nodes', 'edges', 'events']) {
    const visual = fixture();
    (part === 'visual' ? visual : visual[part][0]).unknown = true;
    assert.equal(diagramSchema.safeParse(visual).success, false, part);
    assert.ok(validateDiagram(visual, 7).some(error => error.includes('unknown')), part);
  }
  for (const visual of [null, {}, [], 'diagram']) {
    assert.ok(validateDiagram(visual, 7).length > 0);
  }
});

test('collection limits are enforced', () => {
  for (const [key, min, max] of [['nodes', 2, 8], ['edges', 1, 12], ['events', 1, 20]]) {
    for (const count of [min - 1, min, max, max + 1]) {
      const visual = fixture();
      visual[key] = Array.from({length: count}, () => structuredClone(visual[key][0]));
      assert.equal(diagramSchema.safeParse(visual).success, count >= min && count <= max, `${key}: ${count}`);
    }
  }
});

test('IDs, Unicode text lengths and normalized coordinate bounds are enforced', () => {
  for (const id of ['Bad', '2node', 'bad_id', '', 'a b']) {
    const visual = fixture();
    visual.nodes[0].id = id;
    assert.equal(diagramSchema.safeParse(visual).success, false);
    visual.nodes[0].id = 'input';
    visual.edges[0].id = id;
    assert.equal(diagramSchema.safeParse(visual).success, false);
  }
  for (const [key, limit] of [['label', 12], ['detail', 24]]) {
    const visual = fixture();
    visual.nodes[0][key] = '因'.repeat(limit);
    assert.ok(diagramSchema.safeParse(visual).success);
    visual.nodes[0][key] += '果';
    assert.equal(diagramSchema.safeParse(visual).success, false);
  }
  const visual = fixture();
  visual.nodes[0].label = '𠮷'.repeat(12);
  assert.ok(diagramSchema.safeParse(visual).success);
  visual.nodes[0].label = '   ';
  assert.equal(diagramSchema.safeParse(visual).success, false);
  visual.nodes[0].label = '输入';
  visual.edges[0].label = '因'.repeat(13);
  assert.equal(diagramSchema.safeParse(visual).success, false);
  delete visual.edges[0].label;
  for (const key of ['x', 'y']) {
    for (const coordinate of [0.12, 0.88, 0.119, 0.881, NaN, Infinity, -Infinity]) {
      const candidate = structuredClone(visual);
      candidate.nodes[0][key] = coordinate;
      assert.equal(diagramSchema.safeParse(candidate).success, coordinate === 0.12 || coordinate === 0.88);
    }
  }
});

test('event numeric bounds reject negative, nonfinite and out-of-range values', () => {
  for (const [key, values] of [
    ['atSeconds', [-1, NaN, Infinity, -Infinity]],
    ['travelSeconds', [0, 0.299, 10.001, NaN, Infinity, -Infinity]],
  ]) {
    for (const value of values) {
      const visual = fixture();
      visual.events[0][key] = value;
      assert.equal(diagramSchema.safeParse(visual).success, false, `${key}: ${value}`);
    }
  }
  for (const travelSeconds of [0.3, 10]) {
    const visual = fixture();
    visual.events = [{atSeconds: 0, edgeId: 'first', travelSeconds}];
    assert.deepEqual(validateDiagram(visual, travelSeconds), []);
  }
});

test('validation reports duplicate IDs within and across object types', () => {
  for (const key of ['nodes', 'edges']) {
    const visual = fixture();
    visual[key][1].id = visual[key][0].id;
    assert.ok(validateDiagram(visual, 7).some(error => /重复ID/.test(error)));
  }
  const visual = fixture();
  visual.edges[0].id = 'input';
  assert.ok(validateDiagram(visual, 7).some(error => /重复ID/.test(error)));
});

test('validation checks both endpoints, self references and event references', () => {
  for (const endpoint of ['from', 'to']) {
    const visual = fixture();
    visual.edges[0][endpoint] = 'missing';
    assert.ok(validateDiagram(visual, 7).some(error => error.includes(endpoint) && error.includes('未知节点')));
  }
  const visual = fixture();
  visual.edges[0].to = visual.edges[0].from;
  visual.events[0].edgeId = 'missing';
  const errors = validateDiagram(visual, 7);
  assert.ok(errors.some(error => /不能自指/.test(error)));
  assert.ok(errors.some(error => /未知连线/.test(error)));
});

test('event ordering allows simultaneous starts but not descending starts', () => {
  const visual = fixture();
  visual.events[1].atSeconds = 1;
  assert.deepEqual(validateDiagram(visual, 7), []);
  visual.events[1].atSeconds = 0.9;
  assert.ok(validateDiagram(visual, 7).some(error => /递增/.test(error)));
});

test('every event must finish within the duration, including default travel', () => {
  const visual = fixture();
  assert.ok(validateDiagram(visual, 6.49).some(error => /完成时刻/.test(error)));
  visual.events = [{atSeconds: 1, edgeId: 'first'}];
  assert.deepEqual(validateDiagram(visual, 2), []);
  assert.ok(validateDiagram(visual, 1.99).some(error => /完成时刻/.test(error)));
  visual.events = [{atSeconds: 0.1, edgeId: 'first', travelSeconds: 0.3}];
  assert.deepEqual(validateDiagram(visual, 0.4), []);
  for (const duration of [0, -1, NaN, Infinity, -Infinity, '7']) {
    assert.ok(validateDiagram(visual, duration).some(error => /durationSeconds/.test(error)));
  }
});

test('all node pairs are checked for Euclidean proximity with an inclusive 0.2 boundary', () => {
  const visual = fixture();
  visual.nodes[0] = {...visual.nodes[0], x: 0.12, y: 0.12};
  visual.nodes[1] = {...visual.nodes[1], x: 0.32, y: 0.12};
  assert.deepEqual(validateDiagram(visual, 7), []);
  visual.nodes[1].x = 0.319;
  assert.ok(validateDiagram(visual, 7).some(error => /重叠/.test(error)));
  visual.nodes[1] = {...visual.nodes[1], x: 0.8, y: 0.8};
  visual.nodes[2] = {...visual.nodes[2], x: 0.22, y: 0.22};
  assert.ok(validateDiagram(visual, 7).some(error => /output.*input/.test(error)));
  visual.nodes[2] = {...visual.nodes[2], x: 0.12, y: 0.12};
  assert.ok(validateDiagram(visual, 7).some(error => /重叠/.test(error)));
});

test('state preserves node and edge identities before, during and after events', () => {
  const visual = fixture();
  const expectations = [
    [-1, [], {first: 0, second: 0, context: 0}],
    [0.999, [], {first: 0, second: 0, context: 0}],
    [1, ['input'], {first: 0, second: 0, context: 0}],
    [2, ['input'], {first: 0.5, second: 0, context: 0}],
    [3, ['input', 'process'], {first: 1, second: 0, context: 0}],
    [4.5, ['input', 'process'], {first: 1, second: 0.5, context: 0}],
    [5, ['input', 'process', 'output'], {first: 1, second: 1, context: 0}],
    [6.25, ['input', 'process', 'output'], {first: 1, second: 1, context: 0}],
    [100, ['input', 'process', 'output'], {first: 1, second: 1, context: 0}],
  ];
  for (const [seconds, nodes, edges] of expectations) {
    const state = diagramState(visual, seconds);
    assert.deepEqual(state.activeNodeIds, nodes, `nodes at ${seconds}`);
    assert.deepEqual(progress(state), edges, `edges at ${seconds}`);
    assert.deepEqual(state.edges.map(({progress: _, ...edge}) => edge), visual.edges);
  }
});

test('decimal completion boundaries agree between validation and state', () => {
  const visual = fixture();
  visual.events = [{atSeconds: 0.2, edgeId: 'first', travelSeconds: 0.4}];
  assert.deepEqual(validateDiagram(visual, 0.6), []);
  assert.equal(diagramState(visual, 0.6).edges[0].progress, 1);
  assert.deepEqual(diagramState(visual, 0.6).activeNodeIds, ['input', 'process']);
  assert.ok(diagramState(visual, 0.599999).edges[0].progress < 1);
  assert.deepEqual(diagramState(visual, 0.599999).activeNodeIds, ['input']);
});

test('concurrent events activate all sources and each completed target', () => {
  const visual = fixture();
  visual.events = [
    {atSeconds: 1, edgeId: 'first', travelSeconds: 2},
    {atSeconds: 1, edgeId: 'context', travelSeconds: 0.5},
  ];
  assert.deepEqual(diagramState(visual, 1).activeNodeIds, ['input']);
  assert.deepEqual(diagramState(visual, 1.5).activeNodeIds, ['input', 'output']);
  assert.deepEqual(diagramState(visual, 3).activeNodeIds, ['input', 'process', 'output']);
});

test('first matching event owns progress even if a later repeated event finishes earlier', () => {
  const visual = fixture();
  visual.events = [
    {atSeconds: 1, edgeId: 'first', travelSeconds: 2},
    {atSeconds: 1.2, edgeId: 'first', travelSeconds: 0.3},
  ];
  const state = diagramState(visual, 1.5);
  assert.equal(progress(state).first, 0.25);
  assert.deepEqual(state.activeNodeIds, ['input', 'process']);
});

test('state is deterministic, seekable and independent of input/output mutation', () => {
  const visual = freeze(fixture());
  const before = structuredClone(visual);
  const state = diagramState(visual, 2);
  for (const time of [6, 0, 2, 4, -1, 2]) diagramState(visual, time);
  assert.deepEqual(diagramState(visual, 2), state);
  assert.deepEqual(visual, before);
  state.edges[0].progress = 99;
  state.activeNodeIds.push('unrelated');
  assert.equal(diagramState(visual, 2).edges[0].progress, 0.5);
  assert.deepEqual(diagramState(visual, 2).activeNodeIds, ['input']);
  for (const seconds of [NaN, Infinity, -Infinity, '2', undefined]) {
    assert.throws(() => diagramState(visual, seconds), RangeError);
  }
});

test('SVG renders both full treatments and orientations with QA attributes and caller text/colors', () => {
  for (const treatment of ['blueprint', 'cut-paper']) {
    for (const [width, height] of [[1280, 720], [720, 1280]]) {
      const value = props(treatment, width, height);
      const html = render(value);
      assert.ok(html.includes(`viewBox="0 0 ${width} ${height}"`));
      assert.ok(html.includes(`<title>${value.heading}</title>`));
      assert.ok(html.includes(value.eyebrow));
      assert.ok(html.includes('不代表时间或量值比例'));
      assert.equal(nodeTags(html).length, 3);
      assert.equal((html.match(/data-diagram-edge=/g) ?? []).length, 3);
      assert.match(html, /data-diagram-edge="first" data-progress="0.5"/);
      assert.equal(html.includes('data-diagram-grid'), treatment === 'blueprint');
      assert.equal(html.includes('<pattern'), treatment === 'blueprint');
      assert.equal(html.includes('data-diagram-paper'), treatment === 'cut-paper');
      assert.equal(html.includes('ui-monospace'), treatment === 'blueprint');
      for (const color of Object.values(theme)) assert.ok(html.includes(color));
      assert.doesNotMatch(html, /<(?:audio|video|image|foreignObject)\b|NaN|Infinity/);
      for (const size of html.matchAll(/font-size="([\d.]+)"/g)) assert.ok(Number(size[1]) >= 14);
      assert.equal(html, render(value));
    }
  }
});

test('SVG keeps nodes, completed lines and fixed relationship labels visible during seeking', () => {
  for (const treatment of ['blueprint', 'cut-paper']) {
    const value = props(treatment);
    const frames = [-1, 1, 1.5, 2, 3, 4.5, 6.25, 20].map(seconds => render({...value, seconds}));
    const identities = html => nodeTags(html).map(tag => [attr(tag, 'data-diagram-node'), attr(tag, 'transform')]);
    for (const html of frames) {
      assert.deepEqual(identities(html), identities(frames[0]));
      assert.deepEqual(labelGroups(html), labelGroups(frames[0]));
      assert.equal((html.match(/data-diagram-edge=/g) ?? []).length, value.visual.edges.length);
    }
    assert.doesNotMatch(frames[0], /data-diagram-pulse/);
    assert.match(frames[1], /data-diagram-pulse="first"/);
    assert.doesNotMatch(frames.at(-1), /data-diagram-pulse/);
    assert.match(frames.at(-1), /data-diagram-edge="first" data-progress="1"/);
    assert.ok(nodeTags(frames.at(-1)).every(tag => attr(tag, 'data-active') === 'true'));
    const firstEdge = frames[2].match(/<g data-diagram-edge="first"[^>]*>/)[0];
    assert.equal(Number(attr(firstEdge, 'data-progress')), 0.25);
    assert.equal(Number(attr(firstEdge, 'data-display-progress')), treatment === 'blueprint' ? 0.25 : 0.15625);
  }
});

test('long text and extreme coordinates stay within the stage and outside caption space', () => {
  for (const treatment of ['blueprint', 'cut-paper']) {
    for (const [width, height] of [[1280, 720], [720, 1280]]) {
      const value = props(treatment, width, height);
      value.heading = '因果关系'.repeat(8);
      value.visual.nodes = [[0.12, 0.12], [0.88, 0.88], [0.12, 0.88]].map(([x, y], i) => ({
        ...value.visual.nodes[i], x, y, label: '因'.repeat(12), detail: '果'.repeat(24),
      }));
      value.visual.edges[0].label = '关系'.repeat(6);
      const html = render(value);
      for (const tag of nodeTags(html)) {
        const [x, y] = attr(tag, 'transform').match(/[\d.]+/g).map(Number);
        const nodeWidth = Number(attr(tag, 'data-node-width'));
        const nodeHeight = Number(attr(tag, 'data-node-height'));
        assert.ok(x - nodeWidth / 2 >= 0);
        assert.ok(x + nodeWidth / 2 + 6 <= width);
        assert.ok(y - nodeHeight / 2 - (treatment === 'blueprint' ? 24 : 0) >= 150);
        assert.ok(y + nodeHeight / 2 + 6 <= height - 180);
      }
      assert.equal((html.match(/因/g) ?? []).length, 12 * 3 + 8 * 3);
      assert.equal((html.match(/果/g) ?? []).length, 24 * 3 + 8 * 3);
      assert.equal((html.match(/font-size="(?:[0-9]|1[0-3])"/g) ?? []).length, 0);
    }
  }
});

test('multiple diagrams have distinct SVG resource IDs and self-contained references', () => {
  const value = props();
  const html = renderToStaticMarkup(React.createElement(React.Fragment, null,
    React.createElement(DiagramScene, {...value, key: 'a'}),
    React.createElement(DiagramScene, {...value, key: 'b'})));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const reference of html.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(reference[1]));
});
