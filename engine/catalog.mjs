/**
 * 能力目录：一句话的"项目索引"，供 AI 检索而不是靠人记命令。
 *
 *   node engine/cli.mjs catalog                  # 全部
 *   node engine/cli.mjs catalog --filter 赛博     # 按关键词过滤
 *
 * 输出刻意做成扁平、可搜索的结构：AI 拿到这份 JSON 就能决定
 * 用哪个风格、哪种运镜、哪段素材，而不是先猜再试。
 */
import {existsSync} from 'node:fs';
import {readdir} from 'node:fs/promises';
import path from 'node:path';
import {STYLE_PACKS} from '../styles/packs.mjs';
import {MOVES, STYLE_EASING} from './motion_vocab.mjs';
import {SFX_PRESETS} from './sfx.mjs';

/** 素材中文名：让中文检索也能命中 */
const PLATE_LABELS = {
  'orbit-rings': {label: '轨道环', hint: '金属环绕行，科技/开场'},
  'dust-field': {label: '尘埃场', hint: '发光微粒漂浮，氛围/过渡'},
  'wire-tunnel': {label: '线框隧道', hint: '线框纵深收缩，赛博/冲击'},
};

const CATEGORY_HINTS = {
  editorial: '杂志分栏：标题左上、要点列表、信息密度中等',
  vertical: '竖排古文：文字右起竖排、无页眉、印章落款',
  poster: '海报压字：巨字居中压在满幅画面上',
  cinematic: '电影字幕：满幅世界、文字只在下三分之一',
};

async function listPlates(root) {
  const dir = path.join(root, 'motion3d', 'plates');
  if (!existsSync(dir)) return [];
  const files = await readdir(dir);
  return files
    .filter(name => name.endsWith('.mp4'))
    .map(name => {
      const id = name.replace(/\.mp4$/, '');
      const meta = PLATE_LABELS[id] ?? {label: id, hint: ''};
      return {
        id,
        label: meta.label,
        hint: meta.hint,
        file: `motion3d/plates/${name}`,
        usage: 'visual.type = "media" + archetype: cinematic',
      };
    });
}

async function listExamples(root) {
  const dir = path.join(root, 'examples');
  if (!existsSync(dir)) return [];
  const files = (await readdir(dir)).filter(name => name.endsWith('.json') && !name.includes('production'));
  return files.map(name => ({file: `examples/${name}`, purpose: name.replace(/\.json$/, '')}));
}

export async function buildCatalog({root}) {
  const styles = Object.values(STYLE_PACKS).map(pack => ({
    id: pack.id,
    label: pack.label,
    tags: pack.tags,
    archetype: pack.composition.archetype,
    layoutHint: CATEGORY_HINTS[pack.composition.archetype] ?? '',
    description: pack.description,
    useWhen: pack.useWhen,
    colors: pack.palette ? [pack.palette.background, pack.palette.foreground, pack.palette.accent] : [],
  }));

  const moves = MOVES.map(move => ({
    id: move.id,
    zh: move.zh,
    en: move.en,
    category: move.cat,
    when: move.when,
    param: move.param,
    say: move.prompt,
  }));

  const easing = Object.entries(STYLE_EASING)
    .filter(([id]) => id !== 'default')
    .map(([id, conf]) => ({style: id, label: conf.label, tempo: conf.tempo, easing: conf.easing, amplitude: conf.amplitude, step: conf.step, forbid: conf.forbid}));

  const plates = await listPlates(root);
  const examples = await listExamples(root);

  const commands = [
    {cmd: 'setup', use: '体检环境，--install 自动装 Blender'},
    {cmd: 'styles', use: '列出 48 个风格包'},
    {cmd: 'gallery', use: '重新生成风格卡（增量合并）'},
    {cmd: 'motion', use: '查运镜参数：--move push-in --style cyberpunk'},
    {cmd: 'make', use: '一句话生成项目骨架（结构真实、文案占位）'},
    {cmd: 'validate / audit', use: '校验项目 JSON、检查来源与结构'},
    {cmd: 'render', use: '出片：--stills-only 先看构图，--quality final 出成片'},
    {cmd: 'sfx', use: '生成转场音效（已自动接入混音）'},
    {cmd: 'produce', use: '生成旁白与最终规格'},
  ];

  return {
    version: 1,
    styles,
    moves,
    easing,
    plates,
    examples,
    sfx: Object.entries(SFX_PRESETS).map(([id, preset]) => ({id, ...preset})),
    commands,
    hints: {
      检索方式: '先按关键词过滤 styles.tags / styles.description，再看 archetype 决定版式',
      素材: 'plates 是 Blender 产出的循环背景板，配 cinematic 版式可直接叠字',
      运镜: 'moves[].say 可以直接粘进项目 JSON 的 direction.action',
      问什么: ['题材与结论', '时长与受众', '风格偏好（给 2–3 个候选）', '是否有现成素材'],
    },
  };
}

/** 关键词过滤：在 JSON 里做一次朴素的全字段匹配 */
export function filterCatalog(catalog, keyword) {
  const needle = String(keyword).toLowerCase();
  const hit = value => JSON.stringify(value).toLowerCase().includes(needle);
  return {
    ...catalog,
    styles: catalog.styles.filter(hit),
    moves: catalog.moves.filter(hit),
    plates: catalog.plates.filter(hit),
    examples: catalog.examples.filter(hit),
    sfx: catalog.sfx.filter(hit),
  };
}
