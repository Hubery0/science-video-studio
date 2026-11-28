import {createHash} from 'node:crypto';
import {z} from 'zod';
import {getSpeechModel} from './speech_models.mjs';

export const SPEAKERS = Object.freeze([
  Object.freeze({id: 'melo-zh', modelId: 'melo', sid: 0, label: 'Melo 中文原音色'}),
  ...Array.from({length: 100}, (_, i) => Object.freeze({id: `kokoro-zh-${String(i + 3).padStart(3, '0')}`, modelId: 'kokoro', sid: i + 3, label: `Kokoro 中文声线 ${i + 3}`})),
]);
export const speakerSchema = z.enum(SPEAKERS.map(s => s.id));
export const PRESETS = Object.freeze({
  neutral: Object.freeze({label: '原始节奏', speed: 1, offsetSeconds: 0.2, tailSeconds: 0.6}),
  science: Object.freeze({label: '科普标准节奏', speed: 1, offsetSeconds: 0.2, tailSeconds: 0.6}),
  documentary: Object.freeze({label: '纪录慢讲节奏', speed: 0.92, offsetSeconds: 0.3, tailSeconds: 0.85}),
  conversational: Object.freeze({label: '轻松快讲节奏', speed: 1.08, offsetSeconds: 0.15, tailSeconds: 0.45}),
});
export const narrationProfileSchema = z.object({
  preset: z.enum(Object.keys(PRESETS)).optional(),
  speaker: speakerSchema.optional(),
}).strict();

export function resolveSpeaker(id = 'melo-zh') {
  const speaker = SPEAKERS.find(s => s.id === id);
  if (!speaker) throw new Error(`未知本地音色: ${id}；请运行 voices 查看可用标识`);
  return speaker;
}

export function resolveNarration(recipe, scene) {
  const profile = recipe.narrationProfile || {};
  const preset = profile.preset || 'neutral';
  const defaults = PRESETS[preset];
  const speaker = resolveSpeaker(scene.speaker ?? profile.speaker).id;
  return {preset, speaker, speed: scene.speed ?? defaults.speed, offsetSeconds: scene.offsetSeconds ?? defaults.offsetSeconds, tailSeconds: scene.tailSeconds ?? defaults.tailSeconds};
}

export function speechIdentity(input) {
  const speaker = resolveSpeaker(input.speaker);
  const model = getSpeechModel(speaker.modelId);
  const assets = [...model.weights, ...model.assets].map(({name, size, sha256, oid}) => ({name, size, sha256, oid}));
  return {
    engine: 'sherpa-onnx-node@2.0.2',
    speaker: speaker.id,
    sid: speaker.sid,
    model: model.directory,
    modelId: model.id,
    modelRevision: model.revision,
    modelSha256: model.weights.find(w => w.name === 'model.onnx').sha256,
    manifestSha256: createHash('sha256').update(JSON.stringify(assets)).digest('hex'),
    timingContract: 'two-clauses-per-callback-v1',
  };
}
