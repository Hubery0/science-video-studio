/**
 * 风格画廊的数据层。
 *
 * 核心约束（这是这张卡能不能信的前提）：
 *   卡片上的画面 = 用该风格包真实渲染出的静帧；
 *   卡片上的提示词 = 从同一个风格包推导出的文字。
 * 两者同源，所以"看到的效果"和"复制出去的提示词"不会打架。
 *
 * 所有卡片共用同一段样片内容，只换风格包 —— 差异全部来自风格本身。
 */
import {getStylePack} from '../styles/packs.mjs';
import {stylePromptCard} from './promptcard.mjs';
import {cyberpunkSvg} from './art-cyberpunk.mjs';
import {inkSvg} from './art-ink.mjs';
import {pixelSvg} from './art-pixel.mjs';
import {woodcutSvg, risographSvg} from './art-print.mjs';
import {animeSvg} from './art-anime.mjs';
import {claySvg, atelierSvg, duskSvg} from './art-scenes.mjs';

/** 样片内容：故意选一段有标题、有描述、有要点、需要画面的话，能同时压测四种版式。 */
export const SAMPLE = {
  eyebrow: '风格样张',
  heading: '同一段话，不同的画面语言',
  emphasis: '画面语言',
  description: '内容不变，只换风格包，差异全部来自排版、材质与光的处理。',
  keyPoints: ['版式决定第一印象', '材质决定质感', '光决定情绪'],
  caveat: '本图由渲染器实时生成，与该风格提示词一一对应。',
  sourceIds: ['sample'],
  source: {id: 'sample', title: 'Style gallery sample', url: 'https://example.com/sample', supports: '样张占位来源，仅用于渲染示意。'},
  narration: '这是一段用于样张的旁白，只为了满足规格校验。',
};

/**
 * 样片画面：按**美术风格**换画法，而不是只换颜色。
 *   cyberpunk/neon → 霓虹城市 + 雨丝
 *   anime/manga    → 漫画放射线 + 粗描边角色
 *   cartoon/cute   → 大块平涂 + 粗描边
 *   chinese/ink    → 山雾月 + 印章式构图
 *   pixel/retro    → 城市剪影 + 网格
 *   print/riso     → 网点 + 粗描边
 *   其他           → 山水地平线
 */
export function sampleVisual(pack) {
  const p = pack.palette;
  const tags = pack.tags;
  const has = (...names) => names.some(name => tags.includes(name));
  const dark = ['#0B0A08', '#0D0C0B', '#0A1218', '#05060E', '#05070F', '#12100e', '#101010', '#0a0a0a', '#1A1917'].includes(p.background);

  if (has('cyberpunk', 'neon', 'tech')) {
    // 三层城市 + 不同视差：远层低矮发灰、中层正常、近层高大贴边，纵深感靠这个
    return {
      type: 'illustration',
      layers: [
        {kind: 'city', y: 0.70, buildings: 16, color: '#0A1020', accent: '#2B6C8A', glow: 0.7, wet: false, parallax: 0.12, opacity: 0.5},
        {kind: 'shaft', from: [0.16, 0.0], to: [0.24, 0.86], spread: 0.24, color: p.accent, opacity: 0.2},
        {kind: 'city', y: 0.84, buildings: 15, color: '#070B16', accent: p.accent, glow: 1, wet: true, parallax: 0.42, opacity: 0.96},
        {kind: 'shaft', from: [0.86, 0.0], to: [0.78, 0.9], spread: 0.18, color: p.secondary, opacity: 0.18},
        {kind: 'city', y: 0.99, buildings: 9, color: '#04060E', accent: p.secondary, glow: 1, wet: false, parallax: 1.1, opacity: 1},
        {kind: 'particles', count: 48, color: p.accent, size: 0.18, speed: 2.2, opacity: 0.36},
      ],
    };
  }

  if (has('chinese', 'classical', 'ink')) {
    return {
      type: 'illustration',
      layers: [
        {kind: 'mist', y: 0.56, thickness: 0.16, color: dark ? p.secondary : '#ffffff', opacity: 0.5},
        {kind: 'mountain', x: 0.32, y: 0.72, width: 1.1, height: 0.18, peaks: 5, color: p.muted, opacity: 0.45, blur: 3},
        {kind: 'mountain', x: 0.68, y: 0.78, width: 1.2, height: 0.22, peaks: 4, color: p.foreground, opacity: 0.55, blur: 0.8},
        {kind: 'sphere', x: 0.76, y: 0.2, r: 0.09, color: dark ? p.foreground : '#efe9dc', rim: p.muted},
        {kind: 'particles', count: 18, color: p.foreground, size: 0.22, speed: 0.15, opacity: 0.3},
      ],
    };
  }

  if (has('cartoon', 'cute', 'clay', 'rounded')) {
    return {
      type: 'illustration',
      layers: [
        {kind: 'ground', y: 0.72, color: p.secondary, opacity: 0.45},
        {kind: 'mountain', x: 0.28, y: 0.76, width: 0.9, height: 0.14, peaks: 3, color: p.secondary, opacity: 0.75, blur: 0},
        {kind: 'mountain', x: 0.72, y: 0.8, width: 1.0, height: 0.12, peaks: 2, color: p.muted, opacity: 0.6, blur: 0},
        {kind: 'sphere', x: 0.66, y: 0.26, r: 0.12, color: p.accent, rim: p.foreground},
        {kind: 'particles', count: 22, color: p.accent, size: 0.3, speed: 0.3, opacity: 0.45},
      ],
    };
  }

  if (has('pixel', 'retro')) {
    return {
      type: 'illustration',
      layers: [
        {kind: 'city', y: 0.84, buildings: 10, color: p.background, accent: p.accent, opacity: 1},
        {kind: 'sun', x: 0.5, y: 0.3, r: 0.12, color: p.accent, glow: 0.6},
        {kind: 'ground', y: 0.84, color: p.secondary, opacity: 0.5},
      ],
    };
  }

  if (has('print', 'risograph', 'woodcut', 'bold')) {
    return {
      type: 'illustration',
      layers: [
        {kind: 'ground', y: 0.78, color: p.secondary, opacity: 0.55},
        {kind: 'mountain', x: 0.34, y: 0.8, width: 1.2, height: 0.22, peaks: 4, color: p.foreground, opacity: 0.85, blur: 0},
        {kind: 'mountain', x: 0.7, y: 0.84, width: 1.1, height: 0.16, peaks: 3, color: p.accent, opacity: 0.8, blur: 0},
        {kind: 'sun', x: 0.5, y: 0.3, r: 0.13, color: p.accent, glow: 0.3},
        {kind: 'speedlines', x: 0.5, y: 0.42, count: 16, color: p.foreground, opacity: 0.16},
        {kind: 'particles', count: 20, color: p.foreground, size: 0.28, speed: 0.2, opacity: 0.3},
      ],
    };
  }

  // 默认：山水地平线（胶片、编辑、科技等）
  return {
    type: 'illustration',
    layers: [
      {kind: 'mist', y: 0.58, thickness: 0.14, color: dark ? p.secondary : p.muted, opacity: 0.32},
      {kind: 'mountain', x: 0.34, y: 0.74, width: 1.15, height: 0.2, peaks: 5, color: p.muted, opacity: 0.5, blur: 2.4},
      {kind: 'mountain', x: 0.72, y: 0.78, width: 1.1, height: 0.16, peaks: 4, color: p.foreground, opacity: 0.62, blur: 0.6},
      {kind: 'sun', x: 0.76, y: 0.24, r: 0.07, color: p.accent, glow: Math.max(0.4, pack.surface.glow)},
      {kind: 'shaft', from: [0.76, 0.26], to: [0.56, 0.82], spread: 0.34, color: p.accent, opacity: dark ? 0.3 : 0.16},
      {kind: 'particles', count: 24, color: p.accent, size: 0.24, speed: 0.4, opacity: 0.4},
    ],
  };
}

/**
 * 生成一个"只差风格包"的单镜头项目。
 * 时长固定 4 秒、无声、竖屏 —— 画廊只关心静止画面，不需要音频链路。
 */
export function sampleProject(packId, {fps = 30, seconds = 4} = {}) {
  const pack = getStylePack(packId);
  return {
    version: 1,
    id: `gallery-${packId}`,
    title: `${pack.label} 样张`,
    domain: '风格样张',
    audience: '选风格的你',
    style: {pack: packId, motion: pack.motion.tempo},
    width: 1080,
    height: 1920,
    fps,
    targetDurationSeconds: seconds,
    voice: {mode: 'none'},
    subtitles: {enabled: true, fontSize: 32},
    sources: [SAMPLE.source],
    scenes: [{
      id: 'sample',
      durationSeconds: seconds,
      eyebrow: SAMPLE.eyebrow,
      heading: SAMPLE.heading,
      emphasis: SAMPLE.emphasis,
      description: SAMPLE.description,
      keyPoints: [...SAMPLE.keyPoints],
      caveat: SAMPLE.caveat,
      sourceIds: [...SAMPLE.sourceIds],
      motion: 'reveal',
      anchor: pack.composition.archetype === 'vertical' || pack.composition.archetype === 'cinematic' ? 'overlay' : 'stack',
      direction: {role: 'scene', subject: '样张画面', action: '光源、山影与人物同时出现', takeaway: '同一段内容在不同风格下的样子'},
      narration: [{text: SAMPLE.narration, evidence: {kind: 'fact', sourceIds: [...SAMPLE.sourceIds]}}],
      visual: sampleVisual(pack),
    }],
  };
}

/**
 * 需要“5 秒动态 SVG”而不是静态图的风格。
 * 返回 null 表示该风格仍走渲染器出静帧。
 */
export function artSvgFor(id) {
  if (id === 'cyberpunk') return cyberpunkSvg();
  if (id === 'ink-wash') return inkSvg();
  if (id === 'pixel') return pixelSvg();
  if (id === 'woodcut') return woodcutSvg();
  if (id === 'risograph') return risographSvg();
  if (id === 'anime-cel') return animeSvg();
  if (id === 'clay') return claySvg();
  if (id === 'atelier') return atelierSvg();
  if (id === 'dusk-teal') return duskSvg();
  return null;
}

const escapeHtml = value => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** 生成画廊页面：卡片直接用渲染出的 PNG，提示词与 token 都来自同一个风格包。 */
export function galleryHtml(entries, {title = '风格卡库'} = {}) {
  const cards = entries.map(entry => {
    const pack = getStylePack(entry.id);
    const tokens = {
      background: pack.palette.background,
      foreground: pack.palette.foreground,
      muted: pack.palette.muted,
      accent: pack.palette.accent,
      secondary: pack.palette.secondary,
      archetype: pack.composition.archetype,
      anchor: pack.composition.anchor,
      density: pack.composition.density,
      glow: pack.surface.glow,
      grade: pack.surface.grade,
      tempo: pack.motion.tempo,
      entrance: pack.motion.entrance,
      transition: pack.transition.type,
    };
    const prompt = entry.prompt ?? stylePromptCard(entry.id);
    return `<article class="card" data-tags="${escapeHtml(pack.tags.join(' '))}" data-text="${escapeHtml([pack.id, pack.label, pack.tags.join(' '), pack.description].join(' '))}">
  <div class="thumb"><img loading="lazy" src="${escapeHtml(entry.image)}" alt="${escapeHtml(pack.label)}"></div>
  <div class="meta">
    <div class="name">${escapeHtml(pack.label)}</div>
    <div class="vibe">${escapeHtml(pack.description)}</div>
    <div class="tags">${pack.tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div>
    <div class="chipsrow">
      <span class="pill">${escapeHtml(pack.composition.archetype)}</span>
      <span class="pill">${escapeHtml(pack.motion.tempo)}</span>
      <span class="pill">${escapeHtml(pack.transition.type)}</span>
    </div>
  </div>
  <button class="open" data-id="${escapeHtml(pack.id)}">查看提示词与代码</button>
  <script type="application/json" class="prompt-data">${JSON.stringify({prompt, tokens, html: entry.html ?? null, image: entry.image}).replaceAll('</script>', '<\\/script>')}</script>
</article>`;
  }).join('\n');

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root{--bg:#0B0B0C;--panel:#141416;--line:#2A2A2E;--ink:#F3F1EC;--dim:#8B8A85;--accent:#D97757}
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:var(--bg);color:var(--ink);font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  header{position:sticky;top:0;z-index:9;background:rgba(11,11,12,.9);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);padding:16px 26px}
  .bar{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
  h1{font-size:15px;letter-spacing:4px;font-weight:600}
  h1 b{color:var(--accent)}
  .count{color:var(--dim);font-size:12px}
  input{flex:1;min-width:220px;background:var(--panel);border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:9px 13px;font-size:13px;outline:none}
  input:focus{border-color:var(--accent)}
  main{padding:22px 26px 80px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
  .card:hover{border-color:#4a4a50}
  .thumb{background:#000;aspect-ratio:9/16;overflow:hidden}
  .thumb img{width:100%;height:100%;object-fit:cover;display:block}
  .meta{padding:12px 14px 6px;flex:1}
  .name{font-size:14px;font-weight:600;letter-spacing:1px}
  .vibe{color:var(--dim);font-size:12px;margin-top:4px;line-height:1.5}
  .tags{display:flex;gap:6px;margin-top:9px;flex-wrap:wrap}
  .tag{font-size:10px;letter-spacing:1px;color:var(--dim);border:1px solid var(--line);border-radius:5px;padding:2px 7px}
  .chipsrow{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
  .pill{font-size:10px;color:#0B0B0C;background:var(--accent);border-radius:999px;padding:2px 8px;letter-spacing:1px}
  .open{margin:10px 14px 14px;background:transparent;border:1px solid var(--line);color:var(--ink);border-radius:9px;padding:8px;font-size:12px;cursor:pointer}
  .open:hover{border-color:var(--accent);color:var(--accent)}
  dialog{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:16px;padding:0;width:min(1100px,94vw);max-height:92vh;overflow:hidden}
  dialog::backdrop{background:rgba(0,0,0,.75)}
  .dlg{display:grid;grid-template-columns:minmax(300px,38%) 1fr;height:min(860px,88vh)}
  .prev{background:#000;overflow:auto;display:flex;justify-content:center;padding:16px}
  .prev img{width:100%;height:auto;align-self:flex-start;border-radius:8px}
  .detail{padding:26px;overflow:auto;position:relative}
  .detail h2{font-size:18px;letter-spacing:2px;margin-bottom:8px}
  .block{margin-top:16px}
  .block h3{font-size:11px;letter-spacing:3px;color:var(--accent);margin-bottom:7px}
  pre{background:#0E0E10;border:1px solid var(--line);border-radius:10px;padding:13px;font-size:12px;line-height:1.7;white-space:pre-wrap;word-break:break-word;font-family:"JetBrains Mono",Consolas,monospace;color:#CFCEC8;max-height:320px;overflow:auto}
  .row{display:flex;gap:8px;margin-top:9px;flex-wrap:wrap}
  button.act{background:var(--accent);color:#1a0f0a;border:0;border-radius:9px;padding:8px 15px;font-size:12.5px;font-weight:700;cursor:pointer}
  .close{position:absolute;top:10px;right:16px;background:transparent;border:0;color:var(--dim);font-size:26px;cursor:pointer}
  .empty{color:var(--dim);text-align:center;padding:60px 0}
</style></head>
<body>
<header><div class="bar">
  <h1>风格卡库 <b>RENDERED</b></h1>
  <span class="count" id="count"></span>
  <input id="q" type="search" placeholder="搜索：claude / 竖排 / 电影 / 网格 / 印刷 …">
</div></header>
<main><div class="grid" id="grid">
${cards}
</div><div class="empty" id="empty" hidden>没有匹配的风格</div></main>
<dialog id="dlg"><div class="dlg">
  <div class="prev"><img id="d-img" alt=""></div>
  <div class="detail">
    <button class="close" id="close">×</button>
    <h2 id="d-name"></h2>
    <div class="block"><h3>提示词 PROMPT（与左侧画面同源）</h3><pre id="d-prompt"></pre>
      <div class="row"><button class="act" data-copy="prompt">复制提示词</button></div></div>
    <div class="block"><h3>设计 TOKEN</h3><pre id="d-tokens"></pre>
      <div class="row"><button class="act" data-copy="tokens">复制 JSON</button></div></div>
  </div>
</div></dialog>
<script>
(function(){
  var cards=[].slice.call(document.querySelectorAll('.card'));
  var dlg=document.getElementById('dlg'), current=null;
  var count=document.getElementById('count'), empty=document.getElementById('empty'), q=document.getElementById('q');
  function update(){
    var needle=(q.value||'').trim().toLowerCase(), shown=0;
    cards.forEach(function(card){
      var hit=!needle||(card.dataset.text||'').toLowerCase().indexOf(needle)>=0;
      card.hidden=!hit; if(hit)shown++;
    });
    count.textContent=shown+' / '+cards.length;
    empty.hidden=shown>0;
  }
  q.addEventListener('input',update);
  cards.forEach(function(card){
    card.querySelector('.open').addEventListener('click',function(){
      current=JSON.parse(card.querySelector('.prompt-data').textContent);
      document.getElementById('d-name').textContent=card.querySelector('.name').textContent;
      document.getElementById('d-img').src=current.image;
      document.getElementById('d-prompt').textContent=current.prompt;
      document.getElementById('d-tokens').textContent=JSON.stringify(current.tokens,null,2);
      dlg.showModal();
    });
  });
  document.getElementById('close').addEventListener('click',function(){dlg.close();});
  function copy(text){
    if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(text).then(function(){return true;},function(){return fallback(text);});
    return Promise.resolve(fallback(text));
  }
  function fallback(text){
    var a=document.createElement('textarea');a.value=text;a.style.position='fixed';a.style.opacity='0';
    document.body.appendChild(a);a.select();
    var ok=false;try{ok=document.execCommand('copy');}catch(e){ok=false;}
    a.remove();return ok;
  }
  [].slice.call(document.querySelectorAll('[data-copy]')).forEach(function(btn){
    btn.addEventListener('click',function(){
      if(!current)return;
      var kind=btn.dataset.copy;
      var text=kind==='prompt'?current.prompt:JSON.stringify(current.tokens,null,2);
      copy(text).then(function(ok){
        var label=btn.textContent;btn.textContent=ok?'已复制 ✓':'复制失败';
        setTimeout(function(){btn.textContent=label;},1400);
      });
    });
  });
  update();
})();
</script>
</body></html>`;
}
