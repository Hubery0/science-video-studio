/**
 * 国风 · 水墨山水动态 SVG（8 秒循环）
 *
 * 按规格逐条落实：
 *   笔墨：焦墨 / 浓墨 / 淡墨 / 清墨 四阶 + 枯笔（虚线飞白）+ 墨晕（径向扩散）+ 渗化（置换滤镜）
 *   元素：远山层叠 / 苍松 / 流云 / 溪水 / 涟漪 / 孤舟 / 飞鸟 / 山石 / 亭台 / 印章 / 题字
 *   动画：路径描边逐笔书写 / 墨晕缓缓扩散 / 薄雾淡入流动 / 远山平移 / 涟漪外扩 / 飞鸟贝塞尔滑翔 / 浮沉微动
 *   氛围：宣纸肌理 + 淡彩浅绛（赭石 + 花青）
 *
 * 本卡不含人物。
 */

const W = 1080;
const H = 1920;
const DUR = '8s';

const INK = {
  paper: '#F7F4EB',
  jiao: '#171613',
  nong: '#2E2B24',
  dan: '#8C8678',
  qing: '#C6BFAF',
  mist: '#FFFFFF',
  seal: '#A6301F',
  ochre: '#C9A27A',
  cyan: '#8FA79E',
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ridge(seed, baseY, amp, step) {
  const random = rng(seed);
  const pts = [];
  for (let x = -80; x <= W + 80; x += step) pts.push([x, baseY - random() * amp]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(0)},${y.toFixed(0)}`).join(' ');
  return {line: d, fill: `${d} L${W + 80},${H + 40} L-80,${H + 40} Z`};
}

function cun(seed, baseY, count) {
  const random = rng(seed);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const x = 60 + random() * (W - 120);
    const y = baseY - random() * 150;
    const len = 18 + random() * 34;
    const skew = -0.5 + random() * 0.4;
    out.push(`<path d="M${x.toFixed(0)},${y.toFixed(0)} l${(len * skew).toFixed(0)},${len.toFixed(0)}" stroke="${INK.nong}" stroke-width="${(0.8 + random() * 1.4).toFixed(1)}" opacity="${(0.1 + random() * 0.22).toFixed(2)}" stroke-linecap="round"/>`);
  }
  return out.join('');
}

function blot(cx, cy, r, dur, begin) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#blotGrad)" opacity="0.12">
    <animate attributeName="r" values="${r * 0.7};${r * 1.25};${r * 0.7}" dur="${dur}" begin="${begin}" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.05;0.16;0.05" dur="${dur}" begin="${begin}" repeatCount="indefinite"/>
  </circle>`;
}

function bird(path, dur, begin, scale, opacity) {
  return `<g opacity="${opacity}">
    <animateMotion dur="${dur}" begin="${begin}" repeatCount="indefinite" path="${path}" rotate="auto"/>
    <g transform="scale(${scale})">
      <path d="M-11,1 Q-6,-5 0,0 Q6,-5 11,1" fill="none" stroke="${INK.nong}" stroke-width="1.8" stroke-linecap="round"/>
      <animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" dur="1.6s" repeatCount="indefinite" additive="sum"/>
    </g>
  </g>`;
}

function ripples(cx, cy) {
  return [0, 1, 2].map(i => `<circle cx="${cx}" cy="${cy}" r="8" fill="none" stroke="${INK.dan}" stroke-width="1.1" opacity="0">
      <animate attributeName="r" values="6;${70 + i * 22}" dur="4.4s" begin="${(i * 1.45).toFixed(2)}s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0.42;0;0" dur="4.4s" begin="${(i * 1.45).toFixed(2)}s" repeatCount="indefinite"/>
    </circle>`).join('');
}

export function inkSvg({width = W, height = H} = {}) {
  const far = ridge(4821, 1010, 120, 130);
  const mid = ridge(9137, 1150, 150, 100);
  const near = ridge(3313, 1290, 170, 84);
  const rock = ridge(5589, 1440, 120, 60);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">
<defs>
  <filter id="brush" x="-12%" y="-16%" width="124%" height="136%">
    <feTurbulence type="fractalNoise" baseFrequency="0.014 0.05" numOctaves="3" seed="9" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="15" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
  <filter id="brushSoft" x="-16%" y="-20%" width="132%" height="144%">
    <feTurbulence type="fractalNoise" baseFrequency="0.007 0.028" numOctaves="4" seed="23" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="30" xChannelSelector="R" yChannelSelector="G"/>
    <feGaussianBlur stdDeviation="1.6"/>
  </filter>
  <filter id="wet" x="-30%" y="-30%" width="160%" height="160%">
    <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="8" xChannelSelector="R" yChannelSelector="G"/>
    <feGaussianBlur stdDeviation="0.7"/>
  </filter>
  <filter id="fog" x="-45%" y="-130%" width="190%" height="360%"><feGaussianBlur stdDeviation="30"/></filter>
  <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="4" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
  <radialGradient id="blotGrad"><stop offset="0%" stop-color="${INK.nong}" stop-opacity="0.9"/><stop offset="60%" stop-color="${INK.dan}" stop-opacity="0.35"/><stop offset="100%" stop-color="${INK.qing}" stop-opacity="0"/></radialGradient>
  <radialGradient id="moonHalo"><stop offset="40%" stop-color="#FFFDF6" stop-opacity="0.92"/><stop offset="100%" stop-color="#FFFDF6" stop-opacity="0"/></radialGradient>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FCFAF3"/><stop offset="58%" stop-color="${INK.paper}"/><stop offset="100%" stop-color="#EFE9DA"/></linearGradient>
  <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${INK.qing}" stop-opacity="0.35"/><stop offset="100%" stop-color="${INK.paper}" stop-opacity="0"/></linearGradient>
</defs>

<rect width="${W}" height="${H}" fill="url(#sky)"/>
<rect width="${W}" height="${H}" filter="url(#paper)" opacity="0.05"/>

<circle cx="806" cy="268" r="130" fill="url(#moonHalo)" opacity="0.8">
  <animate attributeName="opacity" values="0.65;0.9;0.65" dur="9s" repeatCount="indefinite"/>
</circle>
<circle cx="806" cy="268" r="54" fill="#F5F1E3" stroke="${INK.qing}" stroke-width="1.4"/>

<!-- 苍松：枯笔树干 + 逐簇点叶 -->
<g opacity="0.92">
  <path d="M-40,150 C120,190 210,150 330,205" fill="none" stroke="${INK.jiao}" stroke-width="9" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">
    <animate attributeName="stroke-dashoffset" from="1" to="0" dur="2.2s" begin="0.2s" fill="freeze"/>
  </path>
  <path d="M150,180 C170,120 210,92 258,74" fill="none" stroke="${INK.nong}" stroke-width="5" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">
    <animate attributeName="stroke-dashoffset" from="1" to="0" dur="1.6s" begin="1.1s" fill="freeze"/>
  </path>
  ${[[250, 78], [276, 96], [296, 120], [300, 154], [318, 176], [252, 118], [228, 150], [210, 96], [232, 66], [280, 140], [330, 198], [196, 118]]
    .map(([x, y], i) => `<g opacity="0"><animate attributeName="opacity" values="0;0.85" dur="0.5s" begin="${(1.8 + i * 0.16).toFixed(1)}s" fill="freeze"/>
    <path d="M${x},${y} l-16,-12 M${x},${y} l-4,-20 M${x},${y} l12,-14 M${x},${y} l18,-4" stroke="${INK.jiao}" stroke-width="2" stroke-linecap="round"/>
  </g>`).join('')}
</g>

<!-- 远山：清墨 + 淡彩花青 -->
<g filter="url(#brushSoft)" opacity="0.42">
  <path d="${far.fill}" fill="${INK.qing}"/>
  <path d="${far.fill}" fill="${INK.cyan}" opacity="0.22"/>
  <animateTransform attributeName="transform" type="translate" values="0 0;-12 0;0 0" dur="24s" repeatCount="indefinite"/>
</g>
<ellipse cx="540" cy="1035" rx="740" ry="66" fill="${INK.mist}" opacity="0.9" filter="url(#fog)"/>

<!-- 中山：淡墨 + 皴法 -->
<g opacity="0.62">
  <g filter="url(#brush)"><path d="${mid.fill}" fill="${INK.dan}"/></g>
  <g>${cun(6611, 1150, 34)}</g>
  <animateTransform attributeName="transform" type="translate" values="0 0;-26 0;0 0" dur="18s" repeatCount="indefinite"/>
</g>
<ellipse cx="540" cy="1180" rx="780" ry="52" fill="${INK.mist}" opacity="0.85" filter="url(#fog)"/>

<!-- 近山：浓墨 + 赭石浅绛 -->
<g opacity="0.86">
  <g filter="url(#brush)"><path d="${near.fill}" fill="${INK.nong}"/></g>
  <g filter="url(#brush)"><path d="${near.fill}" fill="${INK.ochre}" opacity="0.16"/></g>
  <path d="${near.line}" fill="none" stroke="${INK.jiao}" stroke-width="2.4" opacity="0.55" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">
    <animate attributeName="stroke-dashoffset" from="1" to="0" dur="2.6s" begin="0.5s" fill="freeze"/>
  </path>
  <g>${cun(7723, 1290, 46)}</g>
  <animateTransform attributeName="transform" type="translate" values="0 0;-46 0;0 0" dur="14s" repeatCount="indefinite"/>
</g>

<!-- 亭台剪影 -->
<g opacity="0.85" transform="translate(742 1252)">
  <path d="M0,0 L34,-26 L68,0 Z" fill="${INK.jiao}"/>
  <path d="M6,0 L62,0 L58,10 L10,10 Z" fill="${INK.jiao}"/>
  <rect x="14" y="10" width="4" height="34" fill="${INK.jiao}"/>
  <rect x="50" y="10" width="4" height="34" fill="${INK.jiao}"/>
  <path d="M14,44 L54,44" stroke="${INK.jiao}" stroke-width="4"/>
</g>

<!-- 溪水 + 山石 -->
<!-- 溪水：不透明纸色水带，盖住山的填充，山只到岸线 -->
<rect x="0" y="1470" width="${W}" height="${H - 1470}" fill="${INK.paper}"/>
<rect x="0" y="1470" width="${W}" height="270" fill="url(#water)"/>
<ellipse cx="540" cy="1478" rx="720" ry="52" fill="#FFFFFF" opacity="0.92" filter="url(#fog)"/>
<!-- 岸边山石：只在左下角一小块，不要横贯画面 -->
<g filter="url(#wet)" opacity="0.92">
  <path d="M-20,1470 L60,1400 L150,1440 L210,1470 Z" fill="${INK.nong}"/>
  <path d="M900,1470 L980,1418 L1060,1450 L1100,1470 Z" fill="${INK.nong}" opacity="0.8"/>
</g>
${[0, 1, 2, 3, 4].map(i => `<path d="M${120 + i * 210},${1560 + i * 34} q40,-8 80,0" stroke="${INK.dan}" stroke-width="1.4" fill="none" opacity="0.2">
  <animate attributeName="opacity" values="0;${(0.34 - i * 0.05).toFixed(2)};0" dur="${5 + i}s" begin="${i * 0.5}s" repeatCount="indefinite"/>
</path>`).join('')}

<!-- 孤舟 + 涟漪 -->
<g>
  <animateTransform attributeName="transform" type="translate" values="0 0;0 9;0 0" dur="6s" repeatCount="indefinite"/>
  <path d="M262,1580 Q320,1600 378,1580 Q320,1588 262,1580 Z" fill="${INK.jiao}"/>
  <path d="M314,1578 L314,1528" stroke="${INK.jiao}" stroke-width="2.2"/>
  <path d="M314,1528 Q352,1540 328,1568" fill="${INK.nong}" opacity="0.85"/>
</g>
${ripples(320, 1592)}

<!-- 飞鸟 -->
${bird('M-120,520 C240,440 620,470 1180,360', '17s', '0s', 1.8, 0.85)}
${bird('M-140,590 C260,520 640,540 1200,430', '21s', '2.4s', 1.4, 0.7)}
${bird('M-100,470 C300,400 680,430 1180,320', '25s', '5.1s', 1.2, 0.55)}

<!-- 墨晕 -->
${blot(300, 780, 90, '11s', '0s')}
${blot(820, 900, 76, '13s', '2s')}
${blot(540, 1180, 120, '15s', '4s')}

<!-- 竖排题字 -->
<g transform="translate(896 430)" font-family="Noto Serif SC, Songti SC, serif" opacity="0.94">
  <g writing-mode="vertical-rl" text-orientation="upright">
    <text x="0" y="0" font-size="104" font-weight="600" letter-spacing="12" fill="${INK.jiao}">空山</text>
  </g>
  <g transform="translate(-132 16)" writing-mode="vertical-rl" text-orientation="upright">
    <text x="0" y="0" font-size="30" letter-spacing="7" fill="${INK.dan}">雨过山如洗</text>
  </g>
</g>

<!-- 朱文印 -->
<g transform="translate(858 690)" opacity="0.96">
  <g transform="rotate(-2)">
    <rect width="86" height="86" rx="3" fill="none" stroke="${INK.seal}" stroke-width="6"/>
    <text x="43" y="61" text-anchor="middle" font-size="46" font-family="Noto Serif SC, Songti SC, serif" fill="${INK.seal}">墨</text>
  </g>
</g>

<rect x="1032" y="210" width="1.6" height="1240" fill="${INK.qing}" opacity="0.4"/>
<rect x="1032" y="210" width="1.6" height="0" fill="${INK.seal}">
  <animate attributeName="height" values="0;1240" dur="${DUR}" repeatCount="indefinite"/>
</rect>
</svg>`;
}

/** 风格提示词：与这张卡一一对应 */
export const INK_PROMPT = `【墨色】只允许四阶墨 + 一点淡彩：焦墨 #171613、浓墨 #2E2B24、淡墨 #8C8678、清墨 #C6BFAF；纸底 #F7F4EB。
淡彩只用赭石 #C9A27A 与花青 #8FA79E，各不超过 0.25 不透明度（浅绛法）。

【笔触】山体先画路径，再叠 feTurbulence(0.014 0.05, 3 octaves) + feDisplacementMap(scale 15) 撕出飞白；
远山 scale 30 再补 1.6px 模糊做"渗化"。山脊用 pathLength=1 + stroke-dashoffset 从 1 到 0，
实现逐笔书写（2.2–2.6s，fill=freeze）。皴法用 30–50 条短斜线，宽 0.8–2.2，透明度 0.1–0.32。

【元素】远山三层（清/淡/浓）+ 山脊折线 + 亭台剪影（三角顶 + 两根柱）+ 孤舟（一叶 + 桅）
+ 溪水（横向淡墨波纹 5 条，错时淡入淡出）+ 涟漪（3 圈，r 从 6 扩到 70–114，4.4s 错开 1.45s）
+ 飞鸟（人字两笔，animateMotion 沿贝塞尔 17–25s，rotate=auto，另叠 1.6s 上下微浮）
+ 苍松（一条主干 + 一条分枝 + 7 簇点叶，逐簇淡入）+ 墨晕（径向渐变圆，r 周期 ±25%，11–15s）。

【雾】三层雾带用白色椭圆 + stdDeviation 30，夹在山之间，露出纸底；留白不少于五成。

【字】竖排右起，衬线。标题 104px 字距 12，副题 30px 字距 7；一枚朱文印（#A6301F），86px，描边 6px，旋转 -2°。

【动】远山 24s、中山 18s、近山 14s 各走一次横移来回；孤舟 6s 上下浮沉 6px。

【氛围】纸纹 feTurbulence 单色叠加 0.05；整体对比压低，宁淡勿浓。

【禁止】人物、彩色渐变、硬边阴影、纯黑大面积填充、平滑的几何山形。`;
