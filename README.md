# 科学视频工坊 · Science Video Studio

用代码生成竖屏讲解视频：**风格卡库 + 运镜词库 + 3D 素材 + 音效混音**。

> **这是个给 AI 用的技能。** 你不需要记命令，只要说想要什么：
> 「做一条 40 秒的赛博朋克视频，讲清楚短视频前三秒为什么重要」
> AI 会自动检索本项目的风格/运镜/素材，问你三个关键问题，然后出静帧给你确认，最后出片。
> 人只负责回答问题和看结果；命令由 AI 执行。

为抖音/竖屏短视频设计（1080×1920），也支持横屏。所有画面由代码绘制或 Blender 程序化渲染，不依赖任何素材网站。

---

## 它解决什么问题

做知识类短视频，最难的不是写文案，而是**把一段话变成有风格的画面**。这个工具把这件事拆成三层：

| 层 | 作用 | 在哪 |
|---|---|---|
| 版式 | 文字和画面的空间关系 | `styles/packs.mjs` 的 `composition.archetype` |
| 画法 | 形体怎么被画出来 | `engine/art-*.mjs`、`engine/illustration.mjs` |
| 质感 | 刻线 / 网点 / 飞白 / 点阵 / 平涂 | 各画法自带的工艺 |

换风格 = 换画法，不是换配色。判断标准：**把配色换成灰度，还能一眼分清，才算成立。**

---

## 快速开始

```sh
npm install
node engine/cli.mjs setup --install     # 装环境（自动下载 Blender 到 .tools/）

# 环境自检（Blender、语音模型、字体、目录）
node engine/cli.mjs doctor

# 渲染一个示例（海盗分金币，9 个镜头，带配音与配乐）
node engine/cli.mjs render examples/pirates.json --quality preview --output output/demo

# 只出静帧，快速看构图
node engine/cli.mjs render examples/pirates.json --stills-only --output output/stills
```

产出的 mp4 在 `output/demo/<时间戳>/`，同目录还有 `delivery.json`（时长、帧数、响度、检查项）。

---

## 给 AI 的三件入口

| 你要做的 | AI 会执行的 |
|---|---|
| 问"有什么风格" | `node engine/cli.mjs catalog --filter 赛博` |
| 说"我想做…" | 检索 → 提三个问题 → `make` 生成骨架 → 填文案 → 出静帧确认 |
| 说"看看某风格长什么样" | 打开 `gallery/index.html` |

完整剧本在 `skills/create-science-video/references/agent-playbook.md`。

## 一条命令装环境

```sh
node engine/cli.mjs setup              # 体检：Node / Blender / 语音模型 / Python
node engine/cli.mjs setup --install    # 自动下载缺失项（Blender 便携版）
```

Blender 会被解压到 `.tools/`，项目自动识别；装好后 `setup` 会报 `ready: true`。
语音模型与 Python 依赖仍走各自流程，`setup` 会告诉你缺什么。

## 用自然语言生成骨架

```sh
node engine/cli.mjs make "做一条 40 秒的赛博朋克视频，讲清楚短视频前三秒为什么重要"
```

它会解析出**时长 / 风格 / 叙事模式 / 主题**，并按模式的段落结构生成项目 JSON：

```json
{"plan": {"seconds": 40, "style": "cyberpunk", "mode": "deconstruct", "topic": "短视频前三秒为什么重要"},
 "scenes": 7, "seconds": 42}
```

每个镜头自带**运镜描述**（冲击入画 / 缓慢推近 / 缓慢拉远…），文案是占位句。
把占位文案换成真实内容，就能直接 `validate` + `render`。

## 九项能力

### 1. 风格卡库（9 张动态 SVG）

双击 `gallery/index.html`。每张卡是**渲染器真跑出来的画面**，提示词与画法同源。

```sh
node engine/cli.mjs gallery --styles cyberpunk --output gallery   # 新增/更新一张（增量合并）
node engine/cli.mjs gallery --all --output gallery                 # 全部重渲
```

| 卡 | 工艺 |
|---|---|
| 水墨留白 | 置换飞白 + 四阶墨 + 雾带留白 |
| 木刻版画 | 刻线密度代替灰度 + 纸张白边 |
| 丝网印刷 | 双油墨 multiply + 套印错位 + 网点 |
| 像素游戏 | 5×5 点阵自绘字 + 全离散帧 |
| 赛博朋克 | 2.5D 箱体 + bloom + 三层视差 |
| 动漫赛璐璐 | 平涂 + 硬边阴影 + 描边逆光 |
| 黏土定格 | 径向受光球 + 逐格抖动 |
| Claude 暖白 | 衬线大字 + 单一强调色 |
| 电影青橙 | 锥形体积光 + 剪影 + 湿地反光 |

### 2. 运镜词库（18 条）

双击 `motion/index.html`。术语 → 何时用 → 参数区间 → 可直接复制的专业描述，配循环动画演示。

页面上方是**镜头生成器**：选景别 × 运镜 × 速度 × 时长 × 转场 × 风格，产出三行描述 + 镜头 JSON + Remotion 片段。

```sh
node engine/cli.mjs motion --move push-in --style ink-wash --size 中景 --duration 4
node engine/cli.mjs motion --list
```

### 3. 运镜真的会执行

项目里写 `direction.action`，中文动词会被解析成镜头运动：

| 中文 | 镜头 |
|---|---|
| 推近 / 变焦 | push-in |
| 拉远 | push-out |
| 横摇 / 甩 | pan-right |
| 纵摇 | tilt-down |
| 升降 | crane-up |
| 环绕 | orbit |
| 冲击 | crash-in |
| 定格 / 固定机位 | none |

### 4. 3D 素材（Blender 程序化）

```sh
blender -b -P blender/plates.py -- --preset wire-tunnel --out motion3d/plates/wire-tunnel.mp4 --frames 48 --res 1080
blender -b -P blender/plates.py -- --preset orbit-rings --out check.png --res 540 --still --frame 10
```

三个预设：`orbit-rings`（轨道环）、`dust-field`（尘埃场）、`wire-tunnel`（线框隧道）。
不依赖任何外部模型或贴图，改参数就能变体。

### 5. 素材当背景

```json
"visual": {"type": "media", "asset": "assets/wire-tunnel.mp4"}
```

配 `archetype: cinematic`（如 `dusk-teal` 风格包），视频满幅铺底，文字压在下三分之一，并自动叠一条压光带保证可读。

### 6. 转场音效（程序化）

```sh
node engine/cli.mjs sfx        # 生成 whoosh / hit / riser / tick 到 assets/sfx/
```

### 7. 音效自动混音

不用配置。混音阶段按镜头语义自动配音效，并走同一条 LUFS 归一化（−16 LUFS）：

| 镜头语义 | 音效 |
|---|---|
| 冲击 / 定格 | hit |
| 甩镜 / 划像 | whoosh |
| 推近 / 揭示 | riser |
| 首镜 | riser 起势 |
| 其他 | 不加 |

增益统一为负（−18 ~ −24 dB），不会盖过旁白。

### 8. 讲解结构与审校

- 叙事模式（`engine/modes.mjs`）：`deconstruct` / `essay` / `nocturne` / `fable` 等，每种有自己的段落角色预算
- `audit`：来源引用、断言与来源是否匹配、镜头时长
- `review`：结构缺口、风格与模式冲突、需要人工复核的项

### 9. 音频链路

本地神经 TTS（sherpa-onnx，melo-zh / Kokoro），程序化 BGM，响度归一 + 闪避。

```sh
node engine/cli.mjs voices          # 可用音色
node engine/cli.mjs produce examples/pirates-production.json   # 生成旁白与规格
```

---

## 目录结构

```
engine/          核心：CLI、schema、审校、混音、画法生成器（art-*.mjs）
styles/          48 个风格包 + 提示词卡
video/           Remotion 渲染层：版式、图元、特效、字幕
skills/          给 AI 用的技能文档（SKILL.md + references/）
gallery/         风格卡库（动态 SVG + 页面）
motion/          运镜词库（页面 + 数据）
motion3d/        3D 素材库（Blender 预设产物 + 页面）
blender/         程序化场景脚本
examples/        可直接跑的项目 JSON 与生产配方
tests/           268 项测试（node --test）
```

---

## 写一条新片子

```jsonc
{
  "id": "my-video",
  "mode": "essay",
  "style": {"pack": "dusk-teal", "motion": "calm"},
  "width": 1080, "height": 1920, "fps": 30,
  "targetDurationSeconds": 45,
  "scenes": [{
    "id": "opening",
    "durationSeconds": 5,
    "eyebrow": "开场",
    "heading": "光穿过雾的时候",
    "visual": {"type": "media", "asset": "assets/wire-tunnel.mp4"},
    "direction": {
      "role": "drift",
      "subject": "隧道",
      "action": "冲击入画，接缓慢推近",
      "takeaway": "先把观众拉进来"
    },
    "narration": [{"text": "有些画面，先让你停下来，再让你想。", "evidence": {"kind": "transition", "sourceIds": []}}]
  }]
}
```

```sh
node engine/cli.mjs validate my-video.json
node engine/cli.mjs audit my-video.json
node engine/cli.mjs render my-video.json --quality final --output output/my-video
```

---

## 测试

```sh
npm test        # 268 项
npx tsc --noEmit
```

---

## 设计原则（来自 9 张卡的实操）

1. **换风格 = 换画法**，不是换配色
2. **卡片里不放人物**，人物单独建库
3. **文字默认可见**，不要用 `begin` + `fill="freeze"` 做入场（无头渲染会整段丢字）
4. **工艺 > 滤镜**：质感靠刻线密度、套印错位、点阵、平涂，不是高斯模糊
5. **一个镜头只做一件事**：要么动，要么不动

完整手册见 `skills/create-science-video/references/style-cards.md`。

---

## 已知短板

- 音效位置只在镜头起点，还没压在切点上
- 没有按旁白能量自动闪避音效
- `cameraKindFor` 有两份实现（TSX 里手写匹配 + 引擎映射表）
- 3D 渲染无景深与运动模糊，24 采样放大到 1080 有噪点
- 风格卡 SVG 与视频渲染器仍是两套代码，视觉接近但不同源

---
