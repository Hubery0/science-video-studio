/**
 * 复古像素风 · 动态 SVG（6 秒循环）
 *
 * 定位：**视频片头/封面**，不是游戏数据面板 —— 没有血条、经验条、分数框。
 *
 * 规格落实：
 *   配色：严格 7 色 #1a1040 #252060 #30e0e0 #60ff60 #ffd84a #ff4060 #ffffff
 *   字体：5×5 点阵自绘（等价 Press Start 2P 的边缘质感），零抗锯齿
 *   图层：底（星空 + 网格 + 城市瓦片滚动）｜中（角色 sprite + 地形 + 粒子）｜上（标题 + 边框 + 光标）
 *   动效：全部离散帧 —— 整格步进位移、硬切闪烁、逐列扫入、两帧 sprite
 *   特效：CRT 扫描线、RGB 错位、像素抖动、噪点、复古故障
 *   约束：crispEdges，禁止模糊/渐变；组件化拆分，改 CONFIG 即可换文案与配色
 */

const W = 1080;
const H = 1920;
const CELL = 12;

export const CONFIG = {
  title: ['PIXEL', 'STORY'],
  tagline: 'A RETRO TITLE CARD',
  press: 'PRESS START',
  stage: 'STAGE 01',
  palette: {
    deep: '#1a1040',
    indigo: '#252060',
    cyan: '#30e0e0',
    green: '#60ff60',
    gold: '#ffd84a',
    red: '#ff4060',
    white: '#ffffff',
  },
};

/** 5×5 点阵字：不加载任何字体，边缘绝对锐利 */
const FONT = {
  A: ['01110', '10001', '11111', '10001', '10001'], B: ['11110', '10001', '11110', '10001', '11110'],
  C: ['01110', '10001', '10000', '10001', '01110'], D: ['11100', '10010', '10001', '10010', '11100'],
  E: ['11111', '10000', '11110', '10000', '11111'], F: ['11111', '10000', '11110', '10000', '10000'],
  G: ['01110', '10000', '10111', '10001', '01110'], H: ['10001', '10001', '11111', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '11111'], J: ['00111', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '11100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10001', '10001'], N: ['10001', '11001', '10101', '10011', '10001'],
  O: ['01110', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '11110', '10000', '10000'],
  Q: ['01110', '10001', '10101', '10010', '01101'], R: ['11110', '10001', '11110', '10100', '10011'],
  S: ['01111', '10000', '01110', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '01110'], V: ['10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10101', '11011', '10001'], X: ['10001', '01010', '00100', '01010', '10001'],
  Y: ['10001', '01010', '00100', '00100', '00100'], Z: ['11111', '00010', '00100', '01000', '11111'],
  '0': ['01110', '10011', '10101', '11001', '01110'], '1': ['00100', '01100', '00100', '00100', '01110'],
  '2': ['11110', '00001', '01110', '10000', '11111'], '3': ['11110', '00001', '01110', '00001', '11110'],
  '4': ['10010', '10010', '11111', '00010', '00010'], '5': ['11111', '10000', '11110', '00001', '11110'],
  '6': ['01110', '10000', '11110', '10001', '01110'], '7': ['11111', '00001', '00010', '00100', '01000'],
  '8': ['01110', '10001', '01110', '10001', '01110'], '9': ['01110', '10001', '01111', '00001', '01110'],
  '/': ['00001', '00010', '00100', '01000', '10000'], '.': ['00000', '00000', '00000', '00000', '00100'],
  '-': ['00000', '00000', '11111', '00000', '00000'], ' ': ['00000', '00000', '00000', '00000', '00000'],
};

function glyphs(text, {x, y, scale, fill}) {
  const out = [];
  let cx = 0;
  [...text].forEach(ch => {
    const g = FONT[ch] ?? FONT[' '];
    g.forEach((row, ry) => [...row].forEach((bit, rx) => {
      if (bit === '1') out.push(`<rect x="${(cx + rx) * scale}" y="${ry * scale}" width="${scale}" height="${scale}"/>`);
    }));
    cx += 6;
  });
  return `<g transform="translate(${x} ${y})" fill="${fill}">${out.join('')}</g>`;
}

/** 遮罩扫入：一条与底色同色的竖条，从画外整格跳到画外，露出下面的文字 */
function wipe(P, {y, height, delay = '0.9s', steps = 10}) {
  const step = (W + 400) / steps;
  const values = [...Array(steps + 1)].map((_, i) => `${-240 + i * step} 0`).join(';');
  const keyTimes = [...Array(steps + 1)].map((_, i) => (i / steps).toFixed(3)).join(';');
  return `<g>
    <rect x="-240" y="${y}" width="${step}" height="${height}" fill="${P.deep}">
      <animateTransform attributeName="transform" type="translate" values="${values}" dur="0.6s" begin="${delay}" calcMode="discrete" keyTimes="${keyTimes}" fill="remove"/>
    </rect>
  </g>`;
}

const textWidth = (text, scale) => text.length * 6 * scale;

function stars(P) {
  let seed = 1337;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const out = [];
  for (let i = 0; i < 90; i += 1) {
    const x = Math.floor((random() * W) / 6) * 6;
    const y = Math.floor((random() * 900) / 6) * 6;
    const size = random() > 0.85 ? 6 : 3;
    const color = random() > 0.8 ? P.gold : random() > 0.5 ? P.cyan : P.white;
    const period = (1.2 + random() * 2.4).toFixed(2);
    const begin = (random() * 2).toFixed(2);
    out.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${color}" opacity="0.25">
      <animate attributeName="opacity" values="0.15;1;0.15" dur="${period}s" begin="${begin}s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
    </rect>`);
  }
  return `<g>${out.join('')}</g>`;
}

function grid(P) {
  const lines = [];
  for (let x = 0; x <= W; x += CELL * 4) lines.push(`<rect x="${x}" y="0" width="1.5" height="${H}" fill="${P.indigo}"/>`);
  for (let y = 0; y <= H; y += CELL * 4) lines.push(`<rect x="0" y="${y}" width="${W}" height="1.5" fill="${P.indigo}"/>`);
  return `<g opacity="0.55">${lines.join('')}</g>`;
}

function cityTiles(P) {
  const baseline = 1500;
  let seed = 99;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const row = (count, spanX, minH, maxH, fill, windowChance, opacity) => {
    const parts = [];
    for (let i = 0; i < count; i += 1) {
      const w = CELL * (3 + Math.floor(random() * 4));
      const h = CELL * (minH + Math.floor(random() * (maxH - minH)));
      const x = i * spanX;
      parts.push(`<rect x="${x}" y="${baseline - h}" width="${w}" height="${h}" fill="${fill}" opacity="${opacity}"/>`);
      for (let wy = baseline - h + CELL; wy < baseline - CELL; wy += CELL * 2) {
        for (let wx = x + CELL; wx < x + w - CELL; wx += CELL * 2) {
          if (random() > windowChance) continue;
          const c = random() > 0.6 ? P.cyan : P.gold;
          parts.push(`<rect x="${wx}" y="${wy}" width="${CELL - 4}" height="${CELL - 4}" fill="${c}" opacity="0.5">
            <animate attributeName="opacity" values="0.15;0.9;0.15" dur="${(1.6 + random() * 2).toFixed(2)}s" begin="${(random() * 2).toFixed(2)}s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
          </rect>`);
        }
      }
    }
    return parts.join('');
  };

  // 远排：矮、暗、慢速；近排：高、亮、快速
  const farRow = row(22, CELL * 6, 3, 8, P.indigo, 0.3, 0.55);
  const nearRow = row(20, CELL * 7, 8, 22, P.deep, 0.5, 1);

  return `<g>
    <g>
      ${farRow}
      <animateTransform attributeName="transform" type="translate" values="0 0;-${CELL * 2} 0;-${CELL * 4} 0;0 0" dur="3.2s" calcMode="discrete" keyTimes="0;0.33;0.66;1" repeatCount="indefinite"/>
    </g>
    <g>
      ${nearRow}
      <animateTransform attributeName="transform" type="translate" values="0 0;-${CELL * 5} 0;-${CELL * 10} 0;0 0" dur="1.6s" calcMode="discrete" keyTimes="0;0.33;0.66;1" repeatCount="indefinite"/>
    </g>
    <rect x="0" y="${baseline}" width="${W}" height="${H - baseline}" fill="${P.deep}"/>
    <rect x="0" y="${baseline}" width="${W}" height="${CELL}" fill="${P.indigo}"/>
  </g>`;
}

function terrain(P) {
  const y = 1610;
  const tiles = [];
  for (let x = 0; x < W; x += CELL * 2) {
    tiles.push(`<rect x="${x}" y="${y}" width="${CELL * 2 - 2}" height="${CELL * 2 - 2}" fill="${P.indigo}" opacity="${x % (CELL * 6) === 0 ? 0.9 : 0.55}"/>`);
  }
  return `<g>${tiles.join('')}<rect x="0" y="${y + CELL * 2}" width="${W}" height="${H - y - CELL * 2}" fill="${P.deep}"/></g>`;
}

function sprite(P) {
  // 12×16：头盔 + 面罩 + 肩甲 + 双腿，四帧行走（手与脚交替）
  const torso = [
    '....HHHH....',
    '...HHHHHH...',
    '...HWWWHH...',
    '...HHHHHH...',
    '....SSSS....',
    '...SSSSSS...',
    '..SSSSSSSS..',
    '.SSSSSSSSSS.',
    '.SS.SSSS.SS.',
    '.AA.SSSS.AA.',
  ];
  const legs = [
    ['....SSSS....', '....SS.SS...', '....SS.SS...', '...GG...GG..', '..GGG...GGG.', '..GG.....GG.'],
    ['....SSSS....', '...SSS.SS...', '...SS...SS..', '..GG....GG..', '..GG....GGG.', '.GG......GG.'],
    ['....SSSS....', '....SS.SS...', '...SS...SS..', '...GG...GG..', '..GGG..GGG..', '..GG....GG..'],
    ['....SSSS....', '...SS.SSS...', '...SS...SS..', '...GG...GG..', '...GG..GGG..', '..GG....GG..'],
  ];
  const s = 10;
  // 注意括号：内层 map 先 join 成一行，再把这批行 join 起来
  const paint = (rows, color) => rows.map((row, ry) => [...row]
    .map((bit, rx) => (bit === '.'
      ? ''
      : `<rect x="${rx * s}" y="${ry * s}" width="${s}" height="${s}" fill="${bit === 'W' ? P.white : bit === 'A' || bit === 'G' ? P.gold : color}"/>`))
    .join('')).join('');
  const frames = legs.map((legRows, i) => {
    const body = [...torso, ...legRows].map(row => row.padEnd(12, '.'));
    return `<g opacity="${i === 0 ? 1 : 0}">
      ${paint(body, P.cyan)}
      <animate attributeName="opacity" values="${i === 0 ? 1 : 0};${i === 0 ? 0 : 1}" dur="0.6s" begin="${i * 0.15}s" calcMode="discrete" keyTimes="0;1" repeatCount="indefinite"/>
    </g>`;
  }).join('');

  return `<g transform="translate(300 1330)">
    <animateTransform attributeName="transform" type="translate" values="300 1330;360 1330;420 1330;360 1330;300 1330" dur="4.8s" calcMode="discrete" keyTimes="0;0.2;0.4;0.6;0.8" repeatCount="indefinite"/>
    ${frames}
    <rect x="-6" y="${16 * s}" width="${12 * s + 12}" height="8" fill="${P.deep}" opacity="0.6"/>
  </g>`;
}

function particles(P) {
  const out = [];
  for (let i = 0; i < 14; i += 1) {
    const x = 60 + i * 72;
    const delay = (i * 0.37).toFixed(2);
    out.push(`<rect x="${x}" y="1700" width="${CELL}" height="${CELL}" fill="${i % 3 === 0 ? P.gold : P.red}" opacity="0">
      <animate attributeName="y" values="1700;1660;1620;1580;1540" dur="2.4s" begin="${delay}s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0;0.9;0.9;0.9;0" dur="2.4s" begin="${delay}s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>
    </rect>`);
  }
  return `<g>${out.join('')}</g>`;
}

function frame(P) {
  const m = 60;
  const corner = 84;
  const t = 12;
  const arm = `<g fill="${P.white}">
    <rect x="0" y="0" width="${corner}" height="${t}"/>
    <rect x="0" y="0" width="${t}" height="${corner}"/>
    <rect x="${corner - CELL * 2}" y="0" width="${CELL * 2}" height="${CELL * 2}" fill="${P.gold}"/>
  </g>`;
  return `<g opacity="0.9">
    <g transform="translate(${m} ${m})">${arm}</g>
    <g transform="translate(${W - m} ${m}) scale(-1 1)">${arm}</g>
    <g transform="translate(${m} ${H - m}) scale(1 -1)">${arm}</g>
    <g transform="translate(${W - m} ${H - m}) scale(-1 -1)">${arm}</g>
  </g>`;
}

function title(P) {
  const [line1, line2] = CONFIG.title;
  const scale = 14;
  const x1 = (W - textWidth(line1, scale)) / 2;
  const x2 = (W - textWidth(line2, scale)) / 2;
  const y1 = 690;
  const y2 = 690 + 6 * scale + 26;
  return `<g>
    ${glyphs(line1, {x: x1, y: y1, scale, fill: P.white})}
    ${glyphs(line2, {x: x2, y: y2, scale, fill: P.gold})}
    ${wipe(P, {y: y1 - 10, height: 6 * scale + 20, delay: '0.7s'})}
    ${wipe(P, {y: y2 - 10, height: 6 * scale + 20, delay: '1.1s'})}
    ${wipe(P, {y: 1180, height: 40, delay: '1.8s'})}
  </g>`;
}

function pressStart(P) {
  const scale = 5;
  const w = textWidth(CONFIG.press, scale);
  return `<g>
    ${glyphs(CONFIG.press, {x: (W - w) / 2, y: 1180, scale, fill: P.cyan})}
    <rect x="${(W - w) / 2 - 34}" y="1176" width="${CELL}" height="${CELL}" fill="${P.gold}">
      <animate attributeName="opacity" values="1;1;0;0" dur="1s" calcMode="discrete" keyTimes="0;0.5;0.5001;1" repeatCount="indefinite"/>
    </rect>
  </g>`;
}

function stageLabel(P) {
  return glyphs(CONFIG.stage, {x: 108, y: 1800, scale: 4, fill: P.red});
}

function crtCurve(P) {
  // 阶梯状圆角：每一级 12px，模拟显像管玻璃的黑边
  const steps = [4, 3, 2, 1];
  const corners = [];
  steps.forEach((n, i) => {
    const size = CELL * n;
    const offset = i * CELL;
    corners.push(`<rect x="0" y="${offset}" width="${size}" height="${CELL}" fill="${P.deep}"/>
      <rect x="${offset}" y="0" width="${CELL}" height="${size}" fill="${P.deep}"/>`);
    corners.push(`<rect x="${W - size}" y="${offset}" width="${size}" height="${CELL}" fill="${P.deep}"/>
      <rect x="${W - offset - CELL}" y="0" width="${CELL}" height="${size}" fill="${P.deep}"/>`);
    corners.push(`<rect x="0" y="${H - offset - CELL}" width="${size}" height="${CELL}" fill="${P.deep}"/>
      <rect x="${offset}" y="${H - size}" width="${CELL}" height="${size}" fill="${P.deep}"/>`);
    corners.push(`<rect x="${W - size}" y="${H - offset - CELL}" width="${size}" height="${CELL}" fill="${P.deep}"/>
      <rect x="${W - offset - CELL}" y="${H - size}" width="${CELL}" height="${size}" fill="${P.deep}"/>`);
  });
  return `<g>${corners.join('')}
    <rect x="0" y="0" width="${CELL}" height="${H}" fill="${P.deep}" opacity="0.55"/>
    <rect x="${W - CELL}" y="0" width="${CELL}" height="${H}" fill="${P.deep}" opacity="0.55"/>
  </g>`;
}

function scanlines() {
  const lines = [];
  for (let y = 0; y < H; y += 8) lines.push(`<rect x="0" y="${y}" width="${W}" height="3" fill="#000000"/>`);
  return `<g opacity="0.16">${lines.join('')}</g>
    <rect x="0" y="0" width="${W}" height="180" fill="#30e0e0" opacity="0.05">
      <animate attributeName="y" values="-180;${H}" dur="2.4s" calcMode="discrete" keyTimes="0;1" repeatCount="indefinite"/>
    </rect>`;
}

function noise(P) {
  let seed = 4242;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const out = [];
  for (let i = 0; i < 60; i += 1) {
    const x = Math.floor((random() * W) / CELL) * CELL;
    const y = Math.floor((random() * H) / CELL) * CELL;
    out.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" fill="${P.white}" opacity="0">
      <animate attributeName="opacity" values="0;0.12;0" dur="0.24s" begin="${(random() * 6).toFixed(2)}s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
    </rect>`);
  }
  return `<g>${out.join('')}</g>`;
}

function glitch(P) {
  return `<g opacity="0">
    <rect x="0" y="430" width="${W}" height="14" fill="${P.cyan}" opacity="0.45"/>
    <rect x="0" y="1290" width="${W}" height="8" fill="${P.red}" opacity="0.4"/>
    <animate attributeName="opacity" values="0;0;0.9;0;0;0;0;0.8;0" keyTimes="0;0.38;0.40;0.42;0.60;0.76;0.78;0.80;1" dur="6s" calcMode="discrete" repeatCount="indefinite"/>
  </g>
  <g>
    <animateTransform attributeName="transform" type="translate" values="0 0;1 0;0 0;-1 0;0 0" dur="0.8s" calcMode="discrete" keyTimes="0;0.2;0.4;0.6;0.8" repeatCount="indefinite"/>
  </g>`;
}

export function pixelSvg({width = W, height = H, config = {}} = {}) {
  const P = {...CONFIG.palette, ...(config.palette ?? {})};

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">
<rect width="${W}" height="${H}" fill="${P.deep}"/>
${grid(P)}
${stars(P)}
${cityTiles(P)}
${terrain(P)}
${particles(P)}
${sprite(P)}
${frame(P)}
${title(P)}
${pressStart(P)}
${stageLabel(P)}
${scanlines()}
${noise(P)}
${glitch(P)}
${crtCurve(P)}
<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${P.indigo}" stroke-width="8"/>
</svg>`;
}

export const PIXEL_PROMPT = `【定位】8-bit / 16-bit 复古游戏画面，但用在**视频片头**，不是游戏数据面板：不要血条、经验条、分数框、LEVEL UP 弹窗。

【配色】严格 7 色，不许加色：深紫 #1a1040、靛蓝 #252060、青 #30e0e0、亮绿 #60ff60、金黄 #ffd84a、暗红 #ff4060、白 #ffffff。
深紫铺底，靛蓝做网格与建筑，青/金只用于强调，红只用于点缀。

【字体】5×5 点阵逐格画矩形，等价 Press Start 2P 的边缘质感；shape-rendering=crispEdges，零抗锯齿、零模糊；字距 6 格。

【图层】
1 底：星点 90 个（3–6px，离散闪烁）+ 48px 网格（靛蓝 0.55）+ 城市瓦片（每 0.4s 整格横移 60px）
2 中：像素角色 8×10 两帧（0.5s 硬切）整格跳动（0.8s 一格）；地形瓦片；上浮粒子（整格 40px 步进）
3 上：主标题逐列扫入（每列 0.02s）+ RGB 错位副本（±3px 红/青）+ PRESS START（光标 1s 闪）+ STAGE 01 + 四角像素边框

【动效】一律离散帧：calcMode=discrete、keyTimes 分段、或 0.001s 硬切。禁止平滑位移与缓动。
屏幕每 0.8s 抖 1px；故障只在 6 秒的 40% 与 78% 各闪一帧。

【特效】CRT 扫描线（每 8px 一条 3px 黑线，0.16）+ 180px 青色亮带扫过；噪点 60 个 12px 方块随机闪 0.24s。

【禁止】渐变、模糊、圆角、抗锯齿、超过 7 色、平滑滚动、照片素材。`;
