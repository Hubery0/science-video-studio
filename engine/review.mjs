/** Review a schema-valid declared plan, not its sources, assets or rendered quality. */
import {MODES} from './modes.mjs';
import {STYLE_PACKS} from '../styles/packs.mjs';
import {resolveStyleId} from './styles.mjs';

export function reviewProject(project) {
  const findings = [];

  if (!project.creative) {
    findings.push({
      code: 'MISSING_CREATIVE', severity: 'blocker',
      message: '尚未声明创作路线、核心问题、论点、视觉主线与风格规则。',
    });
  }

  for (const scene of project.scenes) {
    if (!scene.direction) {
      findings.push({
        code: 'MISSING_DIRECTION', severity: 'blocker', sceneId: scene.id,
        message: '尚未声明本场景的叙事角色、主体、动作与观众应获得的结论。',
      });
    }
    scene.narration.forEach((cue, cueIndex) => {
      if (!cue.evidence) {
        findings.push({
          code: 'UNCLASSIFIED_CUE', severity: 'blocker', sceneId: scene.id, cueIndex,
          message: '尚未将此句标注为事实、类比、问题或过渡，并声明相应来源引用。',
        });
      }
    });
    if (project.voice?.mode === 'imported' && !scene.narrationTrack) {
      findings.push({
        code: 'FRAGMENTED_NARRATION', severity: 'warning', sceneId: scene.id,
        message: '本场景使用逐句导入音频，需完整听审衔接与节奏；不能仅凭分段认定卡顿。',
      });
    }
  }

  if (project.scenes.length > 0 && project.scenes.every(scene => ['steps', 'media'].includes(scene.visual.type))) {
    findings.push({
      code: 'SLIDESHOW_REVIEW', severity: 'warning',
      message: '全部场景使用 steps 或 media，需检查图文是否实际演示机制，而非仅复述字幕；这不代表成片必然较差。',
    });
  }
  if (project.voice?.mode === 'sapi') {
    findings.push({
      code: 'SAPI_PREVIEW_VOICE', severity: 'warning',
      message: 'SAPI 配音用于预览，需完整听审发音、语气与节奏后再决定是否用于成片。',
    });
  }

  if (project.mode) {
    const mode = MODES[project.mode];
    const [minCount, maxCount] = mode.pacing.sceneCountRange;
    if (project.scenes.length < minCount || project.scenes.length > maxCount) {
      findings.push({
        code: 'MODE_SCENE_COUNT', severity: 'warning',
        message: `${mode.label}模式建议 ${minCount}–${maxCount} 个镜头，当前 ${project.scenes.length} 个；超出范围通常意味着某段落被过度拆分或压缩。`,
      });
    }
    if (project.targetDurationSeconds < mode.duration.minSeconds || project.targetDurationSeconds > mode.duration.maxSeconds) {
      findings.push({
        code: 'MODE_DURATION', severity: 'warning',
        message: `${mode.label}模式适合 ${mode.duration.minSeconds}–${mode.duration.maxSeconds} 秒，当前 ${project.targetDurationSeconds} 秒。`,
      });
    }
    const allowedRoles = new Set(mode.structure.map(section => section.role));
    for (const scene of project.scenes) {
      const sceneRole = scene.direction?.role;
      if (sceneRole && !allowedRoles.has(sceneRole)) {
        findings.push({
          code: 'MODE_ROLE_MISMATCH', severity: 'warning', sceneId: scene.id,
          message: `${mode.label}模式的段落角色是 ${[...allowedRoles].join('/')}；本镜头声明为 ${sceneRole}，检查是否偏离结构预算。`,
        });
      }
      if (!scene.motion) {
        findings.push({
          code: 'MISSING_MOTION_INTENT', severity: 'warning', sceneId: scene.id,
          message: '未声明镜头动效语义（reveal/compare/explode…）；画面容易退化为无知识任务的装饰动画。',
        });
      }
    }
  }

  const styleId = resolveStyleId(project.style ?? {});
  const pack = STYLE_PACKS[styleId];
  if (project.mode && pack && MODES[project.mode].preferredStyles.length && !MODES[project.mode].preferredStyles.includes(styleId)) {
    findings.push({
      code: 'STYLE_MODE_MISMATCH', severity: 'info',
      message: `${MODES[project.mode].label}模式常用风格为 ${MODES[project.mode].preferredStyles.join('/')}，当前为 ${pack.label}；这不是错误，只需确认是有意混搭。`,
    });
  }


  return {
    readyForProduction: !findings.some(finding => finding.severity === 'blocker'),
    scope: 'declared-plan-only',
    findings,
    humanReview: [
      '逐项核对来源是否支持具体断言，并检查类比边界；本审查不联网核验来源现状或内容。',
      '以正常速度观看完整成片，并遮住字幕检查画面本身的解释力。',
      '完成完整听觉验收，检查发音、衔接、节奏及音量；不能听时，听觉验收仍未完成。',
      '核查素材版权、许可与参考作品的相似性。',
      '结构通过仅表示声明的计划无缺项，不代表成片质量通过，也不能保证传播效果。',
    ],
  };
}
