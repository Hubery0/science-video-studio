import React, {useId} from 'react';
import type {z} from 'zod';
import {diagramState} from '../engine/diagram.mjs';
import type {diagramSchema} from '../engine/diagram.mjs';

type DiagramVisual = z.infer<typeof diagramSchema>;
type Theme = {background: string; foreground: string; muted: string; accent: string; secondary: string};
export type DiagramSceneProps = {
  visual: DiagramVisual;
  seconds: number;
  width: number;
  height: number;
  heading: string;
  eyebrow: string;
  theme: Theme;
  fontFamily: string;
};
type Point = {x: number; y: number};
type NodeLayout = Point & {width: number; height: number; label: string[]; detail: string[]; fontSize: number; textHeight: number};
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const smooth = (value: number) => value * value * (3 - 2 * value);

function wrap(text: string, width: number, fontSize: number): string[] {
  const capacity = Math.max(1, Math.floor(width / fontSize));
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  return Array.from({length: Math.ceil(chars.length / capacity)}, (_, i) => chars.slice(i * capacity, (i + 1) * capacity).join(''));
}

function fit(text: string, width: number, maxSize: number, maxLines: number) {
  let fontSize = maxSize;
  while (fontSize > 14 && wrap(text, width, fontSize).length > maxLines) fontSize--;
  const lines = wrap(text, width, fontSize);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = [...lines[maxLines - 1]].slice(0, -1).join('') + '…';
  }
  return {fontSize, lines};
}

function layoutNode(node: DiagramVisual['nodes'][number], width: number, height: number): NodeLayout {
  const portrait = height > width;
  const nodeWidth = portrait ? 120 : 150;
  const baseHeight = portrait ? 80 : 72;
  const detail = wrap(node.detail ?? '', nodeWidth - 20, 14);
  let fontSize = portrait ? 18 : 20;
  let label = wrap(node.label, nodeWidth - 20, fontSize);
  const contentHeight = () => label.length * (fontSize + 3) + (detail.length ? 4 + detail.length * 16 : 0);
  while (fontSize > 14 && contentHeight() + 16 > baseHeight) {
    fontSize--;
    label = wrap(node.label, nodeWidth - 20, fontSize);
  }
  const textHeight = contentHeight();
  const nodeHeight = Math.max(baseHeight, textHeight + 16);
  return {
    x: clamp(node.x * width, nodeWidth / 2 + 24, width - nodeWidth / 2 - 24),
    y: clamp(150 + node.y * (height - 330), 150 + nodeHeight / 2 + 26, height - 180 - nodeHeight / 2 - 12),
    width: nodeWidth, height: nodeHeight, label, detail, fontSize, textHeight,
  };
}

function connection(from: NodeLayout, to: NodeLayout) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const trim = (node: NodeLayout) => Math.min(0.45,
    (node.width / 2 + 10) / Math.max(Math.abs(dx), 1e-9),
    (node.height / 2 + 10) / Math.max(Math.abs(dy), 1e-9));
  const start = {x: from.x + dx * trim(from), y: from.y + dy * trim(from)};
  const end = {x: to.x - dx * trim(to), y: to.y - dy * trim(to)};
  return {start, end, path: `M${start.x} ${start.y}L${end.x} ${end.y}`};
}

const paperShape = (width: number, height: number) => {
  const x = -width / 2;
  const y = -height / 2;
  return `M${x + 10} ${y}H${x + width - 5}L${x + width} ${y + 6}V${y + height - 12}L${x + width - 12} ${y + height}H${x}V${y + 10}Z`;
};

export const DiagramScene: React.FC<DiagramSceneProps> = ({visual, seconds, width, height, heading, eyebrow, theme: t, fontFamily}) => {
  const uid = `diagram-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const paper = visual.treatment === 'cut-paper';
  const portrait = height > width;
  const margin = portrait ? 32 : 48;
  const top = 150;
  const bottom = height - 180;
  const stageHeight = bottom - top;
  const state = diagramState(visual, seconds);
  const activeNodes = new Set(state.activeNodeIds);
  const layouts = new Map(visual.nodes.map(node => [node.id, layoutNode(node, width, height)]));
  const title = fit(heading, width - margin * 2, portrait ? 32 : 36, 2);
  const kicker = fit(eyebrow, width - margin * 2, 14, 1);
  const ticks = Array.from({length: 11}, (_, i) => i / 10);

  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" role="img" aria-label={`${heading}；关系示意，不代表时间或量值比例，非物理仿真`} fontFamily={fontFamily} data-diagram-treatment={visual.treatment} style={{display: 'block'}}>
    <title>{heading}</title>
    <desc>光点表示关系的讲解顺序，不是物理运动；节点位置、连线长度和推进速度不代表时间或量值比例。</desc>
    <defs>
      <clipPath id={`${uid}-stage`}><rect x={margin / 2} y={top} width={width - margin} height={stageHeight}/></clipPath>
      {!paper && <pattern id={`${uid}-grid`} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke={t.muted} strokeOpacity="0.12" strokeWidth="0.7"/></pattern>}
      <marker id={`${uid}-arrow`} markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1L10 6L1 11" fill="none" stroke={t.muted} strokeWidth="1.8" strokeLinejoin="round"/></marker>
      <marker id={`${uid}-active-arrow`} markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M1 1L10 6L1 11" fill="none" stroke={t.accent} strokeWidth="2" strokeLinejoin="round"/></marker>
    </defs>
    <rect width={width} height={height} fill={t.background}/>
    {paper && <path d={`M${margin - 10} 17H${width * 0.6}L${width * 0.6 - 14} 43H${margin - 4}Z`} fill={t.accent} fillOpacity="0.1"/>}
    <text x={margin} y="34" fontSize={kicker.fontSize} fill={paper ? t.accent : t.secondary}>{kicker.lines[0]}</text>
    <text x={margin} fill={t.foreground} fontSize={title.fontSize} fontWeight="650">{title.lines.map((line, i) => <tspan key={i} x={margin} y={72 + i * (title.fontSize + 4)}>{line}</tspan>)}</text>
    <text x={margin} y="134" fill={t.muted} fontSize="14">关系示意 · 非物理仿真 · 不代表时间或量值比例</text>
    <g clipPath={`url(#${uid}-stage)`} data-diagram-stage="true">
      {paper ? <g data-diagram-paper="true">
        <path d={`M${margin / 2 + 6} ${top + 16}L${width * 0.66} ${top + 4}L${width * 0.7} ${top + stageHeight * 0.52}L${margin / 2 + 6} ${top + stageHeight * 0.63}Z`} fill={t.accent} fillOpacity="0.08"/>
        <path d={`M${width * 0.42} ${top + stageHeight * 0.48}L${width - margin / 2 - 10} ${top + stageHeight * 0.37}V${bottom - 9}L${width * 0.36} ${bottom - 20}Z`} fill={t.secondary} fillOpacity="0.08"/>
        <path d={`M${margin} ${bottom - 16}H${width * 0.3}`} stroke={t.accent} strokeWidth="6" strokeOpacity="0.2"/>
      </g> : <g data-diagram-grid="true">
        <rect x={margin / 2} y={top} width={width - margin} height={stageHeight} fill={`url(#${uid}-grid)`}/>
        <path d={`M${margin} ${top + 8}H${width - margin}M${margin / 2 + 7} ${top + 24}V${bottom - 8}`} fill="none" stroke={t.muted} strokeOpacity="0.45"/>
        {ticks.map((tick, i) => <g key={i} stroke={t.muted} strokeOpacity="0.5">
          <path d={`M${margin + tick * (width - 2 * margin)} ${top + 8}v${i % 5 === 0 ? 9 : 5}`}/>
          <path d={`M${margin / 2 + 7} ${top + 24 + tick * (stageHeight - 32)}h${i % 5 === 0 ? 9 : 5}`}/>
        </g>)}
      </g>}
      {state.edges.map(edge => {
        const from = layouts.get(edge.from);
        const to = layouts.get(edge.to);
        if (!from || !to) return null;
        const {start, end, path} = connection(from, to);
        const progress = paper ? smooth(edge.progress) : edge.progress;
        const dot = {x: start.x + (end.x - start.x) * progress, y: start.y + (end.y - start.y) * progress};
        const firstEvent = visual.events.find(event => event.edgeId === edge.id);
        const moving = firstEvent && seconds >= firstEvent.atSeconds && edge.progress < 1;
        const label = wrap(edge.label ?? '', 100, 14);
        const labelWidth = Math.max(0, ...label.map(line => [...line].length * 14)) + 16;
        const labelHeight = label.length * 17 + 10;
        const labelX = clamp((start.x + end.x) / 2, margin / 2 + labelWidth / 2 + 4, width - margin / 2 - labelWidth / 2 - 4);
        const labelY = clamp((start.y + end.y) / 2 - 12 - labelHeight, top + 5, bottom - labelHeight - 5);
        return <g key={edge.id} data-diagram-edge={edge.id} data-progress={edge.progress} data-display-progress={progress}>
          {paper ? <>
            <path d={path} transform="translate(3 4)" fill="none" stroke={t.foreground} strokeWidth="12" strokeOpacity="0.12"/>
            <path d={path} fill="none" stroke={t.muted} strokeWidth="12" strokeOpacity="0.55"/>
            <path d={path} fill="none" stroke={t.background} strokeWidth="9"/>
            <path d={path} fill="none" stroke={t.secondary} strokeWidth="6" strokeOpacity="0.25"/>
          </> : <path d={path} fill="none" stroke={t.muted} strokeWidth="1.5" strokeOpacity="0.65"/>}
          {progress > 0 && <path d={path} pathLength="1" fill="none" stroke={t.accent} strokeWidth={paper ? 6 : 2.5} strokeLinecap={paper ? 'round' : 'butt'} strokeDasharray={`${progress} 1`}/>}
          <path d={path} fill="none" stroke="none" markerEnd={`url(#${uid}-${edge.progress === 1 ? 'active-arrow' : 'arrow'})`}/>
          {moving && <g data-diagram-pulse={edge.id}>
            <circle cx={dot.x} cy={dot.y} r={paper ? 12 : 10} fill={t.accent} fillOpacity={paper ? 0.18 : 0.12}/>
            <circle cx={dot.x} cy={dot.y} r={paper ? 5.5 : 4} fill={t.foreground} stroke={t.accent} strokeWidth="2"/>
          </g>}
          {label.length > 0 && <g data-diagram-label={edge.id}>
            {paper && <rect x={labelX - labelWidth / 2 + 3} y={labelY + 3} width={labelWidth} height={labelHeight} fill={t.foreground} fillOpacity="0.1"/>}
            <rect x={labelX - labelWidth / 2} y={labelY} width={labelWidth} height={labelHeight} rx={paper ? 0 : 4} fill={t.background} stroke={t.muted} strokeOpacity="0.35"/>
            <text textAnchor="middle" fontSize="14" fill={t.foreground}>{label.map((line, i) => <tspan key={i} x={labelX} y={labelY + 18 + i * 17}>{line}</tspan>)}</text>
          </g>}
        </g>;
      })}
      {visual.nodes.map((node, i) => {
        const box = layouts.get(node.id)!;
        const active = activeNodes.has(node.id);
        const color = active ? t.accent : t.muted;
        const textY = -box.textHeight / 2 + box.fontSize;
        return <g key={node.id} transform={`translate(${box.x} ${box.y})`} data-diagram-node={node.id} data-active={active} data-node-width={box.width} data-node-height={box.height}>
          {paper ? <>
            <path d={paperShape(box.width, box.height)} transform="translate(5 6)" fill={t.foreground} fillOpacity="0.18"/>
            <path d={paperShape(box.width, box.height)} fill={t.background} stroke={color} strokeWidth={active ? 2.5 : 1.5}/>
            <path d={paperShape(box.width, box.height)} fill={active ? t.accent : t.secondary} fillOpacity={active ? 0.15 : 0.07}/>
            <path d={`M${box.width / 2 - 12} ${box.height / 2}v-12h12`} fill="none" stroke={color} strokeOpacity="0.5"/>
          </> : <>
            <rect x={-box.width / 2} y={-box.height / 2} width={box.width} height={box.height} rx="9" fill={t.background} stroke={color} strokeWidth={active ? 2.5 : 1.5}/>
            <rect x={-box.width / 2 + 4} y={-box.height / 2 + 4} width={box.width - 8} height={box.height - 8} rx="6" fill={t.accent} fillOpacity={active ? 0.12 : 0}/>
            <path d={`M${-box.width / 2 - 5} 0h-5M${box.width / 2 + 5} 0h5`} stroke={t.secondary} strokeOpacity="0.7"/>
            <text x={-box.width / 2 + 2} y={-box.height / 2 - 8} fill={active ? t.accent : t.secondary} fontSize="14" fontFamily="ui-monospace, Consolas, monospace">N{String(i + 1).padStart(2, '0')}</text>
          </>}
          <text textAnchor="middle" fill={t.foreground} fontSize={box.fontSize} fontWeight="600">{box.label.map((line, j) => <tspan key={j} x="0" y={textY + j * (box.fontSize + 3)}>{line}</tspan>)}</text>
          {box.detail.length > 0 && <text textAnchor="middle" fill={t.muted} fontSize="14">{box.detail.map((line, j) => <tspan key={j} x="0" y={-box.textHeight / 2 + box.label.length * (box.fontSize + 3) + 18 + j * 16}>{line}</tspan>)}</text>}
        </g>;
      })}
    </g>
  </svg>;
};
