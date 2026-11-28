import React from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {z} from 'zod';
import {projectSchema, resolveTheme, timeline} from '../engine/schema.mjs';
import {orbitVectors} from './physics.mjs';
import {CannonExperiment} from './cannon';
import {DiagramScene} from './diagram';
import {MeasurementScene} from './measurement';
import {IllustrationScene} from './illustration';
import {AllocationScene} from './allocation';
import {FxLayer} from './fx';
import {VerticalScene} from './layouts/vertical';
import {PosterScene} from './layouts/poster';
import {CinematicScene} from './layouts/cinematic';
import {
  Body, Caption, Eyebrow, Footnote, HeaderBar, Headline, KeyPoints, ProgressLine, Texture, VisualFrame,
  entranceMap, entrancePlan, sceneEnvelope, sceneLayout, staggerStyle, virtualCanvas, alpha,
} from './kit';
import type {ThemeTokens} from './kit';
/**
 * 从 direction.action 的自然语言里解析镜头运动。
 * 这样运镜词库（motion/index.html）写的那句话，才会真的作用到画面上。
 */
const CAMERA_FROM_ACTION: Array<[RegExp, string]> = [
  [/推近|推进|push\s*in/i, 'push-in'],
  [/拉远|拉出|pull\s*(back|out)/i, 'push-out'],
  [/左摇|左移/i, 'pan-left'],
  [/右摇|横摇|右移|跟拍|truck|pan/i, 'pan-right'],
  [/纵摇|下摇|tilt/i, 'tilt-down'],
  [/升降|升起|crane/i, 'crane-up'],
  [/环绕|orbit/i, 'orbit'],
  [/手持|晃动|handheld/i, 'pulse'],
  [/冲击|crash/i, 'crash-in'],
  [/变焦|zoom|推镜/i, 'push-in'],
  [/甩|whip/i, 'pan-right'],
  [/定格|freeze|不动|固定机位/i, 'none'],
];

function cameraKindFor(scene: {direction?: {action?: string}}): string | undefined {
  const action = scene?.direction?.action ?? '';
  for (const [pattern, kind] of CAMERA_FROM_ACTION) if (pattern.test(action)) return kind;
  return undefined;
}

import {cameraStyle} from '../engine/grammar.mjs';

type Project = z.infer<typeof projectSchema>;
type Scene = Project['scenes'][number];
type Cue = {text: string; asset?: string; start: number; durationInFrames: number};
type Assets = {cues: Cue[]; frames?: string[]; media?: string; narration?: {asset: string; start: number; durationInFrames: number}};
export type VideoProps = {project: Project; assets: Record<string, Assets>};

const asTheme = (theme: unknown) => theme as ThemeTokens;

const countLines = (text: string, capacity: number) => text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil([...line].reduce((units, ch) => units + (ch.charCodeAt(0) > 255 ? 1 : 0.55), 0) / capacity)), 0);

/** 文字区超出可用高度时按比例缩小，而不是让标题压到图形上。 */
function fitScale(theme: ThemeTokens, scene: Scene, portrait: boolean, region: {width: number; height: number}) {
  const headlineSize = (portrait ? 52 : 59) * theme.type.headingScale * theme.composition.titleScale * (theme.composition.posterTitle ? 1.28 : 1);
  const perLine = Math.max(5, Math.floor(region.width / headlineSize));
  const headlineLines = countLines(scene.heading, perLine);
  const bodySize = 20;
  const bodyLines = countLines(scene.description, region.width / bodySize);
  const pointLineHeight = (portrait ? 17 : 16) * 1.5 + 10;
  const pointsHeight = scene.keyPoints.length * pointLineHeight;
  const eyebrowBlock = 15 * 1.4 + (portrait ? 22 : 26);
  const bodyBlock = bodyLines * bodySize * 1.75 + (portrait ? 34 : 48);
  const needed = eyebrowBlock + headlineLines * headlineSize * theme.type.lineHeight + bodyBlock + pointsHeight;
  return Math.min(1, region.height / Math.max(1, needed));
}

const Orbit: React.FC<{visual: Extract<Scene['visual'], {type: 'orbit'}>; theme: ThemeTokens; progress: number}> = ({visual, theme: t, progress}) => {
  const theta = -0.65 + progress * Math.PI * 2 * visual.turns;
  const {position: p, velocity: v, acceleration: a} = orbitVectors(theta);
  const x = 320 + p.x;
  const y = 250 + p.y;
  const gravity = visual.mode !== 'inertia';
  const velocity = visual.mode !== 'gravity';
  const path = Array.from({length: 65}, (_, i) => {const q = orbitVectors(theta - 1.1 + i / 64 * 1.1).position; return `${i === 0 ? 'M' : 'L'}${320 + q.x},${250 + q.y}`;}).join(' ');
  return <svg width="100%" height="100%" viewBox="0 0 640 540" role="img" aria-label="地球引力与月球速度方向的圆轨道示意图">
    <defs>
      <radialGradient id="earth"><stop stopColor={t.secondary}/><stop offset="0.5" stopColor="#28608b"/><stop offset="1" stopColor="#10243f"/></radialGradient>
      <radialGradient id="halo"><stop stopColor={t.secondary} stopOpacity="0.15"/><stop offset="1" stopColor={t.secondary} stopOpacity="0"/></radialGradient>
      <marker id="gravity-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill={t.accent}/></marker>
      <marker id="velocity-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill={t.secondary}/></marker>
    </defs>
    <circle cx="320" cy="250" r="210" fill="url(#halo)"/>
    <circle cx="320" cy="250" r="150" fill="none" stroke={t.muted} strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="3 7"/>
    <path d={path} fill="none" stroke={t.secondary} strokeWidth="3" opacity="0.65"/>
    <circle cx="320" cy="250" r="47" fill="url(#earth)" stroke={t.secondary} strokeOpacity="0.6"/>
    <ellipse cx="320" cy="250" rx="20" ry="47" fill="none" stroke={t.secondary} opacity="0.3"/>
    <ellipse cx="320" cy="250" rx="46" ry="17" fill="none" stroke={t.secondary} opacity="0.3"/>
    <text x="320" y="322" textAnchor="middle" fill={t.muted} fontSize="18">地球</text>
    {visual.mode === 'inertia' && <line x1={x} y1={y} x2={x + v.x * 150} y2={y + v.y * 150} stroke={t.secondary} strokeWidth="2" strokeDasharray="5 6" opacity="0.5"/>}
    {gravity && <><line x1={x} y1={y} x2={x + a.x * 86} y2={y + a.y * 86} stroke={t.accent} strokeWidth="3" markerEnd="url(#gravity-arrow)"/><text x={x + a.x * 72} y={y + a.y * 72 - 20} textAnchor="middle" fill={t.accent} fontSize="20">引力</text></>}
    {velocity && <><line x1={x} y1={y} x2={x + v.x * 92} y2={y + v.y * 92} stroke={t.secondary} strokeWidth="3" markerEnd="url(#velocity-arrow)"/><text x={x + v.x * 118} y={y + v.y * 118 + 5} textAnchor="middle" fill={t.secondary} fontSize="20">速度</text></>}
    <circle cx={x} cy={y} r="12" fill={t.foreground}/>
    <circle cx={x - 3} cy={y - 3} r="3" fill={t.background} opacity="0.2"/>
    <text x={x + 23} y={y - 19} fill={t.foreground} fontSize="18">月球</text>
    <text x="320" y="505" textAnchor="middle" fill={t.muted} fontSize="16" letterSpacing="3">{visual.mode === 'combined' ? '速度与加速度，不是同一方向' : visual.mode === 'gravity' ? '方向在变，轨迹就会弯曲' : '虚线：撤去引力后的切线方向'}</text>
  </svg>;
};

const Visual: React.FC<{scene: Scene; asset?: Assets; theme: ThemeTokens; frame: number; duration: number; portrait: boolean; beatFrames: number; aspect: number}> = ({scene, asset, theme: t, frame, duration, portrait, beatFrames, aspect}) => {
  // Hooks 必须在所有分支之前调用；放在条件里会在切换视觉类型时破坏调用顺序。
  const {fps: visualFps} = useVideoConfig();
  const visual = scene.visual;
  if (visual.type === 'orbit') return <Orbit visual={visual} theme={t} progress={frame / duration}/>;
  if (visual.type === 'cannon' || visual.type === 'diagram' || visual.type === 'measurement') return null;
  if (visual.type === 'blender') {
    if (!asset?.frames?.length) return <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', color: t.muted, fontSize: 24}}>三维镜头尚未准备，请先运行 render</AbsoluteFill>;
    return <Img src={staticFile(asset.frames[Math.min(frame, asset.frames.length - 1)])} style={{display: 'block', width: 'auto', height: '100%', maxWidth: '100%', margin: '0 auto', objectFit: 'contain', maskImage: 'radial-gradient(ellipse at center, black 38%, transparent 70%)'}}/>;
  }
  if (visual.type === 'media') {
    if (!asset?.media) throw new Error(`Missing prepared media: ${scene.id}`);
    const style: React.CSSProperties = {width: '100%', height: '100%', objectFit: visual.fit};
    return visual.kind === 'image' ? <Img src={staticFile(asset.media)} style={style}/> : <OffthreadVideo src={staticFile(asset.media)} muted style={style}/>;
  }
  if (visual.type === 'aivideo') {
    if (!asset?.media) throw new Error(`Missing prepared media: ${scene.id}`);
    return <OffthreadVideo src={staticFile(asset.media)} muted style={{width: '100%', height: '100%', objectFit: visual.fit}}/>;
  }
  if (visual.type === 'illustration') {
    const seed = [...scene.id].reduce((n, ch) => n + ch.charCodeAt(0), 7);
    return <IllustrationScene
      visual={visual}
      seconds={frame / visualFps}
      durationSeconds={duration / visualFps}
      beatFrames={beatFrames}
      fps={visualFps}
      theme={t}
      aspect={aspect}
      seed={seed}
    />;
  }
  if (visual.type === 'allocation') {
    return <AllocationScene visual={visual} progress={frame / Math.max(1, duration - 1)} seconds={frame / visualFps} fps={visualFps} theme={t} portrait={portrait}/>;
  }
  if (visual.type === 'chart') {
    const max = Math.max(1, ...visual.values);
    const gap = portrait ? 18 : 24;
    return <div style={{display: 'flex', flexDirection: 'column', gap, justifyContent: 'center', height: '100%', padding: portrait ? '0 16px' : '0 18px'}}>{visual.labels.map((label, i) => <div key={i} style={{fontFamily: t.fonts.body, fontSize: portrait ? 19 : 20}}><div style={{display: 'flex', justifyContent: 'space-between', marginBottom: 9}}><span>{label}</span><span style={{color: t.accent}}>{visual.values[i]} {visual.unit}</span></div><div style={{height: Math.max(8, t.composition.ruleWeight * 4), background: `${t.muted}20`}}><div style={{height: '100%', background: i % 2 ? t.secondary : t.accent, width: `${visual.values[i] / max * 100 * interpolate(frame, [0, 24], [0, 1], {extrapolateRight: 'clamp'})}%`}}/></div></div>)}</div>;
  }
  if (visual.type === 'kinetic') {
    const longest = Math.max(...visual.lines.map(line => [...line].length));
    const size = Math.min(62, Math.max(30, Math.floor(640 / Math.max(1, longest)) * 1.15));
    return <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, height: '100%', padding: '0 20px', fontFamily: t.fonts.heading, fontSize: size, fontWeight: t.type.headingWeight, letterSpacing: t.type.tracking, textAlign: 'center', color: t.foreground, lineHeight: 1.2}}>{visual.lines.map((line, i) => {
      const at = i * Math.max(6, beatFrames);
      const p = interpolate(frame, [at, at + 10], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      return <div key={i} style={{opacity: p, transform: `translateY(${(1 - p) * 18}px)`}}>{line}</div>;
    })}</div>;
  }
  const compact = portrait ? 0.92 : 1;
  const rowGap = Math.round((visual.items.length > 3 ? 16 : 26) * compact);
  return <div style={{display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: rowGap, height: '100%', padding: '0 10px'}}>{visual.items.map((item, i) => {
    const at = i * Math.max(4, t.motion.staggerFrames);
    const opacity = interpolate(frame, [at, at + t.tempo.entranceFrames], [0.15, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    return <div key={i} style={{display: 'flex', gap: Math.round(22 * compact), opacity, alignItems: 'center', borderBottom: `${t.composition.ruleWeight}px solid ${t.muted}35`, paddingBottom: Math.round(20 * compact)}}><span style={{fontFamily: t.fonts.heading, fontSize: Math.round(38 * compact), fontWeight: 300, color: i % 2 ? t.secondary : t.accent}}>0{i + 1}</span><div><div style={{fontFamily: t.fonts.heading, fontSize: Math.round(27 * compact), fontWeight: 600, marginBottom: 5}}>{item.label}</div><div style={{fontFamily: t.fonts.body, fontSize: Math.round(18 * compact), color: t.muted}}>{item.detail}</div></div></div>;
  })}</div>;
};

const sourceLine = (scene: Scene, project: Project) => scene.sourceIds
  .map(id => project.sources.find(s => s.id === id)?.title.split(' — ')[0])
  .filter((value, i, all) => value && all.indexOf(value) === i)
  .join(' / ');

const SceneView: React.FC<{project: Project; scene: Scene; asset?: Assets; index: number; duration: number}> = ({project, scene, asset, index, duration}) => {
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const theme = asTheme(resolveTheme(project.style));
  const {portrait, baseWidth: w, baseHeight: h, scale} = virtualCanvas(width, height);
  const cue = asset?.cues.find(c => c.start <= frame && frame < c.start + c.durationInFrames);
  const progress = frame / Math.max(1, duration - 1);
  const envelope = sceneEnvelope(theme, frame, duration, theme.transition.frames);
  const sources = sourceLine(scene, project);
  const captionFontSize = Math.min(project.subtitles.fontSize, portrait ? 36 : 32);
  const layout = sceneLayout(theme, portrait, w, h, captionFontSize, scene.anchor);
  // 全片唯一节拍源：有 timing.bpm 就按 BPM 推导拍长，否则用风格包默认。
  const beatFrames = project.timing
    ? Math.max(4, Math.round((60 / project.timing.bpm) * project.fps))
    : theme.motion.beatFrames;

  const narrationAudio = <>
    {asset?.narration && <Sequence from={asset.narration.start} durationInFrames={asset.narration.durationInFrames}><Audio src={staticFile(asset.narration.asset)}/></Sequence>}
    {asset?.cues.filter(c => c.asset).map((c, i) => <Sequence key={i} from={c.start} durationInFrames={c.durationInFrames}><Audio src={staticFile(c.asset!)}/></Sequence>)}
  </>;

  const background = (
    <>
      <AbsoluteFill style={{background: theme.background}}/>
      <Texture theme={theme}/>
    </>
  );

  const captionNode = project.subtitles.enabled && cue
    ? <Caption theme={theme} text={cue.text} emphasis={scene.emphasis} frame={frame} startFrame={cue.start} durationInFrames={cue.durationInFrames} fontSize={captionFontSize} portrait={portrait} canvasWidth={w} canvasHeight={h}/>
    : null;

  const footnoteNode = <Footnote theme={theme} caveat={scene.caveat} sources={sources} portrait={portrait} width={w} placement={layout.footnote.placement} offset={layout.footnote.offset}/>;

  // 三维连续片段：整块画面由 Blender 帧驱动，文字与字幕只做覆盖。
  if (scene.visual.type === 'cannon') {
    return <AbsoluteFill style={{color: theme.foreground, fontFamily: theme.fonts.body}}>
      {background}
      <div style={{position: 'absolute', width: 1280, height: 720, transform: `scale(${width / 1280})`, transformOrigin: 'top left', opacity: envelope.opacity}}>
        <CannonExperiment visual={scene.visual} frame={frame} fps={fps} durationSeconds={duration / fps} theme={theme}/>
        {project.subtitles.enabled && cue && <div data-caption style={{position: 'absolute', bottom: 110, left: 50, right: 50, textAlign: 'center', fontFamily: theme.fonts.caption, fontSize: Math.min(project.subtitles.fontSize, 1140 / Math.max(...scene.narration.map(c => [...c.text].length))), whiteSpace: 'nowrap', lineHeight: 1.45, fontWeight: theme.caption.weight, color: theme.foreground}}>{cue.text}</div>}
        <div style={{position: 'absolute', bottom: 74, left: 48, right: 48, textAlign: 'center', fontFamily: theme.fonts.caption, fontSize: 12, color: theme.muted}}>{scene.caveat}</div>
      </div>
      <ProgressLine theme={theme} progress={progress} portrait={portrait}/>
      {narrationAudio}
    </AbsoluteFill>;
  }

  // diagram / measurement 自带完整版面：只在外面补上材质、页眉、字幕与出处。
  if (scene.visual.type === 'diagram' || scene.visual.type === 'measurement') {
    return <AbsoluteFill style={{color: theme.foreground, fontFamily: theme.fonts.body}}>
      {background}
      <div style={{position: 'absolute', width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', opacity: envelope.opacity}}>
        {scene.visual.type === 'diagram'
          ? <DiagramScene visual={scene.visual} seconds={frame / fps} width={w} height={h} heading={scene.heading} eyebrow={scene.eyebrow} theme={theme} fontFamily={theme.fonts.body}/>
          : <MeasurementScene visual={scene.visual} seconds={frame / fps} width={w} height={h} heading={scene.heading} eyebrow={scene.eyebrow} theme={theme} fontFamily={theme.fonts.body}/>}
        <HeaderBar theme={theme} domain={project.domain} mode={project.mode} index={index} total={project.scenes.length} portrait={portrait} width={w} height={h}/>
        {footnoteNode}
        {captionNode}
      </div>
      <ProgressLine theme={theme} progress={progress} portrait={portrait}/>
      {narrationAudio}
    </AbsoluteFill>;
  }

  // 竖排古文版式：换的是版面语言（文字方向、印章、无页眉），不是配色。
  // 电影版式：画面是主体，字只是字幕，压在画面下三分之一。
  if (theme.composition.archetype === 'cinematic') {
    const cinemaEntrance = entranceMap(theme, frame, duration);
    // 一镜到底靠的是持续推近：镜头运动必须真的作用在画面上，否则只是"静态图 + 字幕"。
    const cinemaMove = cameraKindFor(scene);
    const cinemaCamera = cameraStyle({
      kind: cinemaMove,
      intent: cinemaMove ? undefined : scene.motion,
      progress: frame / Math.max(1, duration - 1),
      amplitude: cinemaMove ? Math.min(1, theme.motion.drift * 1.8 + 0.25) : theme.motion.drift,
    });
    const cinemaScale = Math.max(1.04, cinemaCamera.scale);
    const visualNode = (
      <div style={{
        position: 'absolute', inset: 0,
        transform: `translate3d(${cinemaCamera.translateX.toFixed(2)}px, ${cinemaCamera.translateY.toFixed(2)}px, 0) scale(${cinemaScale.toFixed(4)})`,
        transformOrigin: 'center center',
      }}>
        <Visual scene={scene} asset={asset} theme={theme} frame={frame} duration={duration} portrait={portrait} beatFrames={beatFrames} aspect={h / w}/>
      </div>
    );
    return <AbsoluteFill style={{background: theme.background, color: theme.foreground, fontFamily: theme.fonts.body, overflow: 'hidden'}}>
      <Texture theme={theme}/>
      <div style={{position: 'absolute', width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', opacity: envelope.opacity}}>
        <CinematicScene
          theme={theme}
          visual={visualNode}
          caption={captionNode}
          eyebrow={scene.eyebrow}
          heading={scene.heading}
          emphasis={scene.emphasis}
          caveat={scene.caveat}
          sources={sources}
          progress={progress}
          width={w}
          height={h}
          entrance={cinemaEntrance.title.t}
          hasMedia={scene.visual.type === 'media' || scene.visual.type === 'aivideo'}
        />
      </div>
      {narrationAudio}
    </AbsoluteFill>;
  }

  // 竖排古文版式：换的是版面语言（文字方向、印章、无页眉），不是配色。
  if (theme.composition.archetype === 'vertical') {
    const verticalEntrance = entranceMap(theme, frame, duration);
    const visualNode = (
      <div style={{position: 'absolute', inset: 0}}>
        <Visual scene={scene} asset={asset} theme={theme} frame={frame} duration={duration} portrait={portrait} beatFrames={beatFrames} aspect={h / w}/>
      </div>
    );
    return <AbsoluteFill style={{background: theme.background, color: theme.foreground, fontFamily: theme.fonts.body, overflow: 'hidden'}}>
      <Texture theme={theme}/>
      <div style={{position: 'absolute', width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', opacity: envelope.opacity}}>
        <VerticalScene
          theme={theme}
          visual={visualNode}
          caption={captionNode}
          eyebrow={scene.eyebrow}
          heading={scene.heading}
          emphasis={scene.emphasis}
          description={scene.description}
          keyPoints={scene.keyPoints}
          caveat={scene.caveat}
          sources={sources}
          index={index}
          total={project.scenes.length}
          progress={progress}
          width={w}
          height={h}
          entrance={verticalEntrance.title.t}
        />
      </div>
      {narrationAudio}
    </AbsoluteFill>;
  }

  // 海报版式：标题即画面，忽略要点列表。
  if (theme.composition.archetype === 'poster') {
    const posterEntrance = entranceMap(theme, frame, duration);
    const visualNode = (
      <div style={{position: 'absolute', inset: 0}}>
        <Visual scene={scene} asset={asset} theme={theme} frame={frame} duration={duration} portrait={portrait} beatFrames={beatFrames} aspect={h / w}/>
      </div>
    );
    return <AbsoluteFill style={{background: theme.background, color: theme.foreground, fontFamily: theme.fonts.body, overflow: 'hidden'}}>
      <Texture theme={theme}/>
      <div style={{position: 'absolute', width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', opacity: envelope.opacity}}>
        <PosterScene
          theme={theme}
          visual={visualNode}
          caption={captionNode}
          eyebrow={scene.eyebrow}
          heading={scene.heading}
          emphasis={scene.emphasis}
          description={scene.description}
          caveat={scene.caveat}
          sources={sources}
          progress={progress}
          width={w}
          height={h}
          entrance={posterEntrance.title.t}
        />
      </div>
      {narrationAudio}
    </AbsoluteFill>;
  }

  // 通用版面：四种构图锚点全部由风格包 token 决定。
  const plan = entrancePlan(theme, duration);
  const ent = entranceMap(theme, frame, duration);
  const textScale = fitScale(theme, scene, portrait, layout.text);
  const pointStyles = scene.keyPoints.map((_, i) => staggerStyle(theme, frame, plan, i));
  // 持续运镜：语义决定方向，风格包 drift 决定幅度；drift 为 0 的风格保持静止。
  const genericMove = cameraKindFor(scene);
  const camera = cameraStyle({
    kind: genericMove,
    intent: genericMove ? undefined : scene.motion,
    progress: frame / Math.max(1, duration - 1),
    amplitude: genericMove ? Math.min(1, theme.motion.drift * 1.8 + 0.25) : theme.motion.drift,
  });
  // 满幅构图的视觉铺满整屏：平移时留最小放大倍率，避免边缘露出底色。
  const fullBleed = theme.composition.anchor === 'overlay' || theme.composition.anchor === 'full';
  const cameraTransform = fullBleed
    ? `translate3d(${camera.translateX.toFixed(2)}px, ${camera.translateY.toFixed(2)}px, 0) scale(${Math.max(1.03, camera.scale).toFixed(4)})`
    : camera.transform;

  return <AbsoluteFill style={{color: theme.foreground, fontFamily: theme.fonts.body, overflow: 'hidden'}}>
    {background}
    <div style={{position: 'absolute', width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', opacity: envelope.opacity}}>
      <div style={{position: 'absolute', left: layout.visual.x, top: layout.visual.y, width: layout.visual.width, height: layout.visual.height, transform: cameraTransform, transformOrigin: 'center center'}}>
        <div style={{width: '100%', height: '100%', ...ent.visual.css}}>
          <VisualFrame theme={theme}>
            <Visual scene={scene} asset={asset} theme={theme} frame={frame} duration={duration} portrait={portrait} beatFrames={beatFrames} aspect={layout.visual.height / layout.visual.width}/>
          </VisualFrame>
        </div>
      </div>
      {/* 满幅图像上的文字需要压暗过渡，否则浅色粒子会穿过字形。只压文字带，不压整幅。 */}
      {fullBleed ? <div style={{position: 'absolute', left: 0, top: 0, width: w, height: h * 0.42, background: `linear-gradient(to bottom, ${alpha(theme.background, 0.9)} 0%, ${alpha(theme.background, 0.62)} 55%, ${alpha(theme.background, 0)} 100%)`, pointerEvents: 'none'}}/> : null}
      <div style={{position: 'absolute', left: layout.text.x, top: layout.text.y, width: layout.text.width, height: layout.text.height, overflow: 'hidden'}}>
        <div style={{transformOrigin: 'top left', transform: `scale(${textScale})`, width: `${100 / textScale}%`}}>
          <div style={ent.eyebrow.css}><Eyebrow theme={theme} text={scene.eyebrow} portrait={portrait}/></div>
          <div style={ent.title.css}><Headline theme={theme} text={scene.heading} emphasis={scene.emphasis} portrait={portrait}/></div>
          <div style={ent.body.css}><Body theme={theme} text={scene.description} portrait={portrait}/></div>
          <KeyPoints theme={theme} points={scene.keyPoints} styles={pointStyles} portrait={portrait}/>
        </div>
      </div>
      <HeaderBar theme={theme} domain={project.domain} mode={project.mode} index={index} total={project.scenes.length} portrait={portrait} width={w} height={h}/>
      {footnoteNode}
      {captionNode}
    </div>
    <ProgressLine theme={theme} progress={progress} portrait={portrait}/>
    {narrationAudio}
  </AbsoluteFill>;
};

export const ScienceVideo: React.FC<VideoProps> = ({project, assets}) => {
  const theme = asTheme(resolveTheme(project.style));
  return <AbsoluteFill>
    {timeline(project).map((scene: Scene & {start: number; durationInFrames: number}, i: number) => <Sequence key={scene.id} from={scene.start} durationInFrames={scene.durationInFrames}><SceneView project={project} scene={scene} asset={assets[scene.id]} index={i} duration={scene.durationInFrames}/></Sequence>)}
    <FxLayer project={project} theme={theme}/>
  </AbsoluteFill>;
};
