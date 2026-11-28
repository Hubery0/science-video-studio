/**
 * 赛博朋克 · 2.5D 动态 SVG（5 秒循环）
 *
 * 立体感的来源（不是画得细，而是有四层线索）：
 *   1. 等距箱体：每个楼有顶面 / 正面 / 侧面三种明度
 *   2. 三层景深：远层模糊压低对比、中层正常、近层大块失焦
 *   3. 视差：三层以不同速度横移（慢/中/快），这是最强的深度线索
 *   4. 街面网格透视 + 湿地反光，把地平线拉出来
 *
 * 本卡不含人物 —— 人物单独建库，风格卡只负责"世界长什么样"。
 */

const W = 1080;
const H = 1920;
const HORIZON = 1160;

const C = {
  deep: '#03040C',
  sky: '#05060E',
  cyan: '#3CE0FF',
  magenta: '#FF3DA6',
  violet: '#6B5CFF',
  green: '#3BFFB0',
  faceFront: '#0A0F1E',
  faceTop: '#141C33',
  faceSide: '#05070F',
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

/** 等距箱体：顶面亮、正面中、侧面暗，霓虹描边 */
function box(x, baseY, w, h, depth, {neon = null, windows = true, random = Math.random} = {}) {
  const halfW = w / 2;
  const topY = baseY - h;
  const dx = depth;
  const dy = depth * 0.52;
  const parts = [];
  parts.push(`<polygon points="${x - halfW},${baseY} ${x - halfW},${topY} ${x - halfW + dx},${topY - dy} ${x - halfW + dx},${baseY - dy}" fill="${C.faceSide}"/>`);
  parts.push(`<polygon points="${x - halfW},${topY} ${x + halfW},${topY} ${x + halfW + dx},${topY - dy} ${x - halfW + dx},${topY - dy}" fill="${C.faceTop}"/>`);
  parts.push(`<rect x="${x - halfW}" y="${topY}" width="${w}" height="${h}" fill="${C.faceFront}"/>`);
  if (windows) {
    const cols = Math.max(2, Math.floor(w / 15));
    const rows = Math.max(3, Math.floor(h / 20));
    for (let r = 1; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (random() > 0.42) continue;
        const wx = x - halfW + 5 + c * 15;
        const wy = topY + 8 + r * 20;
        const fill = random() > 0.7 ? C.magenta : C.cyan;
        const dur = (1.8 + random() * 3).toFixed(2);
        const begin = (random() * 5).toFixed(2);
        parts.push(`<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="6" height="3.5" fill="${fill}">
          <animate attributeName="opacity" values="0.12;0.95;0.3;0.85;0.15" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>
        </rect>`);
      }
    }
  }
  if (neon) {
    parts.push(`<rect x="${x - halfW}" y="${topY - dy - 3}" width="${w + dx}" height="2.6" fill="${neon}" filter="url(#glowSoft)" opacity="0.9"/>`);
    parts.push(`<rect x="${x + halfW - 2}" y="${topY}" width="2.2" height="${h * 0.6}" fill="${neon}" opacity="0.55" filter="url(#glowSoft)"/>`);
  }
  return parts.join('');
}

/** 一层楼群：按景深调整对比与模糊 */
function band({y, count, hRange, wRange, depth, blur, opacity, seed, neonChance}) {
  const random = rng(seed);
  const parts = [];
  let x = -80;
  for (let i = 0; i < count; i += 1) {
    const w = wRange[0] + random() * (wRange[1] - wRange[0]);
    const h = hRange[0] + random() * (hRange[1] - hRange[0]);
    const neon = random() < neonChance ? (random() > 0.5 ? C.cyan : C.magenta) : null;
    parts.push(box(x, y, w, h, depth, {neon, random}));
    x += w + 4 + random() * 12;
    if (x > W + 100) break;
  }
  return `<g filter="url(#blur${blur})" opacity="${opacity}">${parts.join('')}</g>`;
}

function street() {
  const lines = [];
  for (let i = -8; i <= 8; i += 1) {
    const x = W / 2 + i * 150;
    lines.push(`<line x1="${W / 2}" y1="${HORIZON}" x2="${x}" y2="${H}" stroke="${C.cyan}" stroke-width="1.1" opacity="0.2"/>`);
  }
  for (let i = 0; i < 12; i += 1) {
    const y = HORIZON + 24 + i * i * 4.6;
    if (y > H) break;
    lines.push(`<line x1="0" y1="${y.toFixed(0)}" x2="${W}" y2="${y.toFixed(0)}" stroke="${C.magenta}" stroke-width="1" opacity="${(0.24 - i * 0.015).toFixed(2)}"/>`);
  }
  return `<g>${lines.join('')}</g>`;
}

function hud() {
  const rows = [0.92, 0.58, 0.74, 0.4];
  return `<g font-family="ui-monospace,Consolas,monospace">
    <g transform="translate(52 92)">
      <path d="M0 0 H398 L430 30 V196 H0 Z" fill="${C.cyan}" opacity="0.05" stroke="${C.cyan}" stroke-opacity="0.45" stroke-width="1.4"/>
      <text x="20" y="34" fill="${C.cyan}" font-size="17" letter-spacing="5" opacity="0.85">NEO-KOWLOON / SECTOR 09</text>
      ${rows.map((w, i) => `<rect x="20" y="${58 + i * 28}" width="${170 * w}" height="6" fill="${i % 2 ? C.magenta : C.cyan}" opacity="0.5">
        <animate attributeName="width" values="${170 * w};${170 * w * 0.55};${170 * w}" dur="${3 + i * 0.6}s" repeatCount="indefinite"/>
      </rect>`).join('')}
      <rect x="20" y="176" width="340" height="2" fill="${C.cyan}" opacity="0.45">
        <animate attributeName="width" values="30;340;30" dur="3.2s" repeatCount="indefinite"/>
      </rect>
    </g>
    <g stroke="${C.cyan}" stroke-width="2" opacity="0.5" fill="none">
      <path d="M52 340 h44 M52 340 v44"/>
      <path d="M1028 340 h-44 M1028 340 v44"/>
      <path d="M52 520 h44 M52 520 v-44"/>
      <path d="M1028 520 h-44 M1028 520 v-44"/>
    </g>
    <g transform="translate(896 268)">
      <circle r="78" fill="none" stroke="${C.cyan}" stroke-width="1.2" stroke-dasharray="6 9" opacity="0.45">
        <animateTransform attributeName="transform" type="rotate" values="0;360" dur="8s" repeatCount="indefinite"/>
      </circle>
      <line x1="0" y1="0" x2="78" y2="0" stroke="${C.green}" stroke-width="2" opacity="0.65">
        <animateTransform attributeName="transform" type="rotate" values="0;360" dur="3s" repeatCount="indefinite"/>
      </line>
    </g>
  </g>`;
}

export function cyberpunkSvg({width = W, height = H} = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${C.deep}"/>
    <stop offset="48%" stop-color="${C.sky}"/>
    <stop offset="72%" stop-color="#0A0A1C"/>
    <stop offset="100%" stop-color="#150A24"/>
  </linearGradient>
  <radialGradient id="horizonGlow" cx="50%" cy="60%" r="58%">
    <stop offset="0%" stop-color="${C.magenta}" stop-opacity="0.3"/>
    <stop offset="45%" stop-color="${C.violet}" stop-opacity="0.12"/>
    <stop offset="100%" stop-color="${C.sky}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="wet" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${C.cyan}" stop-opacity="0.22"/>
    <stop offset="100%" stop-color="${C.magenta}" stop-opacity="0.05"/>
  </linearGradient>
  <filter id="glowSoft" x="-70%" y="-70%" width="240%" height="240%">
    <feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="blur0"><feGaussianBlur stdDeviation="0"/></filter>
  <filter id="blur2"><feGaussianBlur stdDeviation="2"/></filter>
  <filter id="blur5"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="blur9"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="rgb">
    <feOffset in="SourceGraphic" dx="-3" dy="0" result="r"/>
    <feColorMatrix in="r" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="rr"/>
    <feOffset in="SourceGraphic" dx="3" dy="0" result="b"/>
    <feColorMatrix in="b" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="bb"/>
    <feBlend in="rr" in2="bb" mode="screen" result="s"/>
    <feBlend in="s" in2="SourceGraphic" mode="screen"/>
  </filter>
  <filter id="grain">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/>
    <feColorMatrix type="saturate" values="0"/>
  </filter>
  <radialGradient id="vig" cx="50%" cy="46%" r="72%">
    <stop offset="52%" stop-color="#000" stop-opacity="0"/>
    <stop offset="100%" stop-color="#000" stop-opacity="0.88"/>
  </radialGradient>
  <linearGradient id="scanBand" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${C.cyan}" stop-opacity="0"/>
    <stop offset="50%" stop-color="${C.cyan}" stop-opacity="0.09"/>
    <stop offset="100%" stop-color="${C.cyan}" stop-opacity="0"/>
  </linearGradient>
</defs>

<rect width="${W}" height="${H}" fill="url(#sky)"/>
<rect width="${W}" height="${H}" fill="url(#horizonGlow)"/>

<!-- 体积光 -->
<g opacity="0.22">
  <polygon points="150,-40 270,-40 420,${HORIZON} -40,${HORIZON}" fill="${C.cyan}" filter="url(#blur9)" opacity="0.55">
    <animate attributeName="opacity" values="0.3;0.6;0.3" dur="6s" repeatCount="indefinite"/>
  </polygon>
  <polygon points="820,-40 940,-40 1140,${HORIZON} 660,${HORIZON}" fill="${C.magenta}" filter="url(#blur9)" opacity="0.45">
    <animate attributeName="opacity" values="0.45;0.2;0.45" dur="7.5s" repeatCount="indefinite"/>
  </polygon>
</g>

<!-- 远层：低对比 + 模糊 + 慢速视差 -->
<g class="far">
  ${band({y: HORIZON + 6, count: 34, hRange: [40, 130], wRange: [28, 52], depth: 6, blur: 5, opacity: 0.34, seed: 1101, neonChance: 0.1})}
  <animateTransform attributeName="transform" type="translate" values="0 0;-14 0;0 0" dur="18s" repeatCount="indefinite"/>
</g>

<!-- 中层辉光：同一批楼再画一遍，模糊后 screen 叠加，霓虹就"溢出"了 -->
<g class="mid-bloom" style="mix-blend-mode:screen" opacity="0.62">
  ${band({y: HORIZON + 96, count: 20, hRange: [130, 330], wRange: [58, 104], depth: 14, blur: 9, opacity: 1, seed: 2207, neonChance: 0.45})}
  <animateTransform attributeName="transform" type="translate" values="0 0;-38 0;0 0" dur="13s" repeatCount="indefinite"/>
</g>

<!-- 中层：正常对比 + 中等视差 -->
<g class="mid">
  ${band({y: HORIZON + 96, count: 20, hRange: [130, 330], wRange: [58, 104], depth: 14, blur: 2, opacity: 0.9, seed: 2207, neonChance: 0.45})}
  <animateTransform attributeName="transform" type="translate" values="0 0;-38 0;0 0" dur="13s" repeatCount="indefinite"/>
</g>

<!-- 街面：透视网格 + 湿地反光 -->
${street()}
<rect x="0" y="${HORIZON}" width="${W}" height="${H - HORIZON}" fill="url(#wet)" opacity="0.5"/>

<!-- 近层：左右两侧大楼，失焦，快速视差（最强的纵深线索） -->
<g class="near">
  ${band({y: H + 120, count: 3, hRange: [520, 720], wRange: [170, 240], depth: 30, blur: 6, opacity: 0.9, seed: 3301, neonChance: 0.7})}
  <animateTransform attributeName="transform" type="translate" values="0 0;-72 0;0 0" dur="9s" repeatCount="indefinite"/>
</g>

<!-- 薄雾 -->
<ellipse cx="540" cy="${HORIZON + 40}" rx="820" ry="90" fill="${C.violet}" opacity="0.16" filter="url(#blur9)"/>

<!-- 标题（短促 RGB 分离故障） -->
<g transform="translate(64 560)" font-family="Noto Sans SC, Microsoft YaHei, sans-serif">
  <g filter="url(#rgb)">
    <text x="0" y="0" font-size="132" font-weight="800" letter-spacing="-4" fill="#E8F4FF">赛博</text>
    <text x="0" y="146" font-size="132" font-weight="800" letter-spacing="-4" fill="${C.cyan}">朋克</text>
    <text x="0" y="256" font-size="26" letter-spacing="16" fill="${C.magenta}" opacity="0.9">NEO · CITY · 2.5D</text>
  </g>
</g>

${hud()}

<!-- 扫描带 -->
<rect width="${W}" height="300" fill="url(#scanBand)">
  <animate attributeName="y" values="-300;${H}" dur="5s" repeatCount="indefinite"/>
</rect>

<!-- 短促横向故障 -->
<g opacity="0">
  <rect x="0" y="720" width="${W}" height="22" fill="${C.cyan}" opacity="0.45"/>
  <rect x="0" y="980" width="${W}" height="14" fill="${C.magenta}" opacity="0.4"/>
  <animate attributeName="opacity" values="0;0;0.85;0;0;0;0;0.7;0;0" keyTimes="0;0.30;0.32;0.34;0.5;0.72;0.74;0.76;0.78;1" dur="5s" repeatCount="indefinite"/>
</g>

<rect width="${W}" height="${H}" fill="url(#vig)"/>
<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.05"/>
</svg>`;
}

/** 风格提示词：与这张卡一一对应，可直接复制给任何模型 */
export const CYBERPUNK_PROMPT = `【画法】2.5D 等距城市。每栋楼画三个面：顶面最亮（#141C33）、正面中间（#0A0F1E）、侧面最暗（#05070F）；楼与楼之间留 4–12px 缝隙，形成街区感。

【景深与视差】分三层：
- 远层：40–130px 高，模糊 5px，整体不透明度 0.34，横向慢移（18s 一个来回）
- 中层：130–330px 高，模糊 2px，不透明度 0.9，中速（13s）
- 近层：520–760px 高，模糊 9px，贴在画面左右两侧，快速（9s）
三层以不同速度横移是立体感的核心来源，比画细节有效得多。

【光】底色 #05060E 到 #150A24 的垂直渐变；地平线处一层品红辉光（#FF3DA6，30%）。
两束体积光从顶端斜插（模糊 22px，呼吸 6–7.5s）。楼顶霓虹条 + 侧面竖光，用 4px 模糊的辉光滤镜，颜色只用青 #3CE0FF 与品红 #FF3DA6。
街面：消失点在画面中线偏上，8 条透视竖线 + 12 条横向渐隐弧线；地面叠青到品的竖向反光渐变。

【HUD】左上一块斜切角面板（切角 32px），三行数据条宽度周期变化；四角 L 形刻度框；右上虚线圆环 8s 转一圈 + 一条 3s 的绿色扫描线；底部一条 5s 走满的进度条。全部 1–2px 描边、45%–90% 透明。

【故障】只在整段 30% 与 75% 处各闪一次：两条横向色带（青/品红）+ 标题做 3px 的 RGB 分离。持续故障会让人看不清，必须短促。

【氛围】0.05 不透明度的胶片颗粒；四周暗角 88%；扫描带 5s 从顶到底扫一次。

【禁止】人物、圆头小人、写实照片、彩虹渐变、超过三种高饱和色。`;
