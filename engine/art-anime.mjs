/**
 * 动漫 · 赛璐璐分色动态 SVG（6 秒循环）
 *
 * 赛璐璐的三条硬规则：
 *   1. 只有平涂，没有渐变：每个色块是一整块颜色
 *   2. 阴影是硬边形状，不是模糊：受光面 / 背光面 / 高光，最多三阶
 *   3. 逆光靠"轮廓描边"实现，不是发光滤镜
 *
 * 配套元素：放射速度线、回转集中线、硬边云、四角星闪、飞鸟、天台栏杆剪影。
 * 本卡不含人物。
 */

const W = 1080;
const H = 1920;

const A = {
  skyDeep: '#1F54B8',
  skyMid: '#3D8BE0',
  skyLow: '#8FD0F5',
  skyPale: '#CBEAFB',
  sun: '#FFE066',
  sunEdge: '#FFC94D',
  white: '#FFFFFF',
  shadow: '#C9DDF0',
  cloudShadow: '#B9D4EC',
  ink: '#1B2340',
  pink: '#FF6FA5',
};

function burst({cx, cy, count = 26, inner = 180, outer = 1500, color = A.white, opacity = 0.35, width = 26}) {
  const rays = [];
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const spread = (Math.PI / count) * 0.42;
    const x1 = cx + Math.cos(a - spread) * inner;
    const y1 = cy + Math.sin(a - spread) * inner;
    const x2 = cx + Math.cos(a + spread) * inner;
    const y2 = cy + Math.sin(a + spread) * inner;
    const x3 = cx + Math.cos(a) * outer;
    const y3 = cy + Math.sin(a) * outer;
    rays.push(`<polygon points="${x1.toFixed(0)},${y1.toFixed(0)} ${x2.toFixed(0)},${y2.toFixed(0)} ${x3.toFixed(0)},${y3.toFixed(0)}" fill="${color}" opacity="${opacity}"/>`);
  }
  return `<g>${rays.join('')}</g>`;
}

/** 速度线：从画面边缘指向焦点，整格脉冲 */
function speedLines({fx, fy, count = 54}) {
  const lines = [];
  let seed = 7331;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + random() * 0.04;
    const len = 260 + random() * 420;
    const startR = 620 + random() * 120;
    const w = 2 + random() * 5;
    const x1 = fx + Math.cos(a) * startR;
    const y1 = fy + Math.sin(a) * startR;
    const x2 = fx + Math.cos(a) * (startR + len);
    const y2 = fy + Math.sin(a) * (startR + len);
    lines.push(`<line x1="${x1.toFixed(0)}" y1="${y1.toFixed(0)}" x2="${x2.toFixed(0)}" y2="${y2.toFixed(0)}" stroke="${A.ink}" stroke-width="${w.toFixed(1)}" opacity="${(0.18 + random() * 0.4).toFixed(2)}" stroke-linecap="round"/>`);
  }
  return `<g>${lines.join('')}</g>`;
}

/** 硬边云：上缘起伏、下缘平直；再压一层偏移的硬阴影块，两阶不是渐变 */
function cloud({x, y, w, h, shadow = true}) {
  const bumps = [
    [0.00, 0.55], [0.10, 0.28], [0.22, 0.10], [0.34, 0.22], [0.44, 0.04],
    [0.58, 0.18], [0.68, 0.06], [0.80, 0.24], [0.90, 0.34], [1.00, 0.55],
  ];
  const top = bumps.map(([px, py]) => `${(x + w * px).toFixed(0)},${(y + h * py).toFixed(0)}`).join(' ');
  const body = `M${x.toFixed(0)},${(y + h).toFixed(0)} L${top.replaceAll(' ', ' L')} L${(x + w).toFixed(0)},${(y + h).toFixed(0)} Z`;
  const shade = `M${(x + w * 0.04).toFixed(0)},${(y + h * 0.62).toFixed(0)} L${(x + w * 0.96).toFixed(0)},${(y + h * 0.56).toFixed(0)} L${(x + w * 0.96).toFixed(0)},${(y + h).toFixed(0)} L${(x + w * 0.04).toFixed(0)},${(y + h).toFixed(0)} Z`;
  return `<g>
    ${shadow ? `<path d="${shade}" fill="${A.cloudShadow}"/>` : ''}
    <path d="${body}" fill="${A.white}"/>
  </g>`;
}

function sparkle({x, y, size, delay}) {
  const s = size;
  return `<g transform="translate(${x} ${y})" fill="${A.white}">
    <polygon points="0,${-s} ${s * 0.22},${-s * 0.22} ${s},0 ${s * 0.22},${s * 0.22} 0,${s} ${-s * 0.22},${s * 0.22} ${-s},0 ${-s * 0.22},${-s * 0.22}"/>
    <animate attributeName="opacity" values="0;1;1;0" dur="1.6s" begin="${delay}s" calcMode="discrete" keyTimes="0;0.15;0.6;1" repeatCount="indefinite"/>
    <animateTransform attributeName="transform" type="translate" values="${x} ${y};${x} ${y - 6};${x} ${y}" dur="1.6s" begin="${delay}s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite" additive="replace"/>
  </g>`;
}

/** 天台栏杆剪影：逆光轮廓，不是纯黑 */
function rooftop() {
  const y = 1560;
  const bars = [];
  for (let x = 60; x < W - 40; x += 54) bars.push(`<rect x="${x}" y="${y}" width="10" height="150" fill="${A.ink}"/>`);
  return `<g>
    ${bars.join('')}
    <rect x="40" y="${y - 10}" width="${W - 80}" height="14" fill="${A.ink}"/>
    <rect x="40" y="${y + 140}" width="${W - 80}" height="220" fill="${A.ink}"/>
    <!-- 逆光轮廓：一条暖色硬边，不是发光 -->
    <rect x="40" y="${y - 12}" width="${W - 80}" height="4" fill="${A.sun}"/>
  </g>`;
}

function bird({x, y, s = 1}) {
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="${A.ink}">
    <path d="M-16,0 q8,-10 16,0 q8,-10 16,0 q-10,4 -16,1 q-6,3 -16,-1 Z">
      <animateTransform attributeName="transform" type="translate" values="0 0;14 -6;28 0" dur="2.4s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
    </path>
  </g>`;
}

export function animeSvg({width = W, height = H} = {}) {
  const fx = 620;
  const fy = 700;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}" shape-rendering="geometricPrecision">
<defs>
  <clipPath id="frameClip"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath>
</defs>

<!-- 天空：四段硬边色带，不是渐变 -->
<g clip-path="url(#frameClip)">
  <rect x="0" y="0" width="${W}" height="620" fill="${A.skyDeep}"/>
  <rect x="0" y="620" width="${W}" height="420" fill="${A.skyMid}"/>
  <rect x="0" y="1040" width="${W}" height="300" fill="${A.skyLow}"/>
  <rect x="0" y="1340" width="${W}" height="${H - 1340}" fill="${A.skyPale}"/>
</g>

<!-- 回转集中线：12 档离散旋转 -->
<g opacity="0.5" clip-path="url(#frameClip)">
  <g>
    ${burst({cx: fx, cy: fy, count: 22, inner: 150, outer: 1700, color: A.white, opacity: 0.22, width: 40})}
    <animateTransform attributeName="transform" type="rotate" values="0 ${fx} ${fy};8 ${fx} ${fy};16 ${fx} ${fy};24 ${fx} ${fy};32 ${fx} ${fy};40 ${fx} ${fy};48 ${fx} ${fy};56 ${fx} ${fy};64 ${fx} ${fy};72 ${fx} ${fy};80 ${fx} ${fy};88 ${fx} ${fy};0 ${fx} ${fy}" dur="6s" calcMode="discrete" repeatCount="indefinite"/>
  </g>
</g>

<!-- 太阳：平涂圆 + 硬边内圈，无发光 -->
<g>
  <circle cx="${fx}" cy="${fy}" r="300" fill="${A.sun}"/>
  <circle cx="${fx}" cy="${fy}" r="300" fill="none" stroke="${A.sunEdge}" stroke-width="16"/>
  <circle cx="${fx}" cy="${fy}" r="230" fill="none" stroke="${A.sunEdge}" stroke-width="6" opacity="0.55"/>
</g>

<!-- 速度线：每 0.3s 跳一档脉冲 -->
<g clip-path="url(#frameClip)">
  <g>
    ${speedLines({fx, fy, count: 46})}
    <animateTransform attributeName="transform" type="translate" values="0 0;-10 -8;0 0;-6 6;0 0" dur="0.6s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>
  </g>
</g>

<!-- 硬边云：两层，整格横移 -->
<g clip-path="url(#frameClip)">
  <g opacity="0.92">
    ${cloud({x: -80, y: 900, w: 620, h: 160})}
    ${cloud({x: 520, y: 980, w: 700, h: 150})}
    <animateTransform attributeName="transform" type="translate" values="0 0;-24 0;-48 0;0 0" dur="9s" calcMode="discrete" keyTimes="0;0.33;0.66;1" repeatCount="indefinite"/>
  </g>
  <g opacity="0.75">
    ${cloud({x: 120, y: 1140, w: 900, h: 120})}
    <animateTransform attributeName="transform" type="translate" values="0 0;-40 0;-80 0;0 0" dur="6s" calcMode="discrete" keyTimes="0;0.33;0.66;1" repeatCount="indefinite"/>
  </g>
</g>

<!-- 飞鸟 -->
${bird({x: 720, y: 880, s: 1.4})}
${bird({x: 830, y: 830, s: 1.0})}
${bird({x: 660, y: 810, s: 0.8})}

<!-- 四角星闪 -->
${sparkle({x: 200, y: 760, size: 22, delay: '0s'})}
${sparkle({x: 860, y: 420, size: 16, delay: '0.4s'})}
${sparkle({x: 760, y: 1080, size: 26, delay: '0.8s'})}
${sparkle({x: 160, y: 1200, size: 14, delay: '1.2s'})}

<!-- 天台栏杆 -->
${rooftop()}

<!-- 标题：白字 + 墨色描边（赛璐璐的典型处理），每 0.8s 抖 2px -->
<g>
  <animateTransform attributeName="transform" type="translate" values="0 0;2 -1;0 0;-2 1;0 0" dur="0.8s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>
  <text x="86" y="310" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="168" font-weight="900" fill="${A.white}" stroke="${A.ink}" stroke-width="10" paint-order="stroke" letter-spacing="6">夏日</text>
  <text x="90" y="392" font-family="'Helvetica Neue',Arial,sans-serif" font-size="38" font-weight="800" fill="${A.ink}" letter-spacing="12">ANIME CEL / 6s</text>
</g>

<!-- 角标 -->
<g>
  <rect x="${W - 260}" y="${H - 150}" width="200" height="72" fill="${A.pink}"/>
  <text x="${W - 250}" y="${H - 100}" font-family="'Helvetica Neue',Arial,sans-serif" font-size="28" font-weight="800" fill="${A.white}" letter-spacing="4">2-TONE</text>
</g>

<!-- 片门框：极细黑边，像动画截图 -->
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="none" stroke="${A.ink}" stroke-width="3" opacity="0.85"/>
</svg>`;
}

export const ANIME_PROMPT = `【赛璐璐三原则】
1 平涂：每个色块一整块颜色，禁止渐变
2 硬边阴影：受光面 / 背光面 / 高光最多三阶，阴影是硬边形状，不是模糊
3 逆光靠描边：给剪影沿光的一侧加一条纯色硬边（如金色 4px），不要用发光滤镜

【配色】天 #1F54B8 → #3D8BE0 → #8FD0F5 → #CBEAFB 四段硬色带；日 #FFE066 + 边 #FFC94D；
云 #FFFFFF + 硬阴影 #B9D4EC；墨线 #1B2340；点缀粉 #FF6FA5。

【元素】四段天空色带、回转集中线 22 条（12 档离散旋转）、平涂太阳（300r + 16px 硬边内圈）、
硬边云两层（整格横移，速度快慢区分远近）、速度线 46 条（每 0.3s 跳一档）、
四角星闪 4 个（硬切闪烁）、飞鸟 3 只（整格滑翔）、天台栏杆剪影 + 金色逆光边。

【字】白字 + 10px 墨色描边（paint-order=stroke），每 0.8s 抖 2px。

【动效】全部 calcMode=discrete / repeatCount=indefinite；不要用 begin+freeze 做入场。

【禁止】渐变、柔和阴影、发光滤镜、写实照片、超过 6 个颜色。`;
