import React, {useMemo} from 'react';
import {interpolate} from 'remotion';
import {z} from 'zod';
import {projectSchema, resolveTheme} from '../engine/schema.mjs';
import {simulateCannonFlight} from './cannon-physics.mjs';

type CannonVisual = Extract<z.infer<typeof projectSchema>['scenes'][number]['visual'], {type: 'cannon'}>;
type Point = {t: number; x: number; y: number; vx: number; vy: number};
const cx = 486;
const cy = 371;
const radius = 190;
const smooth = (t: number) => {const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x);};
const screen = (p: Point) => ({x: cx + p.x * radius, y: cy + p.y * radius});

function positionAt(points: Point[], time: number): Point {
  if (time >= points.at(-1)!.t) return points.at(-1)!;
  const i = Math.min(points.length - 2, Math.floor(time * 240));
  const a = points[i];
  const b = points[i + 1];
  const p = Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t)));
  return {t: time, x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, vx: a.vx + (b.vx - a.vx) * p, vy: a.vy + (b.vy - a.vy) * p};
}

export const CannonExperiment: React.FC<{visual: CannonVisual; frame: number; fps: number; durationSeconds: number; theme: ReturnType<typeof resolveTheme>}> = ({visual, frame, fps, durationSeconds, theme: t}) => {
  const seconds = frame / fps;
  const colors = ['#e98b88', t.accent, t.secondary];
  const flights = useMemo(() => visual.launches.map(shot => simulateCannonFlight(shot.speedFraction, {launchRadius: visual.launchRadius, maxTime: durationSeconds * visual.timeScale})), [visual, durationSeconds]);
  const activeIndex = visual.launches.reduce((found, shot, index) => seconds >= shot.atSeconds ? index : found, -1);
  const orbitStart = visual.launches.at(-1)!.atSeconds;
  const zoom = 1.42 - 0.42 * smooth((seconds - orbitStart + 0.8) / 2.4);
  const launchY = cy - radius * visual.launchRadius;
  const showComparison = smooth((seconds - visual.comparisonAtSeconds) / 0.7);
  let gauge = visual.launches[0].speedFraction;
  for (let i = 1; i < visual.launches.length; i++) {
    const shot = visual.launches[i];
    if (seconds > shot.atSeconds - 0.55) gauge = interpolate(seconds, [shot.atSeconds - 0.55, shot.atSeconds], [visual.launches[i - 1].speedFraction, shot.speedFraction], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  }
  const thirdTime = Math.max(0, (seconds - orbitStart) * visual.timeScale);
  const thirdPoint = positionAt(flights.at(-1)!.points, thirdTime);
  const dot = screen(thirdPoint);
  const speedLength = Math.hypot(thirdPoint.vx, thirdPoint.vy);
  const r = Math.hypot(thirdPoint.x, thirdPoint.y);
  const tangential = {x: dot.x + thirdPoint.vx / speedLength * 64, y: dot.y + thirdPoint.vy / speedLength * 64};
  const inward = {x: dot.x - thirdPoint.x / r * 58, y: dot.y - thirdPoint.y / r * 58};
  const orbitHasStarted = activeIndex === visual.launches.length - 1;

  return <svg viewBox="0 0 1280 720" width="100%" height="100%" role="img" aria-label="同一发射高度，三档侧向速度的连续牛顿大炮实验">
    <defs>
      <radialGradient id="cannon-earth" cx="32%" cy="24%" r="80%"><stop stopColor="#235c70"/><stop offset="0.55" stopColor="#123949"/><stop offset="1" stopColor="#071722"/></radialGradient>
      <radialGradient id="cannon-halo"><stop offset="0.64" stopColor={t.secondary} stopOpacity="0"/><stop offset="0.84" stopColor={t.secondary} stopOpacity="0.08"/><stop offset="1" stopColor={t.secondary} stopOpacity="0"/></radialGradient>
      <clipPath id="cannon-earth-clip"><circle cx={cx} cy={cy} r={radius}/></clipPath>
      <clipPath id="cannon-stage"><rect x="30" y="115" width="835" height="493" rx="12"/></clipPath>
      <marker id="cannon-gravity" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill={t.accent}/></marker>
      <marker id="cannon-speed" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill={t.secondary}/></marker>
      <pattern id="cannon-grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke={t.muted} strokeOpacity="0.065"/></pattern>
    </defs>
    <rect width="1280" height="720" fill={t.background}/>
    <rect width="870" height="610" fill="url(#cannon-grid)"/>
    <text x="48" y="39" fill={t.secondary} fontSize="12" letterSpacing="4">一个变量，三种结果</text>
    <text x="48" y="83" fill={t.foreground} fontSize="33" fontWeight="650">横着飞，为什么还能一直往下掉？</text>
    <text x="1224" y="43" textAnchor="end" fill={t.muted} fontSize="12" letterSpacing="2">NEWTON'S CANNON</text>
    <path d="M48 103H1232" stroke={t.muted} strokeOpacity="0.25"/>
    <g clipPath="url(#cannon-stage)">
      <g transform={`translate(${cx} ${launchY}) scale(${zoom}) translate(${-cx} ${-launchY})`}>
        <circle cx={cx} cy={cy} r={radius * 1.22} fill="url(#cannon-halo)"/>
        <circle cx={cx} cy={cy} r={radius} fill="url(#cannon-earth)" stroke={t.secondary} strokeWidth="1.8" strokeOpacity="0.55"/>
        <g clipPath="url(#cannon-earth-clip)" fill="none" stroke="#8bbfbb" strokeOpacity="0.11">
          {[-0.68, -0.36, 0, 0.36, 0.68].map(n => <ellipse key={n} cx={cx} cy={cy + n * radius} rx={radius * Math.sqrt(1 - n * n)} ry={radius * 0.13}/>)}
          {[0.25, 0.55, 0.82].map(n => <ellipse key={n} cx={cx} cy={cy} rx={radius * n} ry={radius}/>)}
        </g>
        <path d={`M${cx - 10} ${cy - radius + 3}L${cx} ${launchY + 3}L${cx + 12} ${cy - radius + 3}`} fill="#426975" stroke="#8aa7ac" strokeWidth="0.7"/>
        <g opacity={0.55 + 0.45 * (1 - smooth((seconds - orbitStart) / 1.5))}>
          <path d={`M${cx - 28} ${launchY + 1}H${cx - 3}`} stroke={t.foreground} strokeWidth="8" strokeLinecap="round"/>
          <circle cx={cx - 22} cy={launchY + 9} r="5" fill={t.background} stroke={t.foreground} strokeWidth="1.5"/>
          <text x={cx - 34} y={launchY - 15} textAnchor="end" fill={t.muted} fontSize="12">同一发射点</text>
        </g>
        <text x={cx - 85} y={cy + 38} fill="#9bbbbf" fontSize="16" letterSpacing="8">地 球</text>
        {visual.launches.map((shot, index) => {
          if (seconds < shot.atSeconds) return null;
          const flight = flights[index];
          const elapsed = (seconds - shot.atSeconds) * visual.timeScale;
          const p = positionAt(flight.points, elapsed);
          const pos = screen(p);
          const visible = flight.points.filter((point: Point, i: number) => point.t < elapsed && i % 4 === 0);
          const path = [...visible, p].map((point: Point, i: number) => {const s = screen(point); return `${i ? 'L' : 'M'}${s.x.toFixed(2)},${s.y.toFixed(2)}`;}).join(' ');
          const landed = flight.impactTime !== null && elapsed >= flight.impactTime;
          const age = landed ? (elapsed - flight.impactTime!) / visual.timeScale : 0;
          return <g key={index} data-shot={index} data-landed={landed}>
            <path d={path} fill="none" stroke={colors[index]} strokeWidth={index === activeIndex ? 3 : 2} opacity={index === activeIndex ? 0.95 : 0.5} strokeLinecap="round"/>
            {landed ? <>
              <path d={`M${pos.x - 4} ${pos.y - 4}L${pos.x + 4} ${pos.y + 4}M${pos.x + 4} ${pos.y - 4}L${pos.x - 4} ${pos.y + 4}`} stroke={colors[index]} strokeWidth="2"/>
              <circle cx={pos.x} cy={pos.y} r={5 + Math.min(age, 0.6) * 24} fill="none" stroke={colors[index]} opacity={Math.max(0, 1 - age / 0.6)}/>
              <text x={pos.x + (index === 0 ? -13 : 15)} y={pos.y + (index === 0 ? 30 : 9)} fill={colors[index]} fontSize="13" textAnchor={index === 0 ? 'end' : 'start'}>{index + 1} 落点</text>
            </> : <>
              <circle cx={pos.x} cy={pos.y} r="13" fill={colors[index]} opacity="0.1"/>
              <circle cx={pos.x} cy={pos.y} r="5.5" fill={t.foreground} stroke={colors[index]} strokeWidth="2"/>
            </>}
          </g>;
        })}
        {orbitHasStarted && <g opacity={smooth((seconds - orbitStart) / 0.7)}>
          <line x1={dot.x} y1={dot.y} x2={tangential.x} y2={tangential.y} stroke={t.secondary} strokeWidth="2" markerEnd="url(#cannon-speed)"/>
          <line x1={dot.x} y1={dot.y} x2={inward.x} y2={inward.y} stroke={t.accent} strokeWidth="2" markerEnd="url(#cannon-gravity)"/>
          <text x={inward.x - thirdPoint.x / r * 16} y={inward.y - thirdPoint.y / r * 16 + 4} fill={t.accent} fontSize="13" textAnchor="middle">引力</text>
        </g>}
        <g opacity={showComparison}>
          <line x1={cx + 4} y1={launchY} x2={cx + 255} y2={launchY} stroke={t.muted} strokeWidth="1.5" strokeDasharray="5 7"/>
          <text x={cx + 145} y={launchY - 16} fill={t.muted} fontSize="12" textAnchor="middle">无引力对照：沿直线</text>
        </g>
      </g>
    </g>
    <path d="M882 139V587" stroke={t.muted} strokeOpacity="0.16"/>
    <text x="918" y="155" fill={t.muted} fontSize="14" letterSpacing="2">只改变初始侧向速度</text>
    <text x="918" y="211" fill={t.foreground} fontSize="48" fontFamily="Georgia, serif">{gauge.toFixed(2)}<tspan fontSize="20" fill={t.muted}> × v</tspan><tspan fontSize="12" baselineShift="sub" fill={t.muted}>圆</tspan></text>
    <path d="M918 235H1220" stroke={t.muted} strokeOpacity="0.25" strokeWidth="5" strokeLinecap="round"/>
    <path d={`M918 235H${918 + Math.min(1, gauge) * 302}`} stroke={colors[Math.max(0, activeIndex)]} strokeWidth="5" strokeLinecap="round"/>
    <text x="918" y="262" fill={t.muted} fontSize="12">v圆 = √(GM/r)，不是逃逸速度</text>
    {visual.launches.map((shot, i) => {
      const revealed = seconds >= shot.atSeconds;
      const current = i === activeIndex;
      return <g key={i} opacity={revealed ? 1 : 0.24}>
        <circle cx="928" cy={310 + i * 66} r="10" fill={current ? colors[i] : 'none'} stroke={colors[i]} strokeWidth="1"/>
        <text x="928" y={314 + i * 66} fill={current ? t.background : colors[i]} textAnchor="middle" fontSize="12">{i + 1}</text>
        <text x="951" y={306 + i * 66} fill={current ? t.foreground : t.muted} fontSize="20">{shot.label}</text>
        <text x="951" y={328 + i * 66} fill={t.muted} fontSize="12">{shot.speedFraction.toFixed(2)} × 圆轨道速度</text>
      </g>;
    })}
    <g opacity={smooth((seconds - orbitStart - 1) / 1)}>
      <path d="M918 492H1220" stroke={t.muted} strokeOpacity="0.2"/>
      <text x="918" y="525" fill={t.secondary} fontSize="21">向前飞 + 持续向内落</text>
      <text x="918" y="555" fill={t.foreground} fontSize="24" fontWeight="600">不断错过地面</text>
    </g>
    <text x="48" y="602" fill={t.muted} fontSize="12">同一地球 · 同一高度 · 同一引力定律</text>
  </svg>;
};
