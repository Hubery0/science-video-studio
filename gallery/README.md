# 风格卡库（渲染版）

**每一张卡都是渲染器真跑出来的**，不是设计稿：动态卡是自包含动画 SVG（`<img>` 直接播），静帧卡是渲染器出的 PNG。卡片里的提示词与画法同源，看到的效果和复制出去的说明不会打架。

完整的画法工程手册见 [`skills/create-science-video/references/style-cards.md`](../skills/create-science-video/references/style-cards.md)。

## 打开

双击 `index.html` 即可（无需服务器）。搜索框可按 `claude / 赛博 / 竖排 / 电影 / 印刷 / 动漫` 过滤；点"查看提示词与代码"可复制提示词、token JSON。

## 重新生成

```sh
node engine/cli.mjs gallery --styles <id> --output gallery   # 新增/更新一张，增量合并
node engine/cli.mjs gallery --all --output gallery            # 全部重渲（每个约 20 秒）
```

`--styles` 是**添加/更新**，不会清空已有卡片：命令会扫描 `renders/`，把磁盘上已有的
`<风格id>.svg|png` 全部收进索引；同一风格同时有 svg 与 png 时优先用动态 SVG。

## 当前 9 张

| 卡 | 形式 | 工艺 |
|---|---|---|
| 水墨留白 `ink-wash` | 动态 SVG | 置换飞白 + 四阶墨 + 雾带留白 |
| 木刻版画 `woodcut` | 动态 SVG | 刻线密度代替灰度 + 纸张白边 |
| 丝网印刷 `risograph` | 动态 SVG | 双油墨 multiply + 套印错位 + 网点 |
| 像素游戏 `pixel` | 动态 SVG | 5×5 点阵自绘字 + 全离散帧 |
| 赛博朋克 `cyberpunk` | 动态 SVG | 2.5D 箱体 + bloom + 三层视差 |
| 动漫赛璐璐 `anime-cel` | 动态 SVG | 平涂 + 硬边阴影 + 描边逆光 |
| 黏土定格 `clay` | 动态 SVG | 径向受光球 + 拇指压痕 + 整场 1px 抖动（逐格） |
| Claude 暖白 `atelier` | 动态 SVG | 衬线大标题 + 珊瑚单色 + 三处极简动效 |
| 电影青橙 `dusk-teal` | 动态 SVG | 锥形体积光 + 城市剪影 + 湿地面反光 |

## 加一个新风格

1. `styles/packs.mjs` 加一个包（配色 / 字体 / 材质 / 辉光 / 调色 / 版式原型）
2. `engine/art-<风格>.mjs` 写生成器，导出 `xxxSvg()` 与 `XXX_PROMPT`
3. `engine/gallery.mjs` 的 `artSvgFor(id)` 里注册
4. 跑 `gallery --styles <id>`，用 Chrome 无头截图自检
5. 代码与提示词一起改，保证不漂移

## 三条铁律（9 张全部适用）

1. **卡里不放人物** —— 人物单独建库，风格卡只负责"世界长什么样"
2. **动画只用** `repeatCount="indefinite"` + `calcMode="discrete"`；文字默认可见，不要用 `begin`+`fill="freeze"` 做入场（无头渲染会整段丢字）
3. **工艺 > 滤镜** —— 质感靠刻线密度、套印错位、点阵、平涂这些"制作方式"，不是靠高斯模糊

## 已知短板

- CRT 桶形畸变没有低成本做法，只用阶梯圆角模拟
- 动漫的云缺团块感（硬边折线太规律）
- 像素卡故障帧偶尔停在那一帧，静看像脏线
- 卡片 SVG 与视频渲染器仍是两套代码，视觉接近但不同源
