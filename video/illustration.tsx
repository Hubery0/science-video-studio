import React, {useId} from 'react';
import type {z} from 'zod';
import {illustrationFrame} from '../engine/illustration.mjs';
import type {illustrationSchema} from '../engine/illustration.mjs';
import type {ThemeTokens} from './kit';

type IllustrationVisual = z.infer<typeof illustrationSchema>;

export type IllustrationSceneProps = {
  visual: IllustrationVisual;
  seconds: number;
  durationSeconds: number;
  beatFrames: number;
  fps: number;
  theme: ThemeTokens;
  /** 容器宽高比（高/宽），决定 viewBox 高度，避免竖屏被横向裁切。 */
  aspect: number;
  /** 用于稳定确定性随机与渐变 id。 */
  seed: number;
};

const angleOf = (cx: number, cy: number, x: number, y: number) => Math.atan2(y - cy, x - cx);

/**
 * resolver 返回的是按 kind 分类的联合类型；这里显式声明每一类的形状，
 * 避免 TS 把不同图层的字段并成可空，从而在渲染时到处 ! 断言。
 */
type SunEl = {kind: 'sun'; x: number; y: number; r: number; color: string; glow: number; opacity: number};
type BeamEl = {kind: 'beam'; x1: number; y1: number; cx: number; cy: number; x2: number; y2: number; color: string; width: number; draw: number; arrow: boolean; opacity: number};
type SphereEl = {kind: 'sphere'; x: number; y: number; r: number; color: string; rim: string | null};
type RingEl = {kind: 'ellipse'; x: number; y: number; r: number; color: string; width: number; dash: number; phase: number};
type GroundEl = {kind: 'ground'; y: number; height: number; color: string; opacity: number};
type MountainEl = {kind: 'mountain'; path: string; color: string; opacity: number; blur: number};
type MistEl = {kind: 'mist'; y: number; height: number; color: string; opacity: number};
type CityEl = {kind: 'city'; skyline: {x: number; width: number; height: number; depth: number; windows: number; lit: number}[]; groundY: number; color: string; accent: string; opacity: number; glow: number; wet: boolean; dx: number};
type SpeedEl = {kind: 'speedlines'; x: number; y: number; lines: {angle: number; inner: number; width: number}[]; color: string; opacity: number; reach: number};
type ShaftEl = {kind: 'shaft'; x1: number; y1: number; x2: number; y2: number; width: number; color: string; opacity: number};
type FigureEl = {
  kind: 'figure'; x: number; feetY: number; offsetY: number; height: number;
  headR: number; headY: number; bodyTop: number; shoulderW: number; hipW: number;
  color: string; accent: string; raise: boolean; hat: boolean; flip: boolean; opacity: number;
  rim: string | null; rimDx: number; outline: string | null; variant: 'silhouette' | 'cyber';
};
type CoinEl = {kind: 'coin'; x: number; y: number; rx: number; ry: number; color: string; rim: string; opacity: number};
type DotEl = {kind: 'dot'; x: number; y: number; r: number; color: string; opacity: number};

const of = <T,>(elements: {kind: string}[]): T[] => elements as unknown as T[];

/** 人物剪影：躯干 + 腿块 + 头 + 三角帽 + 可选举手；比例全部由 height 推导。 */
const Figure: React.FC<{fig: FigureEl}> = ({fig}) => {
  const {x, feetY, bodyTop, shoulderW, hipW, headR, headY, height: h, color, accent, raise, hat, flip, opacity} = fig;
  const hipY = feetY - h * 0.30;
  const torso = `M${x - shoulderW / 2},${bodyTop} L${x + shoulderW / 2},${bodyTop} L${x + hipW / 2},${hipY} L${x - hipW / 2},${hipY} Z`;
  // 两条分开的腿：整块梯形会读成裙子，分腿才像人。
  const legGap = hipW * 0.10;
  const legTop = hipY - h * 0.005;
  const legs = [
    `M${x - hipW * 0.46},${legTop} L${x - legGap},${legTop} L${x - legGap},${feetY} L${x - hipW * 0.40},${feetY} Z`,
    `M${x + legGap},${legTop} L${x + hipW * 0.46},${legTop} L${x + hipW * 0.40},${feetY} L${x + legGap},${feetY} Z`,
  ];
  const armSide = flip ? -1 : 1;
  return (
    <g transform={`translate(0 ${fig.offsetY})`} opacity={opacity}>
      {fig.rim ? (
        <g transform={`translate(${fig.rimDx} 0)`} opacity="0.9" style={{filter: 'blur(0.7px)'}}>
          <path d={torso} fill={fig.rim}/>
          {legs.map((d, i) => <path key={i} d={d} fill={fig.rim ?? undefined}/>)}
          <circle cx={x} cy={headY} r={headR} fill={fig.rim}/>
        </g>
      ) : null}
      {fig.variant === 'cyber' ? (
        <g>
          {/* 长大衣：肩线更宽、下摆更长，高领 + 面罩光 */}
          <path d={`M${x - shoulderW * 0.62},${bodyTop} L${x + shoulderW * 0.62},${bodyTop} L${x + shoulderW * 0.74},${feetY} L${x - shoulderW * 0.74},${feetY} Z`} fill={color}/>
          <path d={`M${x - shoulderW * 0.62},${bodyTop} L${x},${bodyTop + h * 0.1} L${x + shoulderW * 0.62},${bodyTop} L${x + shoulderW * 0.5},${bodyTop + h * 0.06} L${x},${bodyTop + h * 0.15} L${x - shoulderW * 0.5},${bodyTop + h * 0.06} Z`} fill={accent} opacity="0.55"/>
          <rect x={x - headR * 0.95} y={headY - headR * 0.12} width={headR * 1.9} height={Math.max(1.2, headR * 0.42)} rx={headR * 0.2} fill={accent} opacity="0.9"/>
          <path d={`M${x - shoulderW * 0.62},${bodyTop} L${x - shoulderW * 0.74},${feetY}`} stroke={accent} strokeWidth={Math.max(1, h * 0.016)} opacity="0.9"/>
        </g>
      ) : (
        <path d={torso} fill={color} stroke={fig.outline ?? undefined} strokeWidth={fig.outline ? Math.max(1, h * 0.03) : undefined}/>
      )}
      {legs.map((d, i) => <path key={i} d={d} fill={color} opacity="0.88"/>)}
      <rect x={x - hipW * 0.52} y={bodyTop + h * 0.30} width={hipW * 1.04} height={Math.max(0.5, h * 0.045)} fill={accent} opacity="0.9"/>
      {raise ? (
        <line x1={x + armSide * shoulderW * 0.34} y1={bodyTop + h * 0.03}
          x2={x + armSide * shoulderW * 1.05} y2={bodyTop - h * 0.30}
          stroke={color} strokeWidth={Math.max(0.5, h * 0.055)} strokeLinecap="round"/>
      ) : null}
      <circle cx={x} cy={headY} r={headR} fill={color} stroke={fig.outline ?? undefined} strokeWidth={fig.outline ? Math.max(1, h * 0.03) : undefined}/>
      {hat && fig.variant !== 'cyber' ? (
        <g>
          {/* 三角帽：宽檐 + 两个下凹的峰，避免画成一把伞 */}
          <path
            d={`M${x - headR * 1.55},${headY - headR * 0.30} Q${x - headR * 0.78},${headY - headR * 1.95} ${x},${headY - headR * 1.62} Q${x + headR * 0.78},${headY - headR * 1.95} ${x + headR * 1.55},${headY - headR * 0.30} Z`}
            fill={accent}/>
          <ellipse cx={x} cy={headY - headR * 0.30} rx={headR * 1.58} ry={headR * 0.17} fill={accent} opacity="0.92"/>
        </g>
      ) : null}
    </g>
  );
};

/** 金币：一圈椭圆加一道内圈高光，堆叠时靠 y 偏移表现层次。 */
const Coin: React.FC<{coin: CoinEl}> = ({coin}) => (
  <g opacity={coin.opacity}>
    <ellipse cx={coin.x} cy={coin.y} rx={coin.rx} ry={coin.ry} fill={coin.color} stroke={coin.rim} strokeWidth={Math.max(0.2, coin.ry * 0.16)} strokeOpacity="0.65"/>
    <ellipse cx={coin.x} cy={coin.y} rx={coin.rx * 0.52} ry={coin.ry * 0.44} fill="none" stroke={coin.rim} strokeWidth={Math.max(0.12, coin.ry * 0.1)} strokeOpacity="0.5"/>
  </g>
);

/**
 * 程序化插画渲染。
 *
 * 所有几何由 illustrationFrame() 算好，这里只做 SVG 映射；
 * 因此几何可以在 Node 里断言，组件不需要被测试框架渲染。
 */
export const IllustrationScene: React.FC<IllustrationSceneProps> = ({visual, seconds, durationSeconds, beatFrames, fps, theme, aspect, seed}) => {
  // 不用 useId：React 19 返回的 id 含 «» 这类字符，url(#…) 解析会失败，导致渐变整体不生效。
  // seed 由场景 id 推导，天然稳定且每次渲染一致。
  const uid = `ill-${seed}`;
  const glow = theme.surface.glow ?? 0;
  const frame = illustrationFrame(visual, {seconds, durationSeconds, beatFrames, fps, seed, aspect});
  const skyTop = frame.background?.top ?? theme.background;
  const skyBottom = frame.background?.bottom ?? theme.background;
  const suns = of<SunEl>(frame.elements.filter(e => e.kind === 'sun'));
  const beams = of<BeamEl>(frame.elements.filter(e => e.kind === 'beam'));
  const spheres = of<SphereEl>(frame.elements.filter(e => e.kind === 'sphere'));
  const ellipses = of<RingEl>(frame.elements.filter(e => e.kind === 'ellipse'));
  const grounds = of<GroundEl>(frame.elements.filter(e => e.kind === 'ground'));
  const mountains = of<MountainEl>(frame.elements.filter(e => e.kind === 'mountain'));
  const mists = of<MistEl>(frame.elements.filter(e => e.kind === 'mist'));
  const shafts = of<ShaftEl>(frame.elements.filter(e => e.kind === 'shaft'));
  const cities = of<CityEl>(frame.elements.filter(e => e.kind === 'city'));
  const speeds = of<SpeedEl>(frame.elements.filter(e => e.kind === 'speedlines'));
  const dots = of<DotEl>(frame.elements.filter(e => e.kind === 'dot'));
  const figures = of<FigureEl>(frame.elements.filter(e => e.kind === 'figure'));
  const coins = of<CoinEl>(frame.elements.filter(e => e.kind === 'coin'));

  return (
    <svg viewBox={frame.viewBox} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" role="img" aria-label="程序化示意插画，非实拍" style={{display: 'block'}}>
      <defs>
        <filter id="ill-bloom" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="5" result="blur"/>
          <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1.6 0" result="boost"/>
          <feMerge>
            <feMergeNode in="boost"/>
            <feMergeNode in="boost"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop}/>
          <stop offset="100%" stopColor={skyBottom}/>
        </linearGradient>
        {/* 未指定天空时给一层柔和顶光，避免整块纯色显得平；暗场风格下更强，形成舞台光池 */}
        <radialGradient id={`spot-${uid}`} cx="50%" cy="18%" r="72%">
          <stop offset="0%" stopColor={theme.foreground} stopOpacity={0.10 + glow * 0.12}/>
          <stop offset="55%" stopColor={theme.foreground} stopOpacity={0.03 + glow * 0.05}/>
          <stop offset="100%" stopColor={theme.foreground} stopOpacity="0"/>
        </radialGradient>
        {suns.map((sun, i) => (
          <radialGradient key={`glow-${i}`} id={`glow-${uid}-${i}`}>
            <stop offset="0%" stopColor={sun.color} stopOpacity={0.55 * sun.glow}/>
            <stop offset="55%" stopColor={sun.color} stopOpacity={0.16 * sun.glow}/>
            <stop offset="100%" stopColor={sun.color} stopOpacity="0"/>
          </radialGradient>
        ))}
        {spheres.map((sphere, i) => (
          <radialGradient key={`sphere-${i}`} id={`sphere-${uid}-${i}`} cx="35%" cy="32%" r="78%">
            {/* 高光用球体自身的亮色，不要用 rim：用 rim 会在浅底上变成一团黑心 */}
            <stop offset="0%" stopColor={sphere.rim ?? sphere.color} stopOpacity="0.28"/>
            <stop offset="38%" stopColor={sphere.color}/>
            <stop offset="100%" stopColor={theme.background}/>
          </radialGradient>
        ))}
      </defs>

      {/* 纯色兜底：即使渐变引用失效也不会露出上层容器的底色差异 */}
      <rect x="0" y="0" width={frame.viewW} height={frame.viewH} fill={skyBottom}/>
      <rect x="0" y="0" width={frame.viewW} height={frame.viewH} fill={`url(#sky-${uid})`}/>
      {frame.background ? null : <rect x="0" y="0" width={frame.viewW} height={frame.viewH} fill={`url(#spot-${uid})`}/>}

      {suns.map((sun, i) => (
        <g key={`sun-${i}`} opacity={sun.opacity}>
          <circle cx={sun.x} cy={sun.y} r={sun.r * 4.2} fill={`url(#glow-${uid}-${i})`}/>
          <circle cx={sun.x} cy={sun.y} r={sun.r} fill={sun.color}/>
        </g>
      ))}

      {/* 舞台辉光：把光源与金币再画一遍并模糊，叠在原图下形成 bloom。
          这是"华丽感"的主要来源，强度由风格包的 surface.glow 控制。 */}
      {glow > 0 ? (
        <g style={{filter: `blur(${(1.4 + glow * 3.6).toFixed(2)}px)`}} opacity={0.42 + glow * 0.3}>
          {suns.map((sun, i) => (
            <circle key={`sunb-${i}`} cx={sun.x} cy={sun.y} r={sun.r * 1.5} fill={sun.color} opacity={sun.opacity * 0.9}/>
          ))}
          {coins.map((coin, i) => (
            <ellipse key={`coinb-${i}`} cx={coin.x} cy={coin.y} rx={coin.rx * 1.5} ry={coin.ry * 1.7} fill={coin.color} opacity={coin.opacity * 0.85}/>
          ))}
          {beams.map((beam, i) => (
            <path key={`beamb-${i}`} d={`M${beam.x1},${beam.y1} Q${beam.cx},${beam.cy} ${beam.x2},${beam.y2}`} fill="none" stroke={beam.color} strokeWidth={beam.width * 2.2} strokeLinecap="round" opacity={beam.opacity * 0.5}/>
          ))}
        </g>
      ) : null}

      {shafts.map((shaft, i) => {
        const apexHalf = Math.max(0.6, shaft.width * 0.08);
        const points = [
          [shaft.x1 - apexHalf, shaft.y1],
          [shaft.x1 + apexHalf, shaft.y1],
          [shaft.x2 + shaft.width, shaft.y2],
          [shaft.x2 - shaft.width, shaft.y2],
        ].map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`).join(' ');
        return (
          <g key={`shaft-${i}`} opacity={shaft.opacity} style={{filter: 'blur(3.5px)'}}>
            <linearGradient id={`shaft-g-${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={shaft.color} stopOpacity="0.85"/>
              <stop offset="55%" stopColor={shaft.color} stopOpacity="0.35"/>
              <stop offset="100%" stopColor={shaft.color} stopOpacity="0"/>
            </linearGradient>
            <polygon points={points} fill={`url(#shaft-g-${uid}-${i})`}/>
          </g>
        );
      })}

      {cities.map((city, i) => (
        <g key={`city-${i}`} opacity={city.opacity} transform={`translate(${city.dx.toFixed(1)} 0)`}>
          <defs>
            <radialGradient id={`wet-${uid}-${i}`} cx="50%" cy="0%" r="90%">
              <stop offset="0%" stopColor={city.accent} stopOpacity={0.5 * city.glow}/>
              <stop offset="100%" stopColor={city.accent} stopOpacity="0"/>
            </radialGradient>
          </defs>
          {/* 霓虹溢出：把整组过一遍 bloom 滤镜，窗光就会照亮周围空气 */}
          <g filter={city.glow > 0.4 ? 'url(#ill-bloom)' : undefined}>
            {city.skyline.map((building, j) => (
              <g key={j}>
                {/* 顶面：最亮，带一点冷色反射 */}
                <polygon
                  points={`${building.x},${city.groundY - building.height} ${building.x + building.width},${city.groundY - building.height} ${building.x + building.width + building.depth},${city.groundY - building.height - building.depth * 0.52} ${building.x + building.depth},${city.groundY - building.height - building.depth * 0.52}`}
                  fill={city.accent}
                  opacity={0.28 + city.glow * 0.22}
                />
                {/* 侧面：比正面亮一档，立体感主要靠这一面 */}
                <polygon
                  points={`${building.x + building.width},${city.groundY - building.height} ${building.x + building.width + building.depth},${city.groundY - building.height - building.depth * 0.52} ${building.x + building.width + building.depth},${city.groundY - building.depth * 0.52} ${building.x + building.width},${city.groundY}`}
                  fill={city.color}
                  opacity="0.95"
                />
                <polygon
                  points={`${building.x + building.width},${city.groundY - building.height} ${building.x + building.width + building.depth},${city.groundY - building.height - building.depth * 0.52} ${building.x + building.width + building.depth},${city.groundY - building.depth * 0.52} ${building.x + building.width},${city.groundY}`}
                  fill={city.accent}
                  opacity={0.16 + city.glow * 0.18}
                />
                <rect x={building.x} y={city.groundY - building.height} width={building.width} height={building.height} fill={city.color}/>
                {Array.from({length: building.windows}).map((_, k) => (
                  <rect
                    key={k}
                    x={building.x + building.width * 0.16}
                    y={city.groundY - building.height + 8 + k * (building.height / (building.windows + 1))}
                    width={building.width * 0.5}
                    height={2.4}
                    fill={city.accent}
                    opacity={(0.35 + ((k * 37 + j * 13) % 10) / 16) * (0.35 + city.glow * 0.65)}
                  />
                ))}
                <rect x={building.x} y={city.groundY - building.height - building.depth * 0.52 - 2} width={building.width + building.depth} height="2" fill={city.accent} opacity={0.6 * city.glow}/>
              </g>
            ))}
          </g>
          {city.wet ? (
            <g opacity={0.55 * city.glow}>
              {city.skyline.slice(0, 14).map((building, k) => (
                <rect
                  key={`w-${k}`}
                  x={building.x + building.width * 0.3}
                  y={city.groundY}
                  width={Math.max(1, building.width * 0.16)}
                  height={(frame.viewH - city.groundY) * (0.35 + (k % 4) * 0.12)}
                  fill={`url(#wet-${uid}-${i})`}
                />
              ))}
            </g>
          ) : null}
          <rect x="0" y={city.groundY} width={frame.viewW} height={Math.max(0, frame.viewH - city.groundY)} fill={city.color}/>
        </g>
      ))}

      {speeds.map((speed, i) => (
        <g key={`speed-${i}`} opacity={speed.opacity}>
          {speed.lines.map((line, k) => (
            <line
              key={k}
              x1={speed.x + Math.cos(line.angle) * speed.reach * line.inner}
              y1={speed.y + Math.sin(line.angle) * speed.reach * line.inner}
              x2={speed.x + Math.cos(line.angle) * speed.reach}
              y2={speed.y + Math.sin(line.angle) * speed.reach}
              stroke={speed.color}
              strokeWidth={line.width}
              opacity="0.55"
            />
          ))}
        </g>
      ))}

      {mountains.map((mountain, i) => (
        <path key={`mtn-${i}`} d={mountain.path} fill={mountain.color} opacity={mountain.opacity} style={{filter: mountain.blur ? `blur(${mountain.blur}px)` : undefined}}/>
      ))}

      {mists.map((mist, i) => (
        <g key={`mist-${i}`}>
          {/* 雾带用上下渐变收边，避免出现一条硬水平线 */}
          <linearGradient id={`mist-${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={mist.color} stopOpacity="0"/>
            <stop offset="50%" stopColor={mist.color} stopOpacity={mist.opacity}/>
            <stop offset="100%" stopColor={mist.color} stopOpacity="0"/>
          </linearGradient>
          <rect x="0" y={mist.y - mist.height / 2} width="100" height={mist.height} fill={`url(#mist-${uid}-${i})`}/>
        </g>
      ))}

      {grounds.map((ground, i) => (
        <g key={`ground-${i}`}>
          {/* 地面上下都要收边：只在下缘淡出会留下一条"墙"似的硬线 */}
          <linearGradient id={`ground-${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ground.color} stopOpacity="0"/>
            <stop offset="14%" stopColor={ground.color} stopOpacity={ground.opacity}/>
            <stop offset="55%" stopColor={ground.color} stopOpacity={ground.opacity * 0.6}/>
            <stop offset="100%" stopColor={ground.color} stopOpacity="0"/>
          </linearGradient>
          <rect x="0" y={ground.y} width="100" height={ground.height} fill={`url(#ground-${uid}-${i})`}/>
        </g>
      ))}

      {spheres.map((sphere, i) => (
        <g key={`sphere-${i}`}>
          <circle cx={sphere.x} cy={sphere.y} r={sphere.r * 1.08} fill={theme.secondary} opacity="0.12"/>
          <circle cx={sphere.x} cy={sphere.y} r={sphere.r} fill={`url(#sphere-${uid}-${i})`}/>
          {sphere.rim ? <circle cx={sphere.x} cy={sphere.y} r={sphere.r} fill="none" stroke={sphere.rim} strokeWidth="0.25" opacity="0.55"/> : null}
        </g>
      ))}

      {ellipses.map((ring, i) => (
        <g key={`ring-${i}`} transform={`rotate(${ring.phase} ${ring.x} ${ring.y})`}>
          <ellipse cx={ring.x} cy={ring.y} rx={ring.r} ry={ring.r * 0.46} fill="none" stroke={ring.color} strokeWidth={ring.width} strokeDasharray={ring.dash ? `${ring.dash} ${ring.dash}` : undefined} opacity="0.75"/>
        </g>
      ))}

      {beams.map((beam, i) => {
        const angle = angleOf(beam.cx, beam.cy, beam.x2, beam.y2);
        const head = 3.2;
        const arrow = `${beam.x2},${beam.y2} ${beam.x2 - head * Math.cos(angle - 0.4)},${beam.y2 - head * Math.sin(angle - 0.4)} ${beam.x2 - head * Math.cos(angle + 0.4)},${beam.y2 - head * Math.sin(angle + 0.4)}`;
        return (
          <g key={`beam-${i}`} opacity={beam.opacity}>
            {/* 三层光晕 + 一条柔芯：实芯不透明度随 glow 变化，
                暗场需要亮光柱，浅底水墨只需要一层薄光，否则会像激光 */}
            <path d={`M${beam.x1},${beam.y1} Q${beam.cx},${beam.cy} ${beam.x2},${beam.y2}`} fill="none" stroke={beam.color} strokeWidth={beam.width * 8} strokeLinecap="round" opacity="0.06" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - beam.draw}/>
            <path d={`M${beam.x1},${beam.y1} Q${beam.cx},${beam.cy} ${beam.x2},${beam.y2}`} fill="none" stroke={beam.color} strokeWidth={beam.width * 4} strokeLinecap="round" opacity={0.12 + glow * 0.12} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - beam.draw}/>
            <path d={`M${beam.x1},${beam.y1} Q${beam.cx},${beam.cy} ${beam.x2},${beam.y2}`} fill="none" stroke={beam.color} strokeWidth={beam.width} strokeLinecap="round" opacity={0.22 + glow * 0.7} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - beam.draw}/>
            {beam.arrow ? <polygon points={arrow} fill={beam.color} opacity={0.35 + glow * 0.6}/> : null}
          </g>
        );
      })}

      {dots.map((dot, i) => (
        <circle key={`dot-${i}`} cx={dot.x} cy={dot.y} r={dot.r} fill={dot.color} opacity={dot.opacity}/>
      ))}

      {figures.map((fig, i) => <Figure key={`fig-${i}`} fig={fig}/>)}

      {coins.map((coin, i) => <Coin key={`coin-${i}`} coin={coin}/>)}
    </svg>
  );
};
