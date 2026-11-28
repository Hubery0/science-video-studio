import {z} from 'zod';

const id = z.string().regex(/^[a-z][a-z0-9-]*$/);
const text = (max, min = 0) => z.string().trim().refine(value => {
  const length = [...value].length;
  return length >= min && length <= max;
}, `文字长度必须为 ${min}–${max} 字`);

export const diagramSchema = z.object({
  type: z.literal('diagram'),
  treatment: z.enum(['blueprint', 'cut-paper']).default('blueprint'),
  nodes: z.array(z.object({
    id,
    label: text(12, 1),
    detail: text(24).optional(),
    x: z.number().finite().min(0.12).max(0.88),
    y: z.number().finite().min(0.12).max(0.88),
  }).strict()).min(2).max(8),
  edges: z.array(z.object({
    id,
    from: id,
    to: id,
    label: text(12).optional(),
  }).strict()).min(1).max(12),
  events: z.array(z.object({
    atSeconds: z.number().finite().nonnegative(),
    edgeId: id,
    travelSeconds: z.number().finite().min(0.3).max(10).default(1),
  }).strict()).min(1).max(20),
}).strict();

/** @param {unknown} visual @param {number} durationSeconds @returns {string[]} */
export function validateDiagram(visual, durationSeconds) {
  const errors = [];
  const validDuration = Number.isFinite(durationSeconds) && durationSeconds > 0;
  if (!validDuration) errors.push('durationSeconds: 镜头时长必须是有限正数');
  const parsed = diagramSchema.safeParse(visual);
  if (!parsed.success) {
    return [...errors, ...parsed.error.issues.map(issue => `${issue.path.join('.') || 'visual'}: ${issue.message}`)];
  }
  const {nodes, edges, events} = parsed.data;
  const ids = new Set();
  for (const [kind, items] of [['nodes', nodes], ['edges', edges]]) {
    items.forEach((item, i) => {
      if (ids.has(item.id)) errors.push(`${kind}.${i}.id: 重复ID ${item.id}`);
      ids.add(item.id);
    });
  }
  const nodeIds = new Set(nodes.map(node => node.id));
  const edgeIds = new Set(edges.map(edge => edge.id));
  edges.forEach((edge, i) => {
    for (const endpoint of ['from', 'to']) {
      if (!nodeIds.has(edge[endpoint])) errors.push(`edges.${i}.${endpoint}: 未知节点 ${edge[endpoint]}`);
    }
    if (edge.from === edge.to) errors.push(`edges.${i}: 连线不能自指`);
  });
  nodes.forEach((node, i) => {
    for (let j = 0; j < i; j++) {
      if (Math.hypot(node.x - nodes[j].x, node.y - nodes[j].y) < 0.2 - 1e-12) {
        errors.push(`nodes.${i}: 节点 ${node.id} 与 ${nodes[j].id} 距离小于 0.2，可能重叠`);
      }
    }
  });
  events.forEach((event, i) => {
    if (!edgeIds.has(event.edgeId)) errors.push(`events.${i}.edgeId: 未知连线 ${event.edgeId}`);
    if (i > 0 && event.atSeconds < events[i - 1].atSeconds) errors.push(`events.${i}.atSeconds: 事件时刻必须递增（允许同时）`);
    const end = event.atSeconds + event.travelSeconds;
    const tolerance = Number.EPSILON * Math.max(1, end, durationSeconds) * 4;
    if (validDuration && end - durationSeconds > tolerance) errors.push(`events.${i}: 事件完成时刻超出镜头时长`);
  });
  return errors;
}

const hasCompleted = (event, seconds) => {
  const end = event.atSeconds + event.travelSeconds;
  return seconds >= end - Number.EPSILON * Math.max(1, Math.abs(seconds), end) * 4;
};

/** @param {z.input<typeof diagramSchema>} visual @param {number} seconds */
export function diagramState(visual, seconds) {
  if (!Number.isFinite(seconds)) throw new RangeError('seconds 必须是有限数值');
  const diagram = diagramSchema.parse(visual);
  const firstEvents = new Map();
  const edgesById = new Map(diagram.edges.map(edge => [edge.id, edge]));
  const active = new Set();
  for (const event of diagram.events) {
    if (!firstEvents.has(event.edgeId)) firstEvents.set(event.edgeId, event);
    const edge = edgesById.get(event.edgeId);
    if (!edge || seconds < event.atSeconds) continue;
    active.add(edge.from);
    if (hasCompleted(event, seconds)) active.add(edge.to);
  }
  return {
    edges: diagram.edges.map(edge => {
      const event = firstEvents.get(edge.id);
      const progress = !event ? 0 : hasCompleted(event, seconds) ? 1 : Math.max(0, Math.min(1, (seconds - event.atSeconds) / event.travelSeconds));
      return {...edge, progress};
    }),
    activeNodeIds: diagram.nodes.filter(node => active.has(node.id)).map(node => node.id),
  };
}
