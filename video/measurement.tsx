import React, {useId} from 'react';
import type {z} from 'zod';
import {measurementState} from '../engine/measurement.mjs';
import type {measurementSchema} from '../engine/measurement.mjs';

type Theme = {background: string; foreground: string; muted: string; accent: string; secondary: string};
export type MeasurementSceneProps = {
  visual: z.infer<typeof measurementSchema>;
  seconds: number;
  width: number;
  height: number;
  heading: string;
  eyebrow: string;
  theme: Theme;
  fontFamily: string;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const number = (value: number) => String(Math.round((value + Number.EPSILON) * 100) / 100);
const wrap = (text: string, width: number, fontSize: number) => {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  const capacity = Math.max(1, Math.floor(width / fontSize));
  return Array.from({length: Math.ceil(chars.length / capacity)}, (_, i) => chars.slice(i * capacity, (i + 1) * capacity).join(''));
};
const fit = (text: string, width: number, size: number, maxLines: number) => {
  let fontSize = size;
  while (fontSize > 12 && wrap(text, width, fontSize).length > maxLines) fontSize--;
  return {fontSize, lines: wrap(text, width, fontSize)};
};

export const MeasurementScene: React.FC<MeasurementSceneProps> = ({visual, seconds, width, height, heading, eyebrow, theme: t, fontFamily}) => {
  const uid = `measurement-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const state = measurementState(visual, seconds);
  const initial = measurementState(visual, 0);
  const portrait = height > width;
  const margin = portrait ? 44 : 56;
  const bottom = height - 180;
  const axisX = margin + (portrait ? 12 : 18);
  const railX = width - margin - 250;
  const axisEnd = portrait ? width - margin - 12 : railX - 88;
  const objectWidth = axisEnd - axisX;
  const objectY = portrait ? 554 : 311;
  const objectHeight = portrait ? 96 : 66;
  const axisYs = portrait ? [453, 767] : [266, 422];
  const guideTop = portrait ? 391 : 214;
  const guideBottom = portrait ? 823 : 464;
  const compare = clamp(state.compareProgress);
  const standard = clamp(state.standardProgress);
  const conclusion = clamp(state.conclusionProgress);
  const cursorX = axisX + objectWidth * compare;
  const title = fit(heading, width - margin * 2, portrait ? 38 : 40, 2);
  const kicker = fit(eyebrow, width - margin * 2 - (portrait ? 120 : 0), 14, 2);
  const titleY = 78 + Math.max(0, kicker.lines.length - 1) * 19;
  const progressY = portrait ? 182 : 158;
  const stepWidth = portrait ? (width - margin * 2 - 48) / 3 : 172;
  const majorTicks = Array.from({length: 13}, (_, i) => i);
  const minorTicks = Array.from({length: 49}, (_, i) => i / 4).filter(value => !Number.isInteger(value));
  const steps = [
    {label: '比较', progress: compare, active: state.phase === 'compare'},
    {label: '对齐', progress: standard, active: state.phase === 'standardize'},
    {label: '相同', progress: conclusion, active: state.phase === 'conclude'},
  ];

  const readout = (index: number) => {
    const ruler = state.rulers[index];
    const oldRuler = initial.rulers[index];
    const color = index === 0 ? t.accent : t.secondary;
    const x = portrait ? axisX : railX;
    const y = portrait ? (index === 0 ? 288 : 866) : (index === 0 ? 232 : 393);
    const fontSize = portrait ? 48 : 46;
    const reading = number(ruler.reading * compare);
    const unitWidth = [...visual.unitLabel].length * 18;
    const valueX = portrait ? axisEnd - unitWidth - 12 : x;
    const unitX = portrait ? axisEnd - unitWidth : x + reading.length * fontSize * 0.65 + 10;
    const noteX = portrait ? axisEnd : x;
    return <g data-measurement-readout={index}>
      <text x={x} y={y} fill={t.foreground} fontSize={portrait ? 18 : 16} fontWeight="600">
        {ruler.label}<tspan fontSize="12" fontWeight="400" fill={color} opacity={standard}>{standard === 1 ? ' · 统一后' : ' · 对齐中'}</tspan>
      </text>
      <text x={valueX} y={y + 47} textAnchor={portrait ? 'end' : 'start'} fill={color} fontSize={fontSize} fontWeight="500" letterSpacing="-1.5" data-measurement-reading={index} data-displayed-reading={reading}>{reading}</text>
      <text x={unitX} y={y + 46} fill={t.muted} fontSize="18">{visual.unitLabel}</text>
      <text x={noteX} y={y + 73} textAnchor={portrait ? 'end' : 'start'} fill={t.muted} fontSize="13" opacity={1 - standard}>随游标累计读数</text>
      <text x={noteX} y={y + 73} textAnchor={portrait ? 'end' : 'start'} fill={t.muted} fontSize="13" opacity={standard}>原读数 {number(oldRuler.reading)} {visual.unitLabel}</text>
      <path d={`M${x} ${y + 86}h${portrait ? 44 : 32}`} stroke={color} strokeWidth="2" strokeOpacity="0.65"/>
    </g>;
  };

  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" role="img" aria-label={`${heading}；${visual.objectLabel}长度保持不变；长度与刻度为教学示意`} fontFamily={fontFamily} data-measurement-phase={state.phase} data-measurement-progress={state.standardProgress} style={{display: 'block', fontVariantNumeric: 'tabular-nums'}}>
    <title>{heading}</title>
    <desc>上下两把尺共用起点与物体终点。游标从零点测量，单位越长，同一物体的读数越小。统一单位时只移动刻度，物体不伸缩；虚线保留原刻度。长度与刻度为教学示意，不表示历史实物尺寸。</desc>
    <defs>
      <clipPath id={`${uid}-safe`}><rect width={width} height={bottom}/></clipPath>
      <clipPath id={`${uid}-cloth`}><rect x={axisX} y={objectY} width={objectWidth} height={objectHeight} rx="3"/></clipPath>
      <pattern id={`${uid}-paper`} patternUnits="userSpaceOnUse" width="83" height="61">
        <path d="M6 9h11M39 42h6M68 21h9M18 56h4" fill="none" stroke={t.foreground} strokeWidth="0.6" strokeOpacity="0.045"/>
        <circle cx="26" cy="24" r="0.65" fill={t.foreground} fillOpacity="0.06"/>
        <circle cx="73" cy="53" r="0.45" fill={t.foreground} fillOpacity="0.08"/>
      </pattern>
      <pattern id={`${uid}-weave`} patternUnits="userSpaceOnUse" width="8" height="8">
        <path d="M0 1h8M0 5h8M2 0v8M6 0v8" stroke={t.foreground} strokeWidth="0.65" strokeOpacity="0.12"/>
        <path d="M2 1h4M6 5h2M0 5h2" stroke={t.background} strokeWidth="1" strokeOpacity="0.65"/>
      </pattern>
      <linearGradient id={`${uid}-fabric`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={t.secondary} stopOpacity="0.13"/>
        <stop offset="0.5" stopColor={t.secondary} stopOpacity="0.26"/>
        <stop offset="1" stopColor={t.secondary} stopOpacity="0.15"/>
      </linearGradient>
      {axisYs.map((y, index) => <clipPath id={`${uid}-scale-${index}`} key={index}><rect x={axisX - 1} y={y - 25} width={objectWidth + 2} height="50"/></clipPath>)}
    </defs>
    <rect width={width} height={height} fill={t.background}/>
    <g clipPath={`url(#${uid}-safe)`}>
      <rect width={width} height={bottom} fill={`url(#${uid}-paper)`}/>
      <path d={`M${margin - 14} 20v24`} stroke={t.accent} strokeWidth="3"/>
      <text fill={t.muted} fontSize={kicker.fontSize} letterSpacing="0.3">{kicker.lines.map((line, i) => <tspan key={i} x={margin} y={30 + i * 19}>{line}</tspan>)}</text>
      <text fill={t.foreground} fontSize={title.fontSize} fontWeight="650" letterSpacing="-0.5">{title.lines.map((line, i) => <tspan key={i} x={margin} y={titleY + i * (title.fontSize + 8)}>{line}</tspan>)}</text>
      {steps.map((step, i) => <g key={step.label} transform={`translate(${margin + i * (stepWidth + 24)} ${progressY})`}>
        <text fontSize="13" fill={step.active || step.progress > 0 ? t.foreground : t.muted}>
          <tspan fill={t.accent} fontSize="11">0{i + 1}</tspan><tspan dx="10">{step.label}</tspan>
        </text>
        <path d={`M0 13h${stepWidth}`} stroke={t.muted} strokeOpacity="0.22" strokeWidth="2"/>
        <path d={`M0 13h${stepWidth * step.progress}`} stroke={t.accent} strokeWidth="2"/>
        {step.active && <circle cx={stepWidth * step.progress} cy="13" r="3" fill={t.accent}/>}
      </g>)}
      {!portrait && <text x={width - margin} y={progressY + 2} textAnchor="end" fill={t.muted} fontSize="13" letterSpacing="1">物体不变 · 单位可比较</text>}
      {portrait && <text x={margin} y="240" fill={t.muted} fontSize="16" letterSpacing="1">物体不变 · 单位可比较</text>}
      {!portrait && <path d={`M${railX - 32} ${guideTop}V${guideBottom + 10}`} stroke={t.muted} strokeOpacity="0.22"/>
      }
      <g fill={t.muted} fontSize="12">
        <text x={axisX} y={guideTop - 12}>共同起点</text>
        <text x={axisEnd} y={guideTop - 12} textAnchor="end">同一终点</text>
      </g>
      <path d={`M${axisX} ${guideTop}V${guideBottom}M${axisEnd} ${guideTop}V${guideBottom}`} fill="none" stroke={t.muted} strokeWidth="1" strokeDasharray="3 5" strokeOpacity="0.55"/>
      {majorTicks.slice(1).map(tick => {
        const upper = objectWidth * tick * state.rulers[0].unitLength / state.objectLength;
        const lower = objectWidth * tick * state.rulers[1].unitLength / state.objectLength;
        const visibility = clamp((objectWidth - Math.max(upper, lower)) / 12);
        return <path key={tick} d={`M${axisX + upper} ${axisYs[0] + 8}L${axisX + lower} ${axisYs[1] - 8}`} stroke={t.muted} strokeWidth="1" strokeDasharray="2 7" opacity={standard * visibility * 0.32}/>;
      })}
      {state.rulers.map((ruler, index) => {
        const y = axisYs[index];
        const direction = index === 0 ? -1 : 1;
        const color = index === 0 ? t.accent : t.secondary;
        const spacing = objectWidth * ruler.unitLength / state.objectLength;
        const oldSpacing = objectWidth * initial.rulers[index].unitLength / initial.objectLength;
        const measuredWidth = objectWidth * compare;
        return <g key={index} data-measurement-ruler={index} data-unit-length={ruler.unitLength} data-reading={ruler.reading}>
          <rect x={axisX} y={index === 0 ? y - 27 : y - 8} width={objectWidth} height="35" fill={color} fillOpacity="0.065"/>
          <path d={`M${axisX} ${y}H${axisEnd}`} stroke={t.foreground} strokeOpacity="0.45" strokeWidth="1.2"/>
          <path d={`M${axisX} ${y}H${cursorX}`} stroke={color} strokeWidth="2.5"/>
          <g clipPath={`url(#${uid}-scale-${index})`}>
            {majorTicks.map(tick => <path key={tick} d={`M${axisX + tick * oldSpacing} ${y + direction * 3}v${direction * 21}`} fill="none" stroke={t.muted} strokeWidth="1.5" strokeDasharray="2 3" opacity={standard * 0.4} data-measurement-old-tick={tick}/>)}
            {minorTicks.map(tick => <path key={tick} d={`M${axisX + tick * spacing} ${y}v${direction * 9}`} stroke={color} strokeWidth="1" strokeOpacity="0.45"/>)}
            {majorTicks.map(tick => <path key={tick} d={`M${axisX + tick * spacing} ${y}v${direction * 21}`} stroke={color} strokeWidth="1.8"/>)}
          </g>
          {majorTicks.map(tick => {
            const offset = tick * spacing;
            const visibility = clamp((objectWidth + 0.5 - offset) / 0.5);
            const revealed = clamp((measuredWidth - offset + 12) / 24);
            return <text key={tick} x={axisX + offset} y={index === 0 ? y - 35 : y + 41} textAnchor="middle" fill={t.foreground} fontSize="18" opacity={visibility * (0.38 + revealed * 0.62)}>{tick}</text>;
          })}
          <path d={`M${cursorX - 5} ${y - direction * 11}l5 ${direction * 7}l5 ${-direction * 7}`} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round"/>
          <circle cx={axisX} cy={y} r="3" fill={color}/>
          <path d={`M${axisEnd} ${y - 5}v10`} stroke={t.foreground} strokeWidth="1.5"/>
        </g>;
      })}
      <g>
        <rect x={axisX + 2} y={objectY + 4} width={objectWidth} height={objectHeight} rx="3" fill={t.foreground} fillOpacity="0.07"/>
        <rect x={axisX} y={objectY} width={objectWidth} height={objectHeight} rx="3" fill={t.background} stroke={t.secondary} strokeOpacity="0.6" data-measurement-object={visual.objectLabel}/>
        <g clipPath={`url(#${uid}-cloth)`}>
          <rect x={axisX} y={objectY} width={objectWidth} height={objectHeight} fill={`url(#${uid}-fabric)`}/>
          <rect x={axisX} y={objectY} width={objectWidth} height={objectHeight} fill={`url(#${uid}-weave)`}/>
          <rect x={axisX} y={objectY} width={objectWidth * compare} height={objectHeight} fill={t.accent} fillOpacity="0.08"/>
          <path d={`M${axisX + 7} ${objectY + 8}H${axisEnd - 7}M${axisX + 7} ${objectY + objectHeight - 8}H${axisEnd - 7}`} stroke={t.foreground} strokeOpacity="0.24" strokeDasharray="3 4"/>
          <path d={`M${axisX + 7} ${objectY + 5}V${objectY + objectHeight - 5}M${axisEnd - 7} ${objectY + 5}V${objectY + objectHeight - 5}`} stroke={t.secondary} strokeWidth="2" strokeOpacity="0.45"/>
          <rect x={axisX + objectWidth / 2 - Math.max(132, [...visual.objectLabel].length * 11 + 18)} y={objectY + objectHeight / 2 - 24} width={Math.max(264, [...visual.objectLabel].length * 22 + 36)} height="48" rx="2" fill={t.background} fillOpacity="0.87"/>
        </g>
        <text x={axisX + objectWidth / 2} y={objectY + objectHeight / 2 - 1} textAnchor="middle" fontSize="22" fontWeight="600" fill={t.foreground}>{visual.objectLabel}</text>
        <text x={axisX + objectWidth / 2} y={objectY + objectHeight / 2 + 18} textAnchor="middle" fontSize="12" fill={t.muted} letterSpacing="1">同一物体 · 长度保持不变</text>
        <rect x={axisX} y={objectY} width={objectWidth} height={objectHeight} rx="3" fill="none" stroke={t.accent} strokeWidth="2" opacity={conclusion * 0.65}/>
      </g>
      <path d={`M${cursorX} ${axisYs[0] + 14}V${objectY - 5}M${cursorX} ${objectY + objectHeight + 5}V${axisYs[1] - 14}`} fill="none" stroke={t.accent} strokeWidth="1.4" strokeDasharray="4 4" strokeOpacity="0.8" data-measurement-cursor={compare}/>
      <path d={`M${cursorX - 4} ${objectY - 7}h8M${cursorX - 4} ${objectY + objectHeight + 7}h8`} stroke={t.accent} strokeWidth="2"/>
      {readout(0)}
      {readout(1)}
      <g opacity={standard} fill={t.muted} fontSize="12">
        <path d={`M${axisX} ${portrait ? 990 : 481}h24`} stroke={t.muted} strokeWidth="1.5" strokeDasharray="3 4"/>
        <text x={axisX + 32} y={portrait ? 994 : 485}>虚线：原刻度位置</text>
      </g>
      <path d={`M${margin} ${bottom - 45}H${width - margin}`} stroke={t.muted} strokeOpacity="0.24"/>
      <text x={margin} y={bottom - 22} fill={t.foreground} fontSize={portrait ? 17 : 16}>读数 = 物体长度 ÷ 单位长度</text>
      <g opacity={state.matched ? conclusion : 0}>
        <text x={width - margin} y={bottom - 22} textAnchor="end" fill={t.accent} fontSize={portrait ? 17 : 16} fontWeight="600">两尺读数相同</text>
      </g>
      <text x={margin} y={bottom - 4} fill={t.muted} fontSize="11">长度与刻度为教学示意</text>
    </g>
  </svg>;
};
