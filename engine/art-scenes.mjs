/**
 * 三张场景卡的动态 SVG：黏土定格 / Claude 暖白 / 电影青橙
 *
 * 共同遵守（来自 style-cards.md）：
 *   - 文字默认可见，不用 begin+freeze 入场
 *   - 动画一律 repeatCount="indefinite"
 *   - 卡内不放人物
 */

const W = 1080;
const H = 1920;

/* ───────────────── 黏土定格 ───────────────── */

const CLAY = {
  paper: '#F3E7D8',
  paperDeep: '#E4D2BC',
  body: '#E4894F',
  bodyLight: '#F4A96F',
  bodyDark: '#B86434',
  green: '#7FA86B',
  greenLight: '#9CC489',
  white: '#FFF9F0',
  ink: '#4A3527',
};

/** 黏土球：径向受光 + 底部接地阴影 + 拇指压痕 */
function clayBall({cx, cy, r, light, base, dark, dimples = 3}) {
  const id = `clay-${Math.round(cx)}-${Math.round(cy)}`;
  return `<g>
    <defs>
      <radialGradient id="${id}" cx="36%" cy="30%" r="78%">
        <stop offset="0%" stop-color="${light}"/>
        <stop offset="58%" stop-color="${base}"/>
        <stop offset="100%" stop-color="${dark}"/>
      </radialGradient>
    </defs>
    <ellipse cx="${cx}" cy="${cy + r * 0.92}" rx="${r * 0.82}" ry="${r * 0.22}" fill="${CLAY.paperDeep}" opacity="0.55"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/>
    ${[...Array(dimples)].map((_, i) => {
      const a = (i / dimples) * Math.PI * 2 + 0.6;
      const dx = cx + Math.cos(a) * r * 0.42;
      const dy = cy + Math.sin(a) * r * 0.42;
      return `<circle cx="${dx.toFixed(0)}" cy="${dy.toFixed(0)}" r="${(r * 0.09).toFixed(0)}" fill="${dark}" opacity="0.28"/>`;
    }).join('')}
    <ellipse cx="${cx - r * 0.3}" cy="${cy - r * 0.36}" rx="${r * 0.24}" ry="${r * 0.16}" fill="${CLAY.white}" opacity="0.55" transform="rotate(-24 ${cx - r * 0.3} ${cy - r * 0.36})"/>
  </g>`;
}

export function claySvg({width = W, height = H} = {}) {
  // 定格动画的"抖动"：整场每 0.12s 抖 1px；另做 A/B 两版轻微缩放，形成"手捏"呼吸
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">
<defs>
  <filter id="soft"><feGaussianBlur stdDeviation="2.5"/></filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
</defs>

<rect width="${W}" height="${H}" fill="${CLAY.paper}"/>
<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.06"/>
<ellipse cx="540" cy="300" rx="700" ry="420" fill="${CLAY.white}" opacity="0.5" filter="url(#soft)"/>

<g>
  <animateTransform attributeName="transform" type="translate" values="0 0;1 -1;0 0;-1 1;0 0" dur="0.36s" calcMode="discrete" keyTimes="0;0.25;0.5;0.75;1" repeatCount="indefinite"/>

  <!-- 地面：一条压扁的黏土带 -->
  <ellipse cx="540" cy="1620" rx="620" ry="150" fill="${CLAY.paperDeep}"/>
  <ellipse cx="540" cy="1600" rx="560" ry="110" fill="${CLAY.green}" opacity="0.85"/>

  <!-- 场景：三个球 + 一棵黏土树（无人物） -->
  ${clayBall({cx: 300, cy: 1420, r: 150, light: CLAY.greenLight, base: CLAY.green, dark: '#4F7A42', dimples: 4})}
  ${clayBall({cx: 760, cy: 1360, r: 200, light: CLAY.bodyLight, base: CLAY.body, dark: CLAY.bodyDark, dimples: 5})}
  ${clayBall({cx: 540, cy: 1080, r: 120, light: CLAY.white, base: '#F2E4CF', dark: CLAY.paperDeep, dimples: 2})}

  <!-- 小树：柱 + 球 -->
  <rect x="520" y="1180" width="26" height="120" rx="12" fill="${CLAY.bodyDark}"/>
  ${clayBall({cx: 532, cy: 1150, r: 92, light: CLAY.greenLight, base: CLAY.green, dark: '#4F7A42', dimples: 3})}

  <!-- 太阳：黏土圆片 -->
  ${clayBall({cx: 850, cy: 420, r: 130, light: '#FFE7A8', base: '#FFCE6B', dark: '#E0A03F', dimples: 3})}
</g>

<!-- 标题：压在左下，深棕 -->
<g font-family="'Noto Serif SC',Songti SC,serif" fill="${CLAY.ink}">
  <text x="86" y="300" font-size="150" font-weight="900" letter-spacing="8">黏土</text>
  <text x="90" y="380" font-family="'Helvetica Neue',Arial,sans-serif" font-size="36" font-weight="700" letter-spacing="10" fill="${CLAY.bodyDark}">CLAY STOP-MOTION</text>
</g>

<!-- 定格帧号：右下角闪烁，暗示逐格拍摄 -->
<g font-family="'Helvetica Neue',Arial,sans-serif">
  <text x="${W - 250}" y="${H - 120}" font-size="34" font-weight="700" fill="${CLAY.ink}" opacity="0.55" letter-spacing="4">FRAME</text>
  <text x="${W - 250}" y="${H - 70}" font-size="52" font-weight="800" fill="${CLAY.bodyDark}" letter-spacing="2">
    <animate attributeName="textContent" values="012;013;014;015;016;017" dur="0.72s" calcMode="discrete" repeatCount="indefinite"/>
    <tspan>012</tspan>
  </text>
</g>
</svg>`;
}

/* ───────────────── Claude 暖白 ───────────────── */

const ATL = {
  paper: '#FAF9F5',
  ink: '#141413',
  muted: '#5E5D59',
  accent: '#D97757',
  line: '#E8E6DC',
};

export function atelierSvg({width = W, height = H} = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${ATL.paper}"/>

<!-- 顶部细线：每隔 4s 重画一次 -->
<rect x="88" y="150" width="904" height="1.5" fill="${ATL.line}">
  <animate attributeName="width" values="904;904;0;904" dur="4s" calcMode="discrete" keyTimes="0;0.7;0.7001;1" repeatCount="indefinite"/>
</rect>

<text x="88" y="222" font-family="'Helvetica Neue',Arial,sans-serif" font-size="24" letter-spacing="10" fill="${ATL.accent}">EDITORIAL</text>

<!-- 主标题：衬线，三行，逐行"打字"由遮罩扫出 -->
<g font-family="'Noto Serif SC','Songti SC',Georgia,serif" font-size="104" font-weight="600" fill="${ATL.ink}" letter-spacing="2">
  <text x="88" y="400">好的画面</text>
  <text x="88" y="520">不是加更多</text>
  <text x="88" y="640" fill="${ATL.accent}">是让剩下的站住</text>
</g>
<g>
  <rect x="80" y="300" width="0" height="360" fill="${ATL.paper}">
    <animate attributeName="width" values="0;920;920;0" dur="4s" calcMode="discrete" keyTimes="0;0.45;0.7001;1" repeatCount="indefinite"/>
  </rect>
</g>

<!-- 珊瑚色下划线：缓慢扫过 -->
<rect x="88" y="690" width="240" height="6" fill="${ATL.accent}">
  <animate attributeName="width" values="180;420;180" dur="3s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
</rect>

<!-- 白卡片：留白为主，只有一个数字 -->
<g>
  <rect x="88" y="820" width="904" height="520" rx="16" fill="#FFFFFF" stroke="${ATL.line}" stroke-width="1.5"/>
  <text x="140" y="1080" font-family="'Noto Serif SC','Songti SC',serif" font-size="200" fill="${ATL.ink}" font-weight="600">3<tspan fill="${ATL.accent}">×</tspan></text>
  <text x="146" y="1180" font-family="'Helvetica Neue',Arial,sans-serif" font-size="26" letter-spacing="6" fill="${ATL.muted}">前期想清楚的时间投入</text>
  <text x="146" y="1226" font-family="'Helvetica Neue',Arial,sans-serif" font-size="26" letter-spacing="6" fill="${ATL.muted}">换来的是一天少返工两次</text>
  <rect x="140" y="880" width="64" height="4" fill="${ATL.accent}"/>
</g>

<!-- 底部信息条 -->
<g font-family="'Helvetica Neue',Arial,sans-serif" font-size="20" letter-spacing="4" fill="${ATL.muted}">
  <text x="88" y="${H - 150}">WARM IVORY · SERIF HEADLINE · ONE ACCENT</text>
  <text x="88" y="${H - 108}">CLAUDE-STYLE EDITORIAL</text>
</g>

<!-- 一个缓慢呼吸的小圆点，给静态版式一点活气 -->
<circle cx="${W - 120}" cy="${H - 128}" r="10" fill="${ATL.accent}">
  <animate attributeName="r" values="8;12;8" dur="2.4s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
</circle>
</svg>`;
}

/* ───────────────── 电影青橙 ───────────────── */

const DUSK = {
  skyTop: '#04070D',
  skyMid: '#0A1218',
  horizon: '#2A3A44',
  warm: '#E8A65C',
  warmSoft: '#FFD08A',
  cool: '#3E7C8C',
  ink: '#050A0E',
  cream: '#EFE7D6',
};

export function duskSvg({width = W, height = H} = {}) {
  const motors = [...Array(26)].map((_, i) => {
    const x = 60 + ((i * 137) % 960);
    const delay = ((i * 0.37) % 5).toFixed(2);
    return `<rect x="${x}" y="${1200 - (i % 7) * 60}" width="4" height="4" fill="${DUSK.warmSoft}" opacity="0">
      <animate attributeName="opacity" values="0;0.7;0" dur="5s" begin="${delay}s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
      <animate attributeName="y" values="${1200 - (i % 7) * 60};${1000 - (i % 7) * 60}" dur="5s" begin="${delay}s" calcMode="discrete" keyTimes="0;1" repeatCount="indefinite"/>
    </rect>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="duskSky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${DUSK.skyTop}"/>
    <stop offset="42%" stop-color="${DUSK.skyMid}"/>
    <stop offset="62%" stop-color="${DUSK.horizon}"/>
    <stop offset="100%" stop-color="#0B1016"/>
  </linearGradient>
  <linearGradient id="shaft" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${DUSK.warm}" stop-opacity="0.55"/>
    <stop offset="55%" stop-color="${DUSK.warm}" stop-opacity="0.16"/>
    <stop offset="100%" stop-color="${DUSK.warm}" stop-opacity="0"/>
  </linearGradient>
  <radialGradient id="horizonGlow" cx="72%" cy="58%" r="55%">
    <stop offset="0%" stop-color="${DUSK.warm}" stop-opacity="0.5"/>
    <stop offset="60%" stop-color="${DUSK.warm}" stop-opacity="0.08"/>
    <stop offset="100%" stop-color="${DUSK.skyMid}" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="vig" cx="50%" cy="48%" r="72%">
    <stop offset="52%" stop-color="#000" stop-opacity="0"/>
    <stop offset="100%" stop-color="#000" stop-opacity="0.85"/>
  </radialGradient>
  <filter id="mist"><feGaussianBlur stdDeviation="26"/></filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
</defs>

<rect width="${W}" height="${H}" fill="url(#duskSky)"/>
<rect width="${W}" height="${H}" fill="url(#horizonGlow)"/>

<!-- 体积光：从右上斜插，呼吸 -->
<g opacity="0.75">
  <polygon points="760,0 980,0 700,1500 380,1500" fill="url(#shaft)" filter="url(#mist)">
    <animate attributeName="opacity" values="0.55;0.9;0.55" dur="7s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
  </polygon>
</g>

<!-- 两道山影：远虚近实 -->
<g opacity="0.55" filter="url(#mist)">
  <path d="M-40,1240 L180,1120 L360,1230 L560,1090 L760,1220 L980,1110 L1120,1230 L1120,1600 L-40,1600 Z" fill="${DUSK.cool}"/>
</g>
<path d="M-40,1330 L160,1210 L340,1320 L540,1190 L780,1320 L1000,1200 L1120,1300 L1120,1600 L-40,1600 Z" fill="${DUSK.ink}"/>

<!-- 城市剪影：两排楼，只有窗光是暖的 -->
<g>
  ${[...Array(16)].map((_, i) => {
    const bw = 42 + ((i * 37) % 46);
    const bh = 90 + ((i * 91) % 220);
    const x = -20 + i * 68;
    return `<rect x="${x}" y="${1330 - bh}" width="${bw}" height="${bh}" fill="${DUSK.ink}"/>
      ${[...Array(3)].map((_, k) => `<rect x="${x + 8 + (k % 2) * 16}" y="${1338 - bh + k * 26}" width="8" height="6" fill="${DUSK.warmSoft}" opacity="0.55">
        <animate attributeName="opacity" values="0.1;0.75;0.1" dur="${(2 + (k + i) % 4).toFixed(1)}s" calcMode="discrete" keyTimes="0;0.5;1" repeatCount="indefinite"/>
      </rect>`).join('')}`;
  }).join('')}
</g>

<!-- 地面湿反光 -->
<rect x="0" y="1330" width="${W}" height="${H - 1330}" fill="${DUSK.skyMid}"/>
${[...Array(9)].map((_, i) => `<rect x="${70 + i * 112}" y="1345" width="6" height="${60 + (i % 4) * 40}" fill="${DUSK.warmSoft}" opacity="${(0.1 + (i % 3) * 0.05).toFixed(2)}"/>`).join('')}

<!-- 浮尘：整格步进上浮 -->
${motors}

<!-- 字幕带压光 + 标题 -->
<rect x="0" y="1180" width="${W}" height="480" fill="${DUSK.skyMid}" opacity="0.55"/>
<g font-family="'Noto Sans SC','Helvetica Neue',Arial,sans-serif">
  <text x="86" y="1440" font-size="22" letter-spacing="14" fill="${DUSK.warm}">DUSK / CINEMATIC</text>
  <text x="86" y="1530" font-size="82" font-weight="700" fill="${DUSK.cream}" letter-spacing="3">光穿过雾的时候</text>
  <text x="86" y="1610" font-size="34" fill="${DUSK.cream}" opacity="0.72" letter-spacing="4">一切都慢了下来</text>
</g>

<rect width="${W}" height="${H}" fill="url(#vig)"/>
<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.07"/>
</svg>`;
}

export const CLAY_PROMPT = `【工艺】黏土定格：形体是揉出来的，不是画出来的。
每个物体 = 径向受光球（高光在左上 36%/30%）+ 底部接地椭圆阴影 + 2–5 个拇指压痕 + 一道高光。

【配色】纸 #F3E7D8、黏土橙 #E4894F/#F4A96F/#B86434、草绿 #7FA86B/#9CC489、白 #FFF9F0、墨 #4A3527。

【定格感】整场每 0.36s 抖 1px（calcMode=discrete）；不要做平滑位移，定格动画就是一格一格的。

【元素】地面压扁黏土带、三个球、一棵柱 + 球的树、太阳黏土圆片、右下角 FRAME 计数闪烁。

【禁止】硬边、纯黑、锐利阴影、照片。`;

export const ATELIER_PROMPT = `【工艺】编辑式高级感：几乎不动，靠字号跨度与留白说话。

【配色】纸 #FAF9F5、墨 #141413、次级 #5E5D59、珊瑚 #D97757（面积 < 5%）、分隔线 #E8E6DC。

【版式】上边距 150；kicker 24px 字距 10；主标题衬线 104px 行高 1.15 三行，
最后一行用珊瑚色；正文 26px 字距 6；白卡片圆角 16 + 1px 描边 + 极浅阴影。

【动效】只有三处：顶部细线每 4s 重画一次、珊瑚下划线在 180–420 宽之间跳、
右下小圆点 2.4s 呼吸。其余全部静止。

【禁止】渐变、发光、图标、超过两种字体、超过一个强调色。`;

export const DUSK_PROMPT = `【工艺】电影镜头：暗场 + 单一光源 + 体积光 + 湿地面反光。

【配色】天 #04070D→#0A1218→#2A3A44；暖光 #E8A65C/#FFD08A；冷影 #3E7C8C；剪影 #050A0E；字 #EFE7D6。

【光】一束锥形光从右上斜插（渐变 + 26px 模糊 + 7s 呼吸）；地平线一层暖色径向辉光。

【构图】远山虚（模糊 26）、近山实、两排城市剪影只有窗光是暖的；地面一条湿反光带 9 道竖光斑。

【字】压在下三分之一：kicker 22px 字距 14、主句 82px、副句 34px 透明度 0.72。

【氛围】浮尘 26 颗整格上浮；暗角 0.85；胶片颗粒 0.07。

【禁止】彩色渐变滥用、图标、硬边白字块、超过三种光色。`;
