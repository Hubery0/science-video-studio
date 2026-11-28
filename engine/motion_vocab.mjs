/**
 * 运镜词库（机器可读版）+ 风格缓动映射。
 *
 * 同一个"推近"，在水墨里该用 8 秒的极缓，在赛博里该用 1.5 秒带过冲——
 * 这份表就是"题材 → 缓动/幅度/禁用项"的映射，供 CLI 与页面共用。
 */

export const MOVES = [
  {id: 'push-in', zh: '推近', en: 'Push In', cat: '运镜',
    desc: '镜头向主体靠近，视线收拢', when: '情绪升温、要人注意细节、结尾强调',
    param: '每 2 秒推进 10–20%；超过 30% 会变成冲',
    prompt: '固定机位缓慢推近，画面由全景收至近景，主体始终位于中心偏左三分线',
    kind: 'scale', from: 1, to: 1.16},
  {id: 'pull-back', zh: '拉远', en: 'Pull Back', cat: '运镜',
    desc: '镜头远离主体，露出环境', when: '揭示环境、结尾留白、从细节抽离',
    param: '起幅靠近、落幅留白 40% 以上才有松感',
    prompt: '缓慢拉远，从特写退到全景，主体渐小并落到画面下三分之一，四周露出环境',
    kind: 'scale', from: 1.16, to: 1},
  {id: 'pan-lr', zh: '横摇', en: 'Pan', cat: '运镜',
    desc: '机位不动，镜头左右转', when: '展示横向空间、跟人物走动',
    param: '摇速 15–30°/秒；超过 60°/秒要接甩镜',
    prompt: '机位固定，镜头从左向右匀速横摇，扫过整片空间，摇到右端时停在主体上',
    kind: 'translateX', from: 0, to: -60},
  {id: 'tilt', zh: '纵摇', en: 'Tilt', cat: '运镜',
    desc: '镜头上下转，向上显高、向下显小', when: '表现高度、从脚摇到头、揭示上方',
    param: '幅度 20–45°',
    prompt: '机位固定，镜头由下向上匀速纵摇，从细节摇到主体面部，结束时停住',
    kind: 'translateY', from: 40, to: -30},
  {id: 'truck', zh: '横移', en: 'Truck', cat: '运镜',
    desc: '机位整体横移，前后景产生视差', when: '跟拍行走、空间纵深展示',
    param: '前景速度约为背景 2 倍',
    prompt: '机位与主体同速横向移动，前景快速掠过、背景缓慢后移，主体保持画面同一位置',
    kind: 'translateX', from: 30, to: -30},
  {id: 'crane', zh: '升降', en: 'Crane', cat: '运镜',
    desc: '机位整体上下移动', when: '场次开头建立空间、结尾拉升收束',
    param: '上升 1–2 米配 20° 下俯最稳',
    prompt: '机位由低处缓慢升起，视角从平视转为轻微俯视，主体占比逐渐变小',
    kind: 'translateY', from: 60, to: -40},
  {id: 'orbit', zh: '环绕', en: 'Orbit', cat: '运镜',
    desc: '围绕主体转，背景流动', when: '高光时刻、展示立体主体',
    param: '环绕 45–90° 足够；超过 180° 会晕',
    prompt: '机位以主体为圆心缓慢环绕约 45 度，背景持续横向流动，主体保持居中',
    kind: 'translateX', from: -50, to: 50},
  {id: 'handheld', zh: '手持', en: 'Handheld', cat: '运镜',
    desc: '轻微晃动，制造纪录感', when: '现场感、紧张、跟拍',
    param: '位移 1–2px、频率 4–8Hz',
    prompt: '手持跟拍，画面有 1–2 像素的轻微抖动，随人物走动上下起伏',
    kind: 'jitter', from: 1.5, to: 1.5},
  {id: 'dutch', zh: '荷兰角', en: 'Dutch', cat: '角度',
    desc: '画面倾斜，制造失衡', when: '心理失衡、危险将至',
    param: '倾斜 5–15°；超过 20° 变喜剧',
    prompt: '画面整体倾斜约 10 度，地平线不再水平，人物保持竖直感',
    kind: 'rotate', from: -6, to: 6},
  {id: 'rack', zh: '变焦对焦', en: 'Rack Focus', cat: '运镜',
    desc: '焦点从一处移到另一处', when: '两个主体之间的注意力转移',
    param: '转移 0.4–0.8 秒',
    prompt: '机位不动，焦点由前景缓缓移到背景主体，前景虚化、背景逐渐清晰',
    kind: 'blur', from: 0, to: 4},
  {id: 'whip', zh: '甩镜', en: 'Whip Pan', cat: '运镜',
    desc: '极快横摇，画面糊成一片', when: '快速切换场景、制造冲击',
    param: '0.15–0.3 秒完成',
    prompt: '极速横摇，画面在 0.2 秒内被拖成横向模糊，落幅直接切到下一个场景',
    kind: 'translateX', from: 0, to: -140},
  {id: 'zoom', zh: '变焦', en: 'Zoom', cat: '运镜',
    desc: '焦距变化，透视不变', when: '强调、复古感',
    param: '推与拉要成对使用',
    prompt: '机位不动，焦距由广角推到长焦，透视关系不变，只有主体变大',
    kind: 'scale', from: 1, to: 1.28},
  {id: 'dolly-zoom', zh: '希区柯克变焦', en: 'Dolly Zoom', cat: '运镜',
    desc: '机位前进同时缩小焦距', when: '世界观崩塌、眩晕',
    param: '位移与焦距反向等量',
    prompt: '机位前推的同时反向变焦，主体大小不变，背景透视被急剧拉伸',
    kind: 'scale', from: 1, to: 1.22},
  {id: 'cut', zh: '硬切', en: 'Cut', cat: '转场', desc: '直接切换', when: '同场景推进、节奏加快',
    param: '切口落在动作中段', prompt: '镜头直接切换，不加任何过渡', kind: 'none', from: 0, to: 0},
  {id: 'dissolve', zh: '溶解', en: 'Dissolve', cat: '转场', desc: '两个画面交叠', when: '时间流逝、情绪衔接',
    param: '0.5–1.5 秒', prompt: '前后两个镜头叠化 0.8 秒，前一个渐隐的同时后一个渐现', kind: 'crossfade', from: 0, to: 1},
  {id: 'wipe', zh: '划像', en: 'Wipe', cat: '转场', desc: '一个画面推开另一个', when: '对比、章节切换',
    param: '方向与画面运动一致', prompt: '新画面从左侧边缘推入，把旧画面推到画面外，接缝保持锐利', kind: 'clip', from: 0, to: 1},
  {id: 'crash', zh: '冲击入画', en: 'Crash In', cat: '节奏', desc: '画面由极小猛放大', when: '开场第一击、转折',
    param: '0.2–0.35 秒', prompt: '画面由极小瞬间放大到满幅，0.25 秒完成，伴随一次硬切音效', kind: 'scale', from: 2.4, to: 1},
  {id: 'freeze', zh: '定格', en: 'Freeze', cat: '节奏', desc: '运动突然停住', when: '强调瞬间、结束',
    param: '定格 0.8–1.5 秒', prompt: '运动到高潮时突然定格，画面静止 1 秒，仅字幕继续出现', kind: 'hold', from: 0, to: 0},
];

/**
 * 风格 → 缓动参数。
 *   tempo      ：整体节奏倍率（越大越慢），用于把 4 秒换算成该风格的实际时长
 *   easing     ：Remotion Easing 表达式
 *   amplitude  ：位移/缩放幅度倍率
 *   step       ：>0 表示用阶梯（定格/像素/版画），值为每段帧数
 *   forbid     ：该风格不应出现的运镜
 */
export const STYLE_EASING = {
  'ink-wash': {label: '水墨留白', tempo: 1.8, easing: 'Easing.bezier(0.22, 1, 0.36, 1)', amplitude: 0.7, step: 0,
    forbid: ['whip', 'crash'], note: '宁可慢到几乎不动，也不要用弹跳；幅度控制在 10% 以内'},
  'dusk-teal': {label: '电影青橙', tempo: 1.4, easing: 'Easing.bezier(0.33, 0, 0.67, 1)', amplitude: 0.85, step: 0,
    forbid: ['crash'], note: '推近配体积光；避免快速横摇，会破坏镜头稳定感'},
  cyberpunk: {label: '赛博朋克', tempo: 0.7, easing: 'Easing.out(Easing.back(1.4))', amplitude: 1.3, step: 0,
    forbid: [], note: '允许过冲与甩镜；幅度大但落点要准，别飘'},
  'anime-cel': {label: '动漫赛璐璐', tempo: 0.75, easing: 'Easing.out(Easing.back(2))', amplitude: 1.5, step: 0,
    forbid: [], note: '用爆发式入场；速度线要与运动同向'},
  pixel: {label: '像素游戏', tempo: 0.6, easing: 'Easing.step0', amplitude: 1, step: 6,
    forbid: ['orbit', 'dolly-zoom'], note: '一律阶梯位移，不许平滑；落点必须对齐 12px 栅格'},
  clay: {label: '黏土定格', tempo: 1.2, easing: 'Easing.step0', amplitude: 0.9, step: 8,
    forbid: ['whip'], note: '逐格抖动，幅度小；不要出现连续匀速运动'},
  risograph: {label: '丝网印刷', tempo: 1, easing: 'Easing.step0', amplitude: 1, step: 4,
    forbid: ['orbit'], note: '套印错位可以代替运动；位移用 4 帧一档'},
  woodcut: {label: '木刻版画', tempo: 1.3, easing: 'Easing.step0', amplitude: 0.9, step: 6,
    forbid: ['whip', 'dolly-zoom'], note: '刻出来的是静帧，运动要少；靠刻线变化代替位移'},
  atelier: {label: 'Claude 暖白', tempo: 2.2, easing: 'Easing.bezier(0.16, 1, 0.3, 1)', amplitude: 0.4, step: 0,
    forbid: ['whip', 'orbit', 'dutch', 'crash', 'dolly-zoom'], note: '几乎不动；只做透明度与极慢的轻微推近'},
  default: {label: '通用', tempo: 1, easing: 'Easing.inOut(Easing.ease)', amplitude: 1, step: 0, forbid: [], note: ''},
};

/** 词库里的运镜 id → 渲染器 CAMERA 表里的镜头种类。加新运镜必须在这里登记，否则测试会失败。 */
export const MOVE_TO_CAMERA = Object.freeze({
  'push-in': 'push-in',
  'pull-back': 'push-out',
  'pan-lr': 'pan-right',
  tilt: 'tilt-down',
  truck: 'pan-left',
  crane: 'crane-up',
  orbit: 'orbit',
  handheld: 'pulse',
  dutch: 'none',
  rack: 'push-in',
  whip: 'pan-right',
  zoom: 'push-in',
  'dolly-zoom': 'push-in',
  crash: 'crash-in',
  cut: 'none',
  dissolve: 'none',
  wipe: 'none',
  freeze: 'none',
});

export const STYLE_IDS = Object.keys(STYLE_EASING).filter(id => id !== 'default');

const SPEED = {缓慢: 0.65, 匀速: 1, 快速: 1.6};

export function styleEasing(styleId) {
  return STYLE_EASING[styleId] ?? STYLE_EASING.default;
}

export function findMove(id) {
  return MOVES.find(m => m.id === id) ?? MOVES[0];
}

/** 由景别/运镜/速度/时长/转场/风格，拼出一句专业描述 + 机器参数 */
export function composeShot({size = '全景', moveId = 'push-in', speed = '匀速', seconds = 4, transitionId = 'cut', style = 'default'} = {}) {
  const move = findMove(moveId);
  const trans = findMove(transitionId);
  const conf = styleEasing(style);
  const blocked = conf.forbid.includes(moveId);

  const effectiveSeconds = Number(seconds) * conf.tempo;
  const frames = Math.round(effectiveSeconds * 30);
  const amplitude = (Math.abs(move.to - move.from) * conf.amplitude * (SPEED[speed] ?? 1));
  const eased = move.from + Math.sign(move.to - move.from || 1) * (blocked ? amplitude * 0.4 : amplitude);

  const prompt = [
    `【${size}】${speed}${move.zh}，时长 ${effectiveSeconds.toFixed(1)} 秒，${move.prompt}。`,
    `【结尾】动作落定后停顿 0.4 秒，再${trans.zh === '硬切' ? '直接硬切' : `接 ${trans.zh}`}到下一镜。`,
    `【约束】主体不离开安全区（上 13% / 下 22%），字幕在下方 26% 内，运动全片保持同一方向感。`,
  ].join('\n');

  return {
    size, move: move.id, moveZh: move.zh, moveEn: move.en,
    speed, transition: trans.id, transitionZh: trans.zh,
    style,
    styleLabel: conf.label,
    seconds: Number(effectiveSeconds.toFixed(2)),
    frames,
    kind: move.kind,
    from: Number(move.from.toFixed(3)),
    to: Number((blocked ? eased * 0.4 + move.from * 0.6 : eased).toFixed(3)),
    easing: conf.easing,
    step: conf.step,
    forbidden: blocked,
    note: blocked ? `该风格不建议用「${move.zh}」，已自动把幅度压到 40%` : conf.note,
    prompt,
  };
}

/** 生成可直接粘进 Remotion 的片段 */
export function remotionSnippet(shot) {
  const {kind, frames, from, to, easing, step} = shot;
  const lines = [
    `// ${shot.moveZh} · ${shot.styleLabel} · ${shot.frames} 帧（${shot.seconds}s @30fps）`,
    `const p = interpolate(frame, [0, ${frames}], [0, 1], {extrapolateRight: 'clamp'});`,
    step > 0
      ? `const eased = Math.floor(p * ${Math.max(2, Math.round(frames / step))}) / ${Math.max(2, Math.round(frames / step))}; // ${step} 帧一档`
      : `const eased = interpolate(p, [0, 1], [0, 1], {easing: ${easing}});`,
  ];
  if (kind === 'scale') {
    lines.push(`const scale = ${from} + ${Number((to - from).toFixed(3))} * eased;`);
    lines.push(`// 用法：<AbsoluteFill style={{transform: \`scale(\${scale})\`}}>`);
  } else if (kind === 'translateX' || kind === 'translateY') {
    const axis = kind === 'translateX' ? 'X' : 'Y';
    lines.push(`const shift${axis} = ${from} + ${Number((to - from).toFixed(3))} * eased;`);
    lines.push(`// 用法：<AbsoluteFill style={{transform: \`translate${axis}(${from}px, \${shift${axis}}px)\`}}>`);
  } else if (kind === 'rotate') {
    lines.push(`const deg = ${from} + ${Number((to - from).toFixed(3))} * eased;`);
    lines.push('// 用法：<AbsoluteFill style={{transform: `rotate(${deg}deg)`}}>');
  } else if (kind === 'blur') {
    lines.push(`const blur = ${from} + ${Number((to - from).toFixed(3))} * eased;`);
    lines.push('// 用法：<AbsoluteFill style={{filter: `blur(${blur}px)`}}>');
  } else if (kind === 'jitter') {
    lines.push('const jitter = Math.sin(frame * 1.7) * 1.5;');
    lines.push('// 用法：<AbsoluteFill style={{transform: `translate(${jitter}px, ${jitter * 0.6}px)`}}>');
  } else if (kind === 'crossfade') {
    lines.push('const opacity = eased;');
    lines.push('// 用法：<Sequence from={0}><NextShot style={{opacity}}/></Sequence>');
  } else if (kind === 'clip') {
    lines.push('const pct = eased * 100;');
    lines.push('// 用法：<AbsoluteFill style={{clipPath: `inset(0 ${100 - pct}% 0 0)`}}>');
  } else if (kind === 'hold') {
    lines.push('// 定格：把上一帧的画面冻住 1 秒，只让字幕继续');
  } else {
    lines.push('// 无相机运动：这一镜靠内容变化，别加运镜');
  }
  return lines.join('\n');
}
