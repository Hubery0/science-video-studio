import {z} from 'zod';
import {diagramSchema, validateDiagram} from './diagram.mjs';
import {measurementSchema, validateMeasurement} from './measurement.mjs';
import {styleOverrideSchema, palettes, resolveTheme} from './styles.mjs';
import {MODE_IDS} from './modes.mjs';
import {GRAMMAR_IDS} from './grammar.mjs';
import {illustrationSchema} from './illustration.mjs';
import {allocationSchema} from './allocation.mjs';

export {palettes, resolveTheme};

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const vector = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const localAsset = z.string().min(1).refine(v => !v.includes('..') && !/^(?:[a-z]+:|[\\/])/i.test(v), '素材必须是项目内的相对路径');
export const mixSchema = z.object({
  targetLufs: z.number().min(-30).max(-8).default(-16),
  ceilingDbtp: z.number().min(-6).max(0).default(-1),
  bgm: z.object({
    audio: localAsset,
    levelDb: z.number().min(-40).max(-6).default(-18),
    duckDb: z.number().min(-24).max(0).default(-10),
    rampSeconds: z.number().min(0.02).max(1).default(0.15),
  }).strict().optional(),
}).strict();
const object = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  shape: z.enum(['sphere', 'box', 'cylinder', 'cone', 'torus']),
  surface: z.enum(['standard', 'earth', 'moon']).default('standard'),
  color: hex.default('#b8c8e0'),
  position: vector.default([0, 0, 0]),
  scale: vector.default([1, 1, 1]),
  rotation: vector.default([0, 0, 0]),
  orbit: z.object({radius: z.number().positive(), center: vector.default([0, 0, 0]), phase: z.number().default(0), turns: z.number().min(-10).max(10)}).strict().optional(),
  spin: z.object({axis: z.enum(['x', 'y', 'z']), turns: z.number().min(-10).max(10)}).strict().optional(),
}).strict();

const visual = z.discriminatedUnion('type', [
  diagramSchema,
  measurementSchema,
  z.object({type: z.literal('orbit'), mode: z.enum(['gravity', 'inertia', 'combined']), turns: z.number().min(0.05).max(2).default(0.35)}).strict(),
  z.object({type: z.literal('cannon'), launchRadius: z.number().min(1.05).max(1.35).default(1.16), timeScale: z.number().min(0.2).max(2).default(0.9), comparisonAtSeconds: z.number().nonnegative(), launches: z.array(z.object({atSeconds: z.number().nonnegative(), speedFraction: z.number().positive().max(1.3), label: z.string().min(1).max(14)}).strict()).length(3)}).strict(),
  z.object({type: z.literal('steps'), items: z.array(z.object({label: z.string().min(1).max(22), detail: z.string().max(60)}).strict()).min(1).max(4)}).strict(),
  z.object({type: z.literal('chart'), labels: z.array(z.string().max(16)).min(1).max(6), values: z.array(z.number().finite().nonnegative()).min(1).max(6), unit: z.string().max(12).default('')}).strict(),
  z.object({type: z.literal('media'), asset: localAsset, kind: z.enum(['image', 'video']), fit: z.enum(['contain', 'cover']).default('contain')}).strict(),
  z.object({type: z.literal('aivideo'), asset: localAsset, prompt: z.string().max(600).default(''), fit: z.enum(['contain', 'cover']).default('cover')}).strict(),
  z.object({type: z.literal('kinetic'), lines: z.array(z.string().min(1).max(28)).min(1).max(4)}).strict(),
  illustrationSchema,
  allocationSchema,
  z.object({type: z.literal('blender'), objects: z.array(object).min(1).max(40), camera: z.object({position: vector, target: vector.default([0, 0, 0]), lens: z.number().min(15).max(150).default(45)}).strict(), rings: z.array(z.object({radius: z.number().positive(), color: hex}).strict()).max(10).default([])}).strict(),
]);

export const projectSchema = z.object({
  version: z.literal(1),
  id: z.string().regex(/^[a-z][a-z0-9-]{0,60}$/),
  title: z.string().min(1).max(100),
  domain: z.string().min(1).max(60),
  audience: z.string().min(1).max(100),
  mode: z.enum(MODE_IDS).optional(),
  creative: z.object({
    route: z.enum(['mechanism', 'narrative', 'concept']),
    /** 短名词短语，用于标题/钩子句式替换；不要塞整句。 */
    subject: z.string().trim().min(1).max(20).optional(),
    question: z.string().trim().min(1).max(200),
    thesis: z.string().trim().min(1).max(300),
    visualThread: z.string().trim().min(1).max(200),
    styleRules: z.array(z.string().trim().min(1).max(200)).min(1).max(8),
  }).strict().optional(),
  width: z.number().int().min(320).max(3840).refine(n => n % 2 === 0, '宽度必须为偶数').default(1280),
  height: z.number().int().min(320).max(3840).refine(n => n % 2 === 0, '高度必须为偶数').default(720),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]).default(24),
  timing: z.object({
    bpm: z.number().min(40).max(240).default(120),
    beatsOffset: z.number().min(0).lt(1).default(0),
    beatsPerBar: z.number().int().min(1).max(12).default(4),
  }).strict().optional(),
  targetDurationSeconds: z.number().positive().max(600),
  style: styleOverrideSchema.prefault({}),
  voice: z.object({mode: z.enum(['sapi', 'imported', 'none']), name: z.string().max(120).default('Microsoft Huihui Desktop'), rate: z.number().int().min(-5).max(5).default(0)}).strict(),
  mix: mixSchema.optional(),
  subtitles: z.object({enabled: z.boolean().default(true), fontSize: z.number().min(18).max(52).default(28)}).strict().prefault({}),
  sources: z.array(z.object({id: z.string().min(1), title: z.string().min(1), url: z.string().url(), supports: z.string().min(1)}).strict()).min(1),
  scenes: z.array(z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    durationSeconds: z.number().min(2).max(120),
    eyebrow: z.string().max(40),
    heading: z.string().min(1).max(32),
    emphasis: z.string().max(20).optional(),
    description: z.string().max(100),
    keyPoints: z.array(z.string().max(36)).max(3).default([]),
    caveat: z.string().min(1).max(120),
    sourceIds: z.array(z.string()).min(1),
    motion: z.enum(GRAMMAR_IDS).optional(),
    /** 单镜头构图覆盖；用于"图像优先"的镜头，不必为它单独做一个风格包。 */
    anchor: z.enum(['split', 'stack', 'overlay', 'full']).optional(),
    direction: z.object({
      // 段落角色由叙事模式定义（hook/claim/support/counter…），此处只约束标识符格式，
      // 结构是否合理交给 review 与 mode 的 structure 比对，而不是在 schema 里写死一套。
      role: z.string().regex(/^[a-z][a-z0-9-]{0,23}$/),
      subject: z.string().trim().min(1).max(200),
      action: z.string().trim().min(1).max(300),
      takeaway: z.string().trim().min(1).max(300),
    }).strict().optional(),
    narration: z.array(z.object({
      text: z.string().min(1).max(44),
      audio: localAsset.optional(),
      startSeconds: z.number().nonnegative().optional(),
      endSeconds: z.number().positive().optional(),
      evidence: z.object({
        kind: z.enum(['fact', 'analogy', 'question', 'transition']),
        sourceIds: z.array(z.string().min(1)).default([]),
      }).strict().optional(),
    }).strict()).min(1).max(40),
    narrationTrack: z.object({audio: localAsset, offsetSeconds: z.number().nonnegative().default(0)}).strict().optional(),
    visual,
  }).strict()).min(1).max(60),
}).strict().superRefine((p, ctx) => {
  const add = (path, message) => ctx.addIssue({code: z.ZodIssueCode.custom, path, message});
  if (p.width * 9 !== p.height * 16 && p.width * 16 !== p.height * 9) add(['width', 'height'], '当前布局支持16:9横屏或9:16竖屏');
  if (p.mix && !p.mix.bgm && p.voice.mode === 'none') add(['mix'], '无声且无 BGM 时混音没有输入');
  const frames = p.scenes.reduce((n, s) => n + Math.round(s.durationSeconds * p.fps), 0);
  if (frames !== Math.round(p.targetDurationSeconds * p.fps)) add(['targetDurationSeconds'], '目标时长必须等于各镜头按帧取整后的总时长');
  const sourceIds = new Set(p.sources.map(s => s.id));
  if (sourceIds.size !== p.sources.length) add(['sources'], '资料ID不能重复');
  const ids = new Set();
  p.scenes.forEach((s, i) => {
    if (ids.has(s.id)) add(['scenes', i, 'id'], '镜头ID不能重复');
    ids.add(s.id);
    s.sourceIds.forEach(id => {if (!sourceIds.has(id)) add(['scenes', i, 'sourceIds'], `未知资料ID: ${id}`);});
    s.narration.forEach((cue, j) => {
      if (!cue.evidence) return;
      const ids = cue.evidence.sourceIds;
      if (cue.evidence.kind === 'fact' && ids.length === 0) add(['scenes', i, 'narration', j, 'evidence'], '事实句必须绑定出处');
      if (new Set(ids).size !== ids.length) add(['scenes', i, 'narration', j, 'evidence'], '句级出处不能重复');
      ids.forEach(id => {
        if (!sourceIds.has(id) || !s.sourceIds.includes(id)) add(['scenes', i, 'narration', j, 'evidence'], `句级出处必须属于本镜头资料: ${id}`);
      });
    });
    if (s.narrationTrack) {
      if (p.voice.mode === 'sapi') add(['scenes', i, 'narrationTrack'], '整段音轨要求 imported 或 none 模式');
      let end = 0;
      s.narration.forEach((n, j) => {
        if (n.audio || n.startSeconds === undefined || n.endSeconds === undefined || n.startSeconds < end || n.endSeconds <= n.startSeconds || n.endSeconds + s.narrationTrack.offsetSeconds > s.durationSeconds) add(['scenes', i, 'narration', j], '整段音轨的字幕必须有递增、不重叠且位于镜头内的起止秒数，不能附加分句音频');
        end = n.endSeconds ?? end;
      });
    } else {
      if (p.voice.mode === 'imported' && s.narration.some(n => !n.audio)) add(['scenes', i, 'narration'], '外部配音模式要求每条字幕都有独立音频文件，或提供整段音轨');
      if (s.narration.some(n => n.startSeconds !== undefined || n.endSeconds !== undefined)) add(['scenes', i, 'narration'], '显式字幕时间只用于整段音轨');
      if (p.voice.mode === 'none' && s.narration.length > Math.round(s.durationSeconds * p.fps) - 2 * Math.round(p.fps * 0.25)) add(['scenes', i, 'narration'], '镜头帧数不足以放置所有字幕');
    }
    if (s.visual.type === 'cannon') {
      if (p.height > p.width) add(['scenes', i, 'visual'], '连续大炮实验当前使用16:9横屏');
      if (s.visual.comparisonAtSeconds >= s.durationSeconds) add(['scenes', i, 'visual'], '对照演示必须位于镜头内');
      const shots = s.visual.launches;
      if (shots.length === 3 && (shots[2].speedFraction !== 1 || shots[0].speedFraction >= shots[1].speedFraction || shots[1].speedFraction >= Math.sqrt(2 / (1 + s.visual.launchRadius)))) add(['scenes', i, 'visual', 'launches'], '三档实验需要前两档依次增速并触地，第三档恰为圆轨道速度');
      s.visual.launches.forEach((shot, j) => {
        if (shot.atSeconds >= s.durationSeconds || (j > 0 && shot.atSeconds <= s.visual.launches[j - 1].atSeconds)) add(['scenes', i, 'visual', 'launches', j], '发射时间必须递增且位于镜头内');
      });
    }
    if (s.visual.type === 'diagram') for (const error of validateDiagram(s.visual, s.durationSeconds)) add(['scenes', i, 'visual'], error);
    if (s.visual.type === 'measurement') for (const error of validateMeasurement(s.visual, s.durationSeconds)) add(['scenes', i, 'visual'], error);
    if (s.visual.type === 'chart' && s.visual.labels.length !== s.visual.values.length) add(['scenes', i, 'visual'], '图表标签与数值数量不同');
    if (s.visual.type === 'blender' && new Set(s.visual.objects.map(o => o.id)).size !== s.visual.objects.length) add(['scenes', i, 'visual', 'objects'], '三维对象ID不能重复');
  });
});

export const timeline = project => {
  let start = 0;
  return project.scenes.map(scene => {
    const durationInFrames = Math.round(scene.durationSeconds * project.fps);
    const result = {...scene, start, durationInFrames};
    start += durationInFrames;
    return result;
  });
};

export function alignTrackCues(cues, fps, durationInFrames, audioSeconds, offsetSeconds = 0) {
  const start = Math.round(offsetSeconds * fps);
  const length = Math.ceil(audioSeconds * fps - 1e-9);
  if (start + length > durationInFrames) throw new Error('整段配音超出镜头，不得截断音轨');
  let previousEnd = 0;
  const aligned = cues.map(cue => {
    const from = Math.round(cue.startSeconds * fps);
    const to = Math.round(cue.endSeconds * fps);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < previousEnd || to <= from || cue.endSeconds > audioSeconds + 1 / fps || to > length) throw new Error('字幕时间重叠、过短或超出整段配音');
    previousEnd = to;
    return {text: cue.text, start: start + from, durationInFrames: to - from};
  });
  return {cues: aligned, start, durationInFrames: length};
}

export function alignCues(cues, fps, durationInFrames) {
  const padding = Math.round(fps * 0.25);
  const lengths = cues.map(c => c.durationInFrames ?? Math.ceil(c.durationSeconds * fps));
  const needed = lengths.reduce((a, b) => a + b, 0) + padding * 2;
  if (needed > durationInFrames) throw new Error(`配音超出镜头 ${((needed - durationInFrames) / fps).toFixed(2)} 秒；缩短文案、调整语速或明确修改时长，不得截断配音`);
  const gap = cues.length > 1 ? Math.min(Math.round(fps * 0.35), Math.floor((durationInFrames - needed) / (cues.length - 1))) : 0;
  let start = padding;
  return cues.map((cue, i) => {const result = {...cue, start, durationInFrames: lengths[i]}; start += lengths[i] + gap; return result;});
}
