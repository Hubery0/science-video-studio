/**
 * 印刷系两张卡：木刻版画 / 丝网印刷
 *
 * 共同经验（来自前几张）：
 *   - 文字默认可见，不做 opacity 入场（SMIL begin 在无头渲染里会丢字）
 *   - 动画只用 repeatCount="indefinite"
 *   - 质感靠"工艺"而不是滤镜：刻线、网点、套印错位
 */

const W = 1080;
const H = 1920;

/* ───────────────────────── 木刻版画 ───────────────────────── */

const WOOD = {
  paper: '#EFE6D2',
  ink: '#17130F',
  mid: '#3A3128',
  red: '#B3341F',
  pale: '#D8CCB4',
};

function woodRidge(seed, baseY, amp, step) {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pts = [];
  for (let x = -60; x <= W + 60; x += step) pts.push([x, baseY - random() * amp]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(0)},${y.toFixed(0)}`).join(' ');
  return `${d} L${W + 60},${H + 40} L-60,${H + 40} Z`;
}

/** 刻线：平行短斜线，成组逐步"刻"出来 */
function hatch(seed, {x0, y0, x1, y1, angle = 62, gap = 9, length = 26, groups = 14, color = WOOD.ink}) {
  const lines = [];
  const dx = Math.cos((angle * Math.PI) / 180) * length;
  const dy = Math.sin((angle * Math.PI) / 180) * length;
  let seedN = seed;
  const random = () => {
    seedN = (seedN * 16807) % 2147483647;
    return seedN / 2147483647;
  };
  const total = groups * 6;
  for (let i = 0; i < total; i += 1) {
    const t = i / total;
    const x = x0 + (x1 - x0) * t + (random() - 0.5) * 30;
    const y = y0 + (y1 - y0) * t + (random() - 0.5) * 18;
    const group = Math.floor(i / 6);
    lines.push(`<path d="M${x.toFixed(0)},${y.toFixed(0)} l${dx.toFixed(0)},${dy.toFixed(0)}" stroke="${color}" stroke-width="${(1.2 + random() * 1.6).toFixed(1)}" opacity="0">
      <animate attributeName="opacity" values="0;0.85;0.85;0" dur="6s" begin="${(group * 0.16).toFixed(2)}s" calcMode="discrete" keyTimes="0;0.08;0.7;1" repeatCount="indefinite"/>
    </path>`);
  }
  return lines.join('');
}

export function woodcutSvg({width = W, height = H} = {}) {
  const far = woodRidge(3319, 1020, 120, 120);
  const mid = woodRidge(7717, 1160, 150, 96);
  const near = woodRidge(5501, 1320, 170, 80);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">
<defs>
  <filter id="carve" x="-10%" y="-14%" width="120%" height="132%">
    <feTurbulence type="fractalNoise" baseFrequency="0.05 0.09" numOctaves="2" seed="7" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
</defs>

<rect width="${W}" height="${H}" fill="${WOOD.paper}"/>
<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.07"/>

<!-- 木纹：横向细线 -->
${[...Array(26)].map((_, i) => `<rect x="0" y="${i * 74 + (i % 3) * 9}" width="${W}" height="1.6" fill="${WOOD.pale}" opacity="0.5"/>`).join('')}

<!-- 日：红色刻圆 + 刻痕缺口 -->
<g>
  <circle cx="720" cy="430" r="150" fill="${WOOD.red}"/>
  <circle cx="720" cy="430" r="150" fill="none" stroke="${WOOD.ink}" stroke-width="10"/>
  ${[...Array(7)].map((_, i) => `<rect x="${600 + i * 10}" y="${330 + i * 34}" width="${240 - i * 22}" height="4" fill="${WOOD.paper}"/>`).join('')}
  <circle cx="720" cy="430" r="120" fill="none" stroke="${WOOD.ink}" stroke-width="4" opacity="0.5"/>
  <animateTransform attributeName="transform" type="translate" values="0 0;0 -6;0 0" dur="8s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
</g>

<!-- 远山 -->
<g filter="url(#carve)">
  <path d="${far}" fill="${WOOD.mid}" opacity="0.55"/>
</g>
${hatch(8811, {x0: 60, y0: 980, x1: 1020, y1: 1010, gap: 11, length: 22, groups: 10, color: WOOD.mid})}

<!-- 中山：实心 + 白色刻痕 -->
<g filter="url(#carve)">
  <path d="${mid}" fill="${WOOD.ink}" opacity="0.92"/>
  ${[...Array(16)].map((_, i) => `<rect x="${40 + i * 64}" y="${1130 + (i % 4) * 26}" width="34" height="7" fill="${WOOD.paper}" opacity="0.9"/>`).join('')}
</g>
${hatch(4409, {x0: 40, y0: 1100, x1: 1040, y1: 1140, gap: 9, length: 30, groups: 12})}

<!-- 近山：最重的黑块 + 密集刻线 -->
<g filter="url(#carve)">
  <path d="${near}" fill="${WOOD.ink}"/>
</g>
${hatch(2207, {x0: -40, y0: 1240, x1: 1120, y1: 1400, gap: 6, length: 54, groups: 30, color: WOOD.paper})}
${hatch(9911, {x0: 40, y0: 1500, x1: 1040, y1: 1560, gap: 8, length: 46, groups: 26, color: WOOD.paper})}

<!-- 天际留白处的小舟与飞鸟（刀刻感） -->
<g opacity="0.9">
  <path d="M470,760 q60,18 120,0 q-60,10 -120,0 Z" fill="${WOOD.ink}"/>
  <path d="M530,752 l0,-46" stroke="${WOOD.ink}" stroke-width="4"/>
  <path d="M300,300 q14,-12 28,0 M340,320 q12,-10 24,0" stroke="${WOOD.ink}" stroke-width="4" fill="none">
    <animateTransform attributeName="transform" type="translate" values="0 0;60 -14;120 0" dur="9s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
  </path>
</g>

<!-- 标题：白字压在黑块上，刀口效果 -->
<g font-family="'Noto Serif SC',Songti SC,serif">
  <text x="96" y="250" font-size="132" font-weight="900" fill="${WOOD.ink}" letter-spacing="6">木刻</text>
  <text x="96" y="380" font-size="44" fill="${WOOD.red}" letter-spacing="12">WOODCUT / 6s LOOP</text>
</g>

<!-- 朱印 -->
<g transform="translate(880 1620)" transform-origin="center">
  <rect width="104" height="104" fill="none" stroke="${WOOD.red}" stroke-width="10"/>
  <text x="52" y="76" text-anchor="middle" font-size="56" font-family="'Noto Serif SC',Songti SC,serif" fill="${WOOD.red}">刀</text>
</g>

<!-- 纸张白边：版画印在纸上，四边留白让黑块有归处 -->
<g>
  <rect x="0" y="0" width="${W}" height="56" fill="${WOOD.paper}"/>
  <rect x="0" y="${H - 56}" width="${W}" height="56" fill="${WOOD.paper}"/>
  <rect x="0" y="0" width="56" height="${H}" fill="${WOOD.paper}"/>
  <rect x="${W - 56}" y="0" width="56" height="${H}" fill="${WOOD.paper}"/>
  <rect x="56" y="56" width="${W - 112}" height="${H - 112}" fill="none" stroke="${WOOD.ink}" stroke-width="2.5" opacity="0.65"/>
</g>

<!-- 套准十字 -->
${[[60, 60], [W - 60, 60], [60, H - 60], [W - 60, H - 60]].map(([x, y]) => `<g stroke="${WOOD.ink}" stroke-width="3" opacity="0.5"><path d="M${x - 18},${y} h36 M${x},${y - 18} v36"/></g>`).join('')}
</svg>`;
}

/* ───────────────────────── 丝网印刷 ───────────────────────── */

const RISO = {
  paper: '#F4EFE2',
  pink: '#FF4F79',
  blue: '#2B6CFF',
  ink: '#141210',
};

/** 网点：用圆点拼出渐变（丝网印刷的基本单位） */
function halftone({cx, cy, r, step = 14, dot = 5.2, color, maxR, id}) {
  const dots = [];
  for (let y = -r; y <= r; y += step) {
    for (let x = -r; x <= r; x += step) {
      const d = Math.hypot(x, y);
      if (d > r) continue;
      const k = 1 - d / r;
      const size = dot * (0.35 + k * 1.25);
      if (size < 1) continue;
      dots.push(`<rect x="${(cx + x).toFixed(0)}" y="${(cy + y).toFixed(0)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" fill="${color}"/>`);
    }
  }
  return `<g data-halftone="${id}">${dots.join('')}</g>`;
}

export function risographSvg({width = W, height = H} = {}) {
  const pinkLayer = `<g style="mix-blend-mode:multiply">
    <circle cx="420" cy="720" r="300" fill="${RISO.pink}"/>
    <rect x="96" y="1180" width="700" height="120" fill="${RISO.pink}"/>
  </g>`;
  const blueLayer = `<g style="mix-blend-mode:multiply">
    <rect x="300" y="420" width="520" height="700" fill="${RISO.blue}"/>
  </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">
<defs>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
</defs>

<rect width="${W}" height="${H}" fill="${RISO.paper}"/>

<!-- 粉版：套印偏移 ±4px，整格跳动 -->
<g>
  <animateTransform attributeName="transform" type="translate" values="0 0;-4 2;0 0;3 -2;0 0" dur="2.4s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>
  ${pinkLayer}
</g>

<!-- 蓝版：反向偏移，两版错开就是套印不准 -->
<g>
  <animateTransform attributeName="transform" type="translate" values="0 0;4 -2;0 0;-3 2;0 0" dur="2.4s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>
  ${blueLayer}
</g>

<!-- 荧光网点：叠在最上，尺寸每 0.6s 跳一档 -->
<g opacity="0.55">
  ${halftone({cx: 300, cy: 1350, r: 210, step: 16, dot: 6, color: RISO.pink, maxR: 210, id: 'a'})}
  <animate attributeName="opacity" values="0.4;0.62;0.4" dur="1.2s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
</g>

<!-- 标题：实黑 + 玫红错位副本 -->
<g font-family="'Helvetica Neue',Arial,sans-serif">
  <text x="96" y="330" font-size="150" font-weight="900" fill="${RISO.pink}" letter-spacing="-4" opacity="0.85" transform="translate(6 6)">RISO</text>
  <text x="96" y="330" font-size="150" font-weight="900" fill="${RISO.blue}" letter-spacing="-4" opacity="0.85" transform="translate(-6 -4)">RISO</text>
  <text x="96" y="330" font-size="150" font-weight="900" fill="${RISO.ink}" letter-spacing="-4">RISO</text>
  <text x="100" y="400" font-size="40" fill="${RISO.ink}" letter-spacing="14" opacity="0.8">TWO INK / MISPRINT</text>
</g>

<!-- 信息条 -->
<g font-family="'Helvetica Neue',Arial,sans-serif">
  <rect x="96" y="1500" width="888" height="4" fill="${RISO.ink}"/>
  <text x="96" y="1560" font-size="30" fill="${RISO.ink}" letter-spacing="4">PINK #FF4F79 + BLUE #2B6CFF</text>
  <text x="96" y="1612" font-size="26" fill="${RISO.ink}" opacity="0.65" letter-spacing="3">OFFSET 4PX / HALFTONE 16 / PAPER F4EFE2</text>
</g>

<!-- 套准标记 -->
${[[80, 80], [W - 80, 80], [80, H - 80], [W - 80, H - 80]].map(([x, y]) => `<g stroke="${RISO.ink}" stroke-width="3" opacity="0.65" fill="none"><circle cx="${x}" cy="${y}" r="16"/><path d="M${x - 26},${y} h52 M${x},${y - 26} v52"/></g>`).join('')}

<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.08"/>
</svg>`;
}

export const WOODCUT_PROMPT = `【工艺】木刻版画：先刻版再印，所以画面只有"留黑"与"留白"两种状态，没有中间调。
纸底 #EFE6D2，墨 #17130F，中间调靠刻线密度制造（不是灰度），朱红 #B3341F 只给日与印。

【刻线】平行短斜线，角度 62°，行距 7–11px，线宽 1.2–2.8，长度 22–40；成组出现（每组 6 条，间隔 0.16s），
模拟"一刀一刀刻出来"。远山用墨色刻线，近山用纸色刻线（反向留白）。

【形状】山脊用折线而不是曲线，边缘叠 feTurbulence(0.05 0.09)+feDisplacementMap(7) 做出崩刀毛边。
木纹用 26 条横向 1.6px 细线，间距 74px。

【元素】红日（内含 9 道横向刻痕缺口）、三层山、小舟、飞鸟、四角套准十字、朱印。

【禁止】渐变、柔和阴影、照片、超过 3 个颜色、平滑曲线边缘。`;

export const RISO_PROMPT = `【工艺】丝网印刷：两套荧光油墨叠印，颜色靠 multiply 混合，第三色是叠出来的，不是调出来的。
纸 #F4EFE2、玫红 #FF4F79、钴蓝 #2B6CFF、黑 #141210。

【套印错位】两个色版各自整格偏移 ±4px，用 calcMode=discrete 在 0.6s 一档里跳，方向相反 —— 这就是"印歪了"的质感。

【网点】用圆点拼出渐变：网格 16px，点径 1.8–7px，越靠中心越大；整体不透明度在 0.4–0.62 之间跳。

【构成】大色块几何形（圆 + 方 + 条），标题三层错位（玫红 +6/+6、钴蓝 -6/-4、黑 0/0）。
底部信息条写清油墨编号与网目。四角套准标记（圆 + 十字）。

【纹理】feTurbulence 单色叠加 0.08。

【禁止】柔和渐变、描边发光、照片、写实插画、超过 3 个油墨色。`;
