import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {z} from 'zod';
import {projectSchema, alignCues, alignTrackCues} from './schema.mjs';
import {safeAsset, audioDuration, parseJson} from './io.mjs';
import {reviewProject} from './review.mjs';

const manifestSchema = z.object({
  version: z.literal(1),
  jobs: z.array(z.object({
    spec: z.string().min(1).regex(/\.json$/i).refine(value => !value.includes('..') && !/^(?:[a-z]+:|[\\/])/i.test(value), '批量规格必须是清单目录内的相对JSON路径'),
  }).strict()).min(1).max(100),
}).strict();

export async function loadBatch(manifestPath) {
  const manifest = manifestSchema.parse(parseJson(await readFile(manifestPath, 'utf8')));
  const jobs = [];
  const ids = new Set();
  for (const job of manifest.jobs) {
    const specPath = await safeAsset(path.dirname(manifestPath), job.spec);
    const project = projectSchema.parse(parseJson(await readFile(specPath, 'utf8')));
    if (ids.has(project.id)) throw new Error(`批量项目ID重复: ${project.id}`);
    ids.add(project.id);
    const review = reviewProject(project);
    if (!review.readyForProduction) throw new Error(`${project.id} 未通过分镜结构审查: ${review.findings.filter(f => f.severity === 'blocker').map(f => f.code).join(', ')}`);
    if (project.voice.mode === 'sapi') throw new Error(`${project.id}: 批量制作请先准备整段配音，不在批处理中使用SAPI测试音色`);
    for (const scene of project.scenes) {
      const frames = Math.round(scene.durationSeconds * project.fps);
      if (project.voice.mode === 'imported') {
        if (scene.narrationTrack) {
          const file = await safeAsset(path.dirname(specPath), scene.narrationTrack.audio);
          alignTrackCues(scene.narration, project.fps, frames, await audioDuration(file), scene.narrationTrack.offsetSeconds);
        } else {
          const cues = [];
          for (const cue of scene.narration) cues.push({text: cue.text, durationSeconds: await audioDuration(await safeAsset(path.dirname(specPath), cue.audio))});
          alignCues(cues, project.fps, frames);
        }
      } else if (scene.narrationTrack) {
        const offset = scene.narrationTrack.offsetSeconds;
        const seconds = (frames - Math.round(offset * project.fps)) / project.fps;
        alignTrackCues(scene.narration, project.fps, frames, seconds, offset);
      }
      if (scene.visual.type === 'media' || scene.visual.type === 'aivideo') await safeAsset(path.dirname(specPath), scene.visual.asset);
    }
    jobs.push({project, specPath, review});
  }
  return jobs;
}

export async function executeBatch(jobs, execute) {
  const results = jobs.map(({project}) => ({id: project.id, state: 'not-started'}));
  for (const [index, job] of jobs.entries()) {
    try {
      const result = await execute(job);
      results[index] = {id: job.project.id, state: 'completed', result};
    } catch (error) {
      results[index] = {id: job.project.id, state: 'failed', error: error.message};
      return {ok: false, jobs: results};
    }
  }
  return {ok: true, jobs: results};
}
