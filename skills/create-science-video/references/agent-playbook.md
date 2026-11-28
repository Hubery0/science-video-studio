# Agent 剧本：用户说"我想做一条视频"之后

> 这份文档是给 AI 用的操作剧本，不是给人看的命令手册。
> **人只需要说想做什么；命令由 AI 执行。**

## 0. 一句话原则

用户说"做一条赛博朋克风格的、讲短视频前三秒的视频"时，你不要问"你想用什么命令"，
也不要直接开始写 JSON。**先检索、再提问、再落盘、最后给出静帧让用户确认。**

## 1. 检索（先看有什么，别凭空想）

```sh
node engine/cli.mjs catalog --filter 赛博
```

拿到的是扁平 JSON，字段含义：

| 字段 | 用来决定 |
|---|---|
| `styles[].archetype` | 版式（editorial/vertical/poster/cinematic） |
| `styles[].layoutHint` | 这个版式长什么样 |
| `styles[].useWhen` | 适不适合当前题材 |
| `moves[].say` | 可直接粘进 `direction.action` 的中文句子 |
| `plates[]` | 现成的 3D 背景板（配 cinematic 版式） |
| `sfx[]` | 已有音效种类 |
| `examples[]` | 可参考的成品项目 |

检索结果为空时，改用 `catalog`（不带 filter）看全量，或者直接问用户想要什么感觉。

## 2. 提问（一次问完，不要挤牙膏）

用户已经说了风格和题材时，**最多问三个问题**，用一次多选给出：

```
1. 时长：30 秒内 / 30–60 秒 / 1 分钟以上？
2. 观众：完全小白 / 听过但没搞懂 / 圈内人？
3. 这条片最想让人记住哪一句话？（可以留空，我来提）
```

不要问：用什么风格包、要不要加音效、帧率多少——这些你有默认值。

用户只说"做个视频"、没给题材时，先给**三个选题候选**让他挑，再走上面的三问。

## 3. 落盘（结构用工具生成，文案自己写）

```sh
node engine/cli.mjs make "做一条 40 秒的赛博朋克视频，讲清楚短视频前三秒为什么重要"
```

它产出 `examples/generated/*.json`：**结构、风格、运镜是真的，文案是占位**。

接下来你只改三处：

| 字段 | 写什么 |
|---|---|
| `heading` | 这一段的一句话结论（不超过 14 字） |
| `description` | 支撑句（一句话，别写成段落） |
| `narration[].text` | 口播，必须**两个标点分句**（如"先看三秒，再谈内容。"） |

其余保持不动：`direction.action`（运镜）、`visual`、`mode`、`style`。

如果选题需要 3D 背景，把 `visual` 换成：

```json
"visual": {"type": "media", "asset": "assets/wire-tunnel.mp4"}
```

并把对应 mp4 从 `motion3d/plates/` 复制到项目的 `assets/`（路径必须是项目内相对路径，不能有 `..`）。

## 4. 确认（先给静帧，别直接出片）

```sh
node engine/cli.mjs validate <file>
node engine/cli.mjs audit <file>
node engine/cli.mjs render <file> --stills-only --output output/preview
```

把静帧给用户看，问一句"这个方向对吗"。确认后再：

```sh
node engine/cli.mjs render <file> --quality final --output output/<slug>
```

## 5. 出片后必须做的三件检查

1. **听**：旁白有没有断句错误、音量是否忽大忽小
2. **遮住字幕看画面**：画面本身能不能讲清这一段
3. **对照来源**：`audit` 提示的每一条断言，是否真有出处支撑

## 6. 常用映射表（用户说什么 → 用什么）

| 用户说法 | 风格包 | 版式 |
|---|---|---|
| 赛博 / 霓虹 / 科技感 | `cyberpunk` | cinematic |
| 国风 / 水墨 / 古诗 | `ink-wash` | vertical |
| 像素 / 复古游戏 | `pixel` | poster |
| 动漫 / 青春 / 二次元 | `anime-cel` | poster |
| 电影感 / 叙事 | `dusk-teal` | cinematic |
| 高级 / 简洁 / 编辑风 | `atelier` | editorial |
| 黏土 / 手作 / 可爱 | `clay` | editorial |
| 版画 / 木刻 | `woodcut` | editorial |
| 印刷 / 丝网 / 海报 | `risograph` | editorial |

用户说"要高级一点"但没指定风格时，默认给 `atelier` + `editorial`，不要给赛博。

## 7. 禁止事项

- **不要让用户去敲命令**。命令是你的工作，用户只需要回答问题和看结果。
- **不要跳过提问直接出片**。题材、时长、受众这三样猜错，返工成本最高。
- **不要在片子里放人物**（风格卡库里也没有）。人物是后续单独建库的事。
- **不要用 `begin` + `fill="freeze"` 做入场动画**——无头渲染会整段丢字。
- **不要一次改十个地方**。改一处、出一次静帧，逐个确认。

## 8. 当用户只要"看看效果"

想看风格 → 打开 `gallery/index.html`
想看运镜 → 打开 `motion/index.html`
想看 3D 素材 → 打开 `motion3d/index.html`

这三个页面都是双击即开，不需要起服务器。
