# 3D 动效素材（Motion Plates）

Blender 程序化生成的循环背景板。**不依赖任何外部模型/贴图**，参数全在 `blender/plates.py`。

## 打开

双击 `index.html`。三张卡的视频在 `plates/` 下，循环播放（静音、自动播放）；`plates/*.png` 是首帧海报。

## 现有三张

| 素材 | 内容 | 适合 |
|---|---|---|
| 轨道环 `orbit-rings` | 三枚金属环 + 发光核心，相机绕行 78° | 科技 / AI 开场、结论页背景 |
| 尘埃场 `dust-field` | 320 颗发光微粒 + 暖色平行光，相机缓推 | 情绪铺垫、时间流逝、章节过渡 |
| 线框隧道 `wire-tunnel` | 13 层线框立方体向纵深收缩 + 尽头光片 | 赛博 / 科幻开场与转场 |

规格：竖屏 9:16、48 帧 @24fps（2 秒循环）、EEVEE 24 采样。

## 重新生成

```sh
# 整段视频
blender -b -P blender/plates.py -- --preset orbit-rings --out motion3d/plates/orbit-rings.mp4 --frames 48 --res 1080

# 只出一张静帧检查构图（快）
blender -b -P blender/plates.py -- --preset wire-tunnel --out check.png --res 540 --still --frame 10
```

## 参数

| 参数 | 说明 |
|---|---|
| `--preset` | `orbit-rings` / `dust-field` / `wire-tunnel` |
| `--frames` | 总帧数，默认 72（3 秒）；循环素材建议 48–96 |
| `--res` | 竖屏高度，宽度按 9:16 自动取偶数（H.264 要求） |
| `--still` + `--frame` | 只渲染一帧 PNG |

## 两个踩过的坑

1. **宽度必须是偶数**，否则 H.264 编码直接报 `width not divisible by 2`。
2. **相机不要手算欧拉角**：算错就整帧全黑。改用空物体 + `TRACK_TO` 约束，镜头永远看向目标。

## 还差的

- 三张都是"抽象背景板"，没有和具体题材绑定（缺少国风、纸质、手作类 3D）
- 没有景深（DOF）与运动模糊，速度感不足
- 渲染是 EEVEE 24 采样，放大到 1080 会有噪点
- 还没接进 CLI：目前要手敲 blender 命令
