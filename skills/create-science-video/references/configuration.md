# 制作规格与运行约定

## 项目输入

优先参照插件根目录 `examples/cannon.json` 与 `examples/web-request.json`，通过对应production清单合成实测配音再渲染；`npm run preview`执行连续实验的本地神经配音流程，不降级为SAPI。`examples/moon.json`仅保留早期分镜流程测试。完整机器校验规则位于 `engine/schema.mjs`；未知字段会被拒绝，不能在JSON中写入尚未实现的能力。用户自然语言由宿主Agent解释并写入规格，CLI本身不是大语言模型。

| 字段 | 含义 |
|---|---|
| version / id / title / domain / audience | 版本1、稳定的英文短ID、标题、领域、受众 |
| width / height / fps | 16:9横屏或9:16竖屏的偶数分辨率；24、25、30或60fps |
| targetDurationSeconds | 必须等于全部镜头按帧取整后的总时长 |
| style.preset | 三个历史配色别名：midnight深色科技、editorial浅色编辑、paper暖色纸感 |
| style.pack | 风格包标识，见 `node engine/cli.mjs styles`；设置了 pack 时 preset 不再生效 |
| style.colors | 覆盖background、foreground、muted、accent、secondary，使用六位十六进制颜色 |
| style.fontFamily / motion | 显式字体栈（省略则用风格包的三级字体）；calm、balanced、energetic控制入场节奏，不改变物理演示速度 |
| style.texture / style.transition / style.caption | 覆盖风格包的材质、转场类型、字幕形态；用于单条片微调，不必新建风格包 |
| mode | 叙事模式标识，见 `node engine/cli.mjs modes`；决定段落结构、时长区间与钩子句式 |
| timing | bpm（40–240）、beatsOffset（0–1）、beatsPerBar（1–12），全片节奏的唯一时间源 |
| creative.subject | 短名词短语（≤20字），用于标题与钩子句式替换；不要塞整句 |
| voice | mode为sapi、imported或none；sapi使用本机name与rate（-5到5） |
| subtitles | enabled与fontSize（以设计画布字号计算）；竖屏建议 30–36 |
| sources | id、title、url、supports，记录真实核验过的资料 |
| scenes | 稳定id、durationSeconds、eyebrow、heading、emphasis、description、keyPoints、caveat、sourceIds、motion、narration、visual |

优先整段音轨：在镜头添加 `narrationTrack: {audio: "voice.wav", offsetSeconds: 0.2}`，voice.mode使用imported；narration中的每项提供text、startSeconds、endSeconds（相对原始音轨起点）。整段音频只播放一次，不按字幕切片、不插空，起止时间必须递增、不重叠且位于实测音轨与镜头内。每条字幕最多44字符、每镜头最多40条。

保留旧的分句模式：不设置narrationTrack，每条narration提供独立audio，或使用SAPI测试音色。分句间隔最多0.35秒，不能代表自然配音质量。所有音频必须为项目JSON目录内的相对PCM WAV；禁止路径逃逸与远程自动下载。字幕是句级时段，不宣称逐字强制对齐。

## 编导审查与句级出处

新增规格字段不影响画面渲染；它们供宿主规划、结构审查和可编辑工程留证使用，不是内置叙事模板，也不自动生成字幕脚注。

- `creative`：route为mechanism、narrative或concept；question、thesis、visualThread分别描述问题、核心结论和贯穿道具；styleRules是1–8条可执行的视觉规则。
- 镜头`direction`：role 由叙事模式的 structure 定义（如 punch 的 hook/claim/support/counter/payoff，documentary 的 hook/setup/mechanism/evidence/payoff/recap）；schema 只校验标识符格式，`audit` 负责比对是否偏离模式结构。subject、action、takeaway分别描述主体、实际动作和观众应理解的结果。
- 镜头`motion`：动效语义，取值 reveal、traverse、explode、scale、data、path、compare、sequence、emphasis。它声明"这个镜头要完成什么知识任务"，渲染层据此选运动原语；这不是装饰，缺失时 audit 会提醒画面可能退化为无信息量的动画。
- 旁白`evidence`：kind为fact、analogy、question或transition；sourceIds为该句来源数组，fact至少一项。每个来源必须已在项目sources和本镜头sourceIds中声明；拒绝重复和虚构引用ID。类比不自动等于史实，不能通过改成transition掩盖事实句。

```json
{
  "text": "速度小，很快落地。",
  "startSeconds": 3.5,
  "endSeconds": 6.1,
  "evidence": {"kind": "fact", "sourceIds": ["nasa-orbits"]}
}
```

`node engine/cli.mjs audit <项目.json>`先校验schema，再检查creative、direction、每句evidence是否齐全。缺项返回ok:false并非零退出；SAPI测试音色、逐句导入配音、全片仅steps/media会给出待检查警告。readyForProduction仅表示声明的计划无缺项，scope固定为declared-plan-only；不联网查证、不做OCR、不听音，也不保证审美或传播效果。事实正确性、参考相似性和真实成片仍需审核。普通render保留旧规格支持，report中的creativeReview单独记录审查状态；render的ok仅表示技术执行成功。

## 批量清单

每个项目必须先写好完整规格、逐句出处、分镜意图和已授权的素材；批量不自动生成文稿、声音或不同画风。清单与项目文件放在同一目录树内：

```json
{
  "version": 1,
  "jobs": [{"spec": "episode-one/project.json"}, {"spec": "episode-two/project.json"}]
}
```

```sh
node engine/cli.mjs batch series.json --dry-run
node engine/cli.mjs batch series.json --quality preview
```

清单允许1–100项，项目id不能重复；相对路径必须解析到清单目录内，拒绝URL、绝对路径与符号链接逃逸。所有规格先通过schema和编导结构审查，再检查导入WAV的实测时长、字幕帧及媒体文件存在；通过前不创建输出。这里只核实文件存在和PCM时长，不预先验证图像解码、Blender或浏览器能否成功运行。dry-run不下载、不合成、不创建输出，也不代表已出片。批量仅接受imported或用户明确要求的none，不使用SAPI测试音色。

实际执行串行，每项保留独立结果；首个失败会停止后续任务并写batch-report.json，记录completed、failed与not-started以及成功产物路径。进程被外部终止时可能尚未写出总报告，先检查已存在的逐项产物，不盲目重跑；目前没有自动断点恢复。默认输出到output/batches/<时间戳>，可用--output指定父目录。支持--prepare-only或--stills-only，但两者互斥，result.phase分别为prepared或stills，不当作成片；完整视频的phase为rendered。批量不接受--style、--scene、--mute隐式改写，变体应保存在独立规格中。

## 可选本地中文神经配音

`engine/local_speech.mjs` 使用项目本地的 sherpa-onnx-node 2.0.2（Apache-2.0），支持默认 Melo 和可选 Kokoro；不上传文稿、不修改系统设置，无需 Python/Torch。保留运行库与各模型原许可，不承诺真人情感表现。

先运行 `node engine/cli.mjs voices`：列出 speakers、defaultSpeaker、各模型文件存在状态、license、downloadBytes 和 capabilities；不下载、不做哈希验证、不加载原生库。存在状态不是模型完整性或听感证明。

- 默认 speaker 仍为 `melo-zh`，使用 vits-melo-tts-zh_en；用户接受旧声音就保留，不要求迁移。
- `kokoro-zh-003` 至 `kokoro-zh-102` 直接对应原生 sid3 至 sid102：100个中文说话人嵌入，不是100种情绪风格，也不是100个已试听或已认可的声音。试听后明确选 speaker，不把性别与题材绑定。
- 当前 Kokoro 集成仅完成代码与离线测试；本地原生合成、实际回调对位与试听仍待可选安装后验证。列出音色不等于已合成或试听。

### 授权后准备模型

仅在用户授权相应下载后执行所需命令；已有依赖不重装，可接受 Melo 时不必下载 Kokoro。以下命令均相对插件根目录：

```sh
# 仅缺运行库且已获安装许可时
npm install --prefix .cache/tts-local --no-audit --no-fund --save-exact sherpa-onnx-node@2.0.2
# 默认 Melo；显式 --model melo 同效，保持旧流程
node engine/setup_speech.mjs --download
node engine/setup_speech.mjs --verify-only
# 可选 Kokoro；下载须单独取得用户授权
node engine/setup_speech.mjs --model kokoro --download
node engine/setup_speech.mjs --model kokoro --verify-only
```

- Melo：固定[版本 a0d5c6a264c0ef92d70d8661d8cc502d79627cd6](https://huggingface.co/csukuangfj/vits-melo-tts-zh_en/tree/a0d5c6a264c0ef92d70d8661d8cc502d79627cd6)，MIT；model.onnx 为170429550字节（约163MiB），另有16个辅助文件/许可，默认目录 `.cache/tts-local/vits-melo-tts-zh_en`。模型SHA-256为 `bf30582eb1b012250a35b1a4a80e7dfbcf8485e7bb9de0d95efbbeef0e4ad86d`，辅助文件按固定清单核验。
- Kokoro：固定[版本 423bfb9ccd6a66115a76602a9630ffea265ae176](https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_1/tree/423bfb9ccd6a66115a76602a9630ffea265ae176)，Apache-2.0；model、voices、LICENSE、tokens、中文/英文 lexicons 合计387441681字节（约369.5MiB），默认目录 `.cache/tts-local/kokoro-multi-lang-v1_1`。复用现有 sherpa 2.0.2 运行库，临时下载分块还需额外磁盘空间；参照[上游模型说明](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html)。

下载器只在显式 `--download` 时联网，不自动安装运行库；断线后再次运行同一命令复用完整分块，损坏文件报错，不覆盖已有模型。`--verify-only`不联网、不写入，核验选定模型的全部固定资产及本机原生运行库加载，不执行合成。运行库安装含本机原生依赖，额外计入下载量；保持TLS校验，不因证书错误关闭安全检查。常规produce不会下载。

### 独立合成与时间边界

单独合成用 `node engine/local_speech.mjs --job examples/cannon-speech.json`，不自动改写示例草案。任务JSON保留 text、speed（0.8–1.3，默认1）、audio、timing，新增可选 speaker（默认 `melo-zh`）。输出文件名只能为同目录下的新WAV和JSON，不覆盖已有文件。数字、单位和英文先写成中文读法；目前只接受汉字、空白、逗号、句号、问号和叹号。

produce/local_speech 的 `--runtime` 是运行库目录，`--model` 是已选模型的目录，不是模型名称；模型身份由 speaker 决定。Melo 与 Kokoro 混合镜头必须使用各模型默认目录，拒绝用单一 `--model` 目录覆盖。未知 speaker、模型缺失或回调数量不匹配均明确失败，不自动改用在线服务、SAPI或静音。

整段文稿只调用一次合成，保留原采样顺序且不插入固定停顿。当前“每两个标点分句对应一次回调”的时间约定来自 Melo，最后一批可只有一个分句；文稿最好每句含一个逗号。timing.cues 来自每批实际采样数，不按字符估时，也不是逐字或强制对齐。Kokoro 会检查预期回调批次数和采样总数，不一致就停止；计数通过并不能证明字幕语义边界正确。新选模型必须完整播放核对声音、字幕和画面，不能把检查通过当成真实情绪指导或对齐验证。

单独合成时可把cues复制到镜头narration，WAV填入narrationTrack；通常用下面的produce避免手工转写时间。已有预览和旧导出规格保持原音轨，可直接render其project.spec.json而不重新合成。音色、连贯性、专业词读音仍需听觉验收。

## 一条命令制作有声短片

`examples/cannon-production.json`引用连续实验草案，`examples/web-request-production.json`引用网页请求流程图草案，`examples/standard-measure-production.json`引用统一度量衡的历史机制样片（原Melo声音、paper配色）。草案里的旧时间是schema占位，不是配音实测结果；直接render草案会因为音轨未生成而失败。先运行：

```sh
node engine/cli.mjs produce examples/cannon-production.json --dry-run
node engine/cli.mjs produce examples/cannon-production.json --quality preview
node engine/cli.mjs produce examples/web-request-production.json --prepare-only
```

完整配音变体清单：`examples/cannon-documentary-production.json`保留Melo音色并继承纪录慢讲节奏；`examples/web-request-kokoro-production.json`显式选择Kokoro sid3，只作待安装验证的音色示例，不代表听感已获认可。两者不改写原始示例，均可先运行produce --dry-run。

`produce --dry-run`检查草案、编导字段、批次边界、动作引用和媒体存在，不创建输出、不合成、不下载；localSpeech 返回逐模型文件存在状态和逐镜头解析后的 speaker、preset、speed、offsetSeconds、tailSeconds。measuredDurationSeconds 为 null，不能证明可合成、字幕语义对齐或最终时长满足范围。

制作清单字段：version为1；project为清单目录内的相对JSON路径；durationRange提供minSeconds/maxSeconds；scenes为每个镜头提供且仅提供一项设置：id、engine固定local-neural、events，以及可选 speaker、speed（0.8–1.3）、offsetSeconds（0–2）、tailSeconds（0.1–3）。CLI不下载模型或上传文稿。

在制作清单（recipe）根级添加可选 `narrationProfile: {preset, speaker}`，不要放入项目规格、voice或某个scene内。profile由 `engine/narration_profiles.mjs` 定义，preset只控制下列语速和**镜头边界**首尾留白，不控制句内/短语停顿、情绪或表演，也不隐式选择speaker。

| preset | speed | offsetSeconds（镜头开头） | tailSeconds（镜头结尾） |
|---|---:|---:|---:|
| neutral / science | 1 | 0.2 | 0.6 |
| documentary | 0.92 | 0.3 | 0.85 |
| conversational | 1.08 | 0.15 | 0.45 |

- speaker优先级：镜头显式speaker > 根级narrationProfile.speaker > `melo-zh`。
- 三个数值逐字段解析：镜头显式值 > 根级preset值；未配置profile时保持 speed=1、offsetSeconds=0.2、tailSeconds=0.6。即使显式选了preset，镜头已有数值也不会被覆盖，必须删除对应字段才能继承。
- 不按domain或领域关键词自动路由；Agent按表达目的明确选择profile，再经试听明确选择speaker。预设名称不是情绪保证，未试听的Kokoro ID只作为候选，不声称已认可。

以下仅展示根级profile与镜头覆盖字段，**不是可直接执行的完整CLI制作清单**；完整清单参照上述production示例，补齐version、project、durationRange及与草案匹配的id/events。Kokoro值仅示范接口，不表示已安装或试听。

```json
{
  "narrationProfile": {"preset": "documentary", "speaker": "kokoro-zh-058"},
  "scenes": [
    {"id": "inherit", "engine": "local-neural"},
    {
      "id": "override",
      "engine": "local-neural",
      "speaker": "melo-zh",
      "speed": 1,
      "offsetSeconds": 0.2,
      "tailSeconds": 0.6
    }
  ]
}
```

第一镜头继承 sid58 与0.92/0.3/0.85；第二镜头显式保留Melo及1/0.2/0.6，不随documentary改变。此混合模型片段须用各模型默认目录，不能传单一 `--model` 目录。

每条字幕按现行约定对应两个标点分句，最后一条可只有一个，例如“速度小，很快落地。”。每镜头连接全部字幕并只调用一次合成，不逐句插空；数字和字母改成中文读法。文本边界不合约定时先报错而非猜测字幕，每句evidence保持原绑定；此Melo约定对Kokoro的语义适用性仍须完整播放核对。

事件写成`{"target":"launch-1","cue":1,"edge":"start","offsetSeconds":0.1}`；cue是从零开始的字幕序号，edge为start或end，offsetSeconds为-3到3的相对偏移。cannon必须绑定launch-1、launch-2、launch-3、comparison；diagram必须逐项绑定diagram-event-1等；measurement必须逐项绑定measurement-compare、measurement-standardize、measurement-conclude；其他视觉类型不填events。所有动作时间从实测字幕边界计算，并对齐视频帧，不按文稿长度估算；排时后仍检查动作完成时间和重叠，不能把转场截断来适配音轨。

produce会自动生成每镜头连续WAV、批次时间与音频SHA256，按音轨加前后留白确定时长，核验完整字幕和动作范围，再输出独立project.spec.json并调用Remotion/Blender。总时长超出durationRange就停止并保留音轨，不截断、插空或偷偷提速。草案原文件不被改写。`--prepare-only`停在音轨和规格准备，`--stills-only`渲染关键帧，均不代表已有MP4。`--runtime`、`--model`可以指定已准备的语音运行库和模型目录。

输出位于output/<项目id>/production-<独立后缀>/：input.json保存原始输入快照（不是可直接执行的制作清单），audio/保存音轨和timing，project.spec.json可直接再次render，production-report.json记录实际阶段。渲染结果另在其render/<时间戳>/。失败报告区分failed和render-failed；渲染失败后只重新render保留的规格。没有自动重播失败的整个批次。

语音缓存位于 `.cache/speech`。实际制作元数据与缓存校验覆盖 speaker、原生sid、模型revision、全部固定资产清单及校验信息、运行库、时间约定，以及完整文稿、speed、音频哈希、时长与每条字幕；不只核验主模型文件。只改画面可复用语音；复用前按上述契约校验，缓存损坏明确报错而非默默覆盖。已有预览和旧导出规格可保留原音轨直接render，不要求重新合成或迁移模型。produce必须经过编导结构审查，但不会证明来源正确、画面好看或音色自然。外部真人录音仍使用原imported方式，不强制经过本地模型。

## 视觉类型

- `steps`：items为label/detail数组，1至4项，适合机制、流程和结论；不要整片只使用步骤卡。
- `chart`：labels、values、unit，1至6个非负值；柱长按同一最大值比例绘制，不伪造数据或省略单位背景。
- `media`：asset为项目内相对路径，kind为image或video，fit为contain或cover；视频自身静音，旁白独立提供。
- `orbit`：圆轨道教学演示，mode为gravity、inertia、combined，turns为本镜头绕行圈数；速度沿切线、加速度向中心。不是高精度天体模拟。
- `cannon`：16:9全画面连续牛顿大炮实验。launchRadius为以地球半径计的发射半径，timeScale将视频秒映射为归一化模拟时间；三项launches分别提供atSeconds、speedFraction、label。初速度以该高度圆轨道速度为1，前两档依次增速且须触地，第三档必须为1。comparisonAtSeconds控制无引力切线对照出现时间。采用GM=1、R=1下的平方反比引力RK4积分，并保留前次轨迹；数值用于教学示意，不是实际月球距离与飞行时间。
- `diagram`：固定节点、方向连线与沿线推进的光点，适合因果、信息流和流程；横竖屏均支持。treatment为blueprint（网格、编号、线性推进）或cut-paper（切角纸片、偏移投影、纸带连线、平滑推进），与style.preset配色分开选择。参照examples/web-request.json，不把流程连线当实际网络拓扑或物理速度。
- `measurement`：两把尺对同一物体做连续长度测量，物体不变、单位变化、读数按反比变化，保留旧刻度并最终对齐。横竖屏均支持，随style配色；不是容量、重量模型，也不是古代尺长复原。参照examples/standard-measure.json及对应production清单：史实绑定博物馆资料，六格/四格明确为假想比例，不能只改标题冒充其他领域的数值证据。
- `blender`：声明三维objects、camera和rings，生成PNG序列和scene.blend，再由Remotion合成。

diagram的nodes为2–8项：id、label（1–12字）、可选detail（最多24字）、x/y（0.12–0.88归一化坐标）；edges为1–12项：id、from、to、可选label（最多12字）；events为1–20项：atSeconds、edgeId、travelSeconds（0.3–10秒，默认1）。节点和连线ID全局唯一，格式为小写字母开头、后接小写字母/数字/连字符；拒绝自连线和未知引用。事件按开始时间非降序排列且必须在镜头结束前推进完成；节点间归一化距离至少0.2，但这不替代实际画面重叠检查。同一连线的视觉推进由首次事件决定，后续事件不会重新闪动；需重复讲解时优先拆镜头。标题在顶部，底部180设计像素预留字幕和说明，不在其中布置节点；位置、线长和推进速度不代表量值比例。

measurement字段：objectLabel为1–12字、unitLabel为1–4字，rulers恰好两项label（1–10字）/unitLength；objectLength、unitLength和standardUnitLength使用同一任意示意长度单位，范围1–1000，全部读数objectLength/unitLength须在2–12之间（允许小数），两把初始尺的单位不能相同。标签不能换行。events恰好按compare、standardize、conclude顺序各一项，提供atSeconds与transitionSeconds（0.3–3秒，默认1），不得重叠且须完整位于镜头内；制作清单通过上述动作名绑定实测字幕。标准化同时把两尺刻度间距插值到standardUnitLength，物体长度不变；画面读数保留最多两位小数。内部数字不是厘米或古代单位的测量证据，若需要真实数值必须另行核实单位、来源和适用范围。

三维object字段：id、shape（sphere/box/cylinder/cone/torus）、surface（standard/earth/moon）、color、position、scale、rotation。坐标为任意示意单位，rotation为角度。可附加orbit（radius、center、phase角度、turns）和spin（axis、turns）。orbit在XY平面替代position；spin叠加到初始旋转。camera使用position、target、lens；rings使用radius、color。earth/moon材质为程序化示意。

如要制作电磁场、分子、地理地图或特定剖面，先依据该领域定义数据模型和正确动态关系，再在 `video/scenes.tsx` 或 `blender/render_scene.py` 扩展，连同schema和测试一起修改；不要把月球轨道换标题冒充其他主题。

## 命令与产物

使用 `node <插件根目录>/engine/cli.mjs --help` 查看完整命令。stdout为JSON结果，stderr为进度；失败退出非零。未知选项拒绝执行。

`--style`只切换配色预设，保留用户显式colors覆盖。`--quality preview`将最终画幅缩小一半、三维素材480×480；final保持项目分辨率、三维素材960×960。预览和正式版均保留指定fps与时长。三维画面位于合成的演示区域，不是全屏4K电影渲染器。

每次在output/<项目id>/<时间戳>/新建结果，不覆盖已有成片：
- `<项目id>.mp4`：H.264视频与AAC音频。
- `subtitles.srt`：完整句级字幕，即使不烧录字幕也保留。
- `<镜头id>.png`：各镜头中点关键帧。
- `project.json`：规范化规格和素材时间线，可直接作为Remotion props，不是CLI规格输入。
- `project.spec.json`：引用本次assets的独立规格，可直接再次validate/audit/render；SAPI音频固化为imported，不重新合成。
- `sources.json`：资料与支持论点。
- `report.json`：渲染信息、技术检查及待人工审核项。
- `assets/`：独立WAV配音、媒体、三维帧序列及scene.blend。

在插件根目录运行以下命令，用实际产物路径替换占位符：

```sh
npm run studio -- --props="<输出目录>/project.json" --public-dir="<输出目录>/assets" --port=3000
```

缓存位于插件本地.cache；不要将缓存、node_modules、输出视频、.tools、密钥或本机配置打包为插件。安装到另一台机器后使用npm ci恢复锁定依赖，自行提供Blender4.5+与Chromium路径；导入配音可跨平台，SAPI不能。

## 风格包、叙事模式与节拍

三层分离，不要混着改：

| 层 | 回答的问题 | 载体 | 命令 |
|---|---|---|---|
| 叙事模式 | 这条片怎么讲 | `engine/modes.mjs` 的 7 个模式 | `modes` / `plan <mode>` |
| 风格包 | 它长什么样 | `styles/packs.mjs` 的 40 个包 | `styles [--tag/--search]` |
| 动效语义 | 画面为什么动 | `engine/grammar.mjs` 的 9 语义 / 10 原语 | 写在镜头 `motion` |

风格包不是配色表，一个包包含：palette（5色）、fonts（标题/正文/字幕三级）、type（字重/字距/行高/标题缩放）、surface（纹理/圆角/描边/投影/暗角/磨砂）、composition（构图锚点 split·stack·overlay·full、页边距、密度、标题缩放、线宽）、motion（节奏/入场/缓动/错峰/漂移/拍长）、transition、sound、caption（位置/底色/每行字数/圆角/字重）。渲染层只读 token，不判断"当前是哪个风格"，所以新增风格不需要改任何组件。

`--tag` 与 `--search` 用于挑选，不要凭名字猜。`styles <id>` 输出完整包，可直接给 Agent 读。

叙事模式给出段落角色、时长配比（share 之和为 1）、镜头数区间、时长区间、推荐风格、钩子句式与收尾方式。`plan <mode> --duration <秒>` 把模式展开成逐段目标帧数，作为分镜骨架；它不写文案。

节拍：`timing.bpm` 是参数而不是常量。上了节拍就不要在各处写"每 12 帧"这类魔法数，画面卡点、字幕入场、音效打击点都从同一张网格推导（`engine/beats.mjs`）。

竖屏安全区（与交付体检共用一份常量，见 `engine/safe_area.mjs`）：上 13%、下 22%、右 7%，字幕底边停在距底部 26%。字幕不贴底是硬要求——抖音底部有文案与按钮，贴底必被遮挡。

## AI 镜头（b-roll）

`visual.type: "aivideo"` 表示该镜头由外部生成模型出素材。CLI 不调用任何厂商接口，只产出可执行的镜头清单：

```sh
node engine/cli.mjs shots <项目.json> --output <目录>
```

清单里每个镜头带：全片共享的风格前缀（配色/材质/镜头运动/留白）、本镜头的主体-动作-结果、负面提示词、由场景索引决定的确定种子、期望输出路径与格式。执行器可以是宿主 Agent、也能是外部服务；生成后把文件放回 `shots/<scene>.mp4`，`render` 发现缺失会直接失败，而不是渲染黑帧。

不生成 AI 镜头的场景继续走代码渲染，不花生成成本。`prompt` 为空也可——清单会用 direction 与 description 组句。

## 交付与批量变体

```sh
node engine/cli.mjs deliver <项目.json> --output <目录>
```

产出 `delivery.json`：标题候选（由模式钩子句式 + `creative.subject` 生成，≤30 字）、话题、封面选帧、竖屏体检（比例/字幕字号/字幕安全区/首镜时长/时长对模式）。它明确不提供完播率预测、爆款概率与自动发布。

```sh
node engine/cli.mjs variants <基准.json> --axes <axes.json> --output <目录>
node engine/cli.mjs batch <目录>/manifest.json --quality preview
```

`axes.json` 可声明 hooks、styles、tempos、captions、durationScales，展开笛卡尔积后按**内容指纹**去重（文案+风格+节拍+画幅+声音，忽略 id），上限 100。落盘时写 `variants.json` 账本与 `manifest.json`；重跑命中同一指纹就复用，不重复造文件。变体只改被声明的轴，其余字段逐字节继承基准片——不要用批量去覆盖已审校的内容。

## 参考样片分析（半自动）

```sh
node engine/cli.mjs reference analyze <video.mp4>
node engine/cli.mjs reference derive <fingerprint.json>
```

`analyze` 只读容器元数据（时长/分辨率），不做抽帧、切点、OCR 或音频分析——没有解码器时不假装能看片。抽帧与听感由能解码的执行器完成，观察结果写进 fingerprint 的 `observed` 后，`derive` 才据此选最近的内置风格包、用观测主色覆盖配色、按实测切点密度定节奏。

边界：风格可以学，内容不能抄。不复制原片脚本、配音、音乐、标识与独特素材。

## 程序化插画（illustration）

不依赖任何图片素材的代码绘制画面。坐标是 0–1 归一化，`x` 映射到 0–100，`y` 映射到 0–(100×容器宽高比)，因此竖屏不会被 `slice` 裁掉左右各 22%。

```json
{
  "type": "illustration",
  "layers": [
    {"kind": "sky", "top": "#050814", "bottom": "#16233d"},
    {"kind": "particles", "count": 46, "color": "#e8f4ff", "size": 0.3, "speed": 0.25, "opacity": 0.5},
    {"kind": "sun", "x": 0.5, "y": 0.34, "r": 0.075, "color": "#fff6d8", "glow": 0.9},
    {"kind": "beam", "from": [0.5, 0.37], "to": [0.74, 0.97], "color": "#ffffff", "width": 1, "bend": 0.06}
  ]
}
```

| 图层 | 字段 | 说明 |
|---|---|---|
| sky | top / bottom | 垂直渐变底 |
| sun | x / y / r / color / glow / rise | 光源，随时间升起，带径向光晕 |
| beam | from / to / color / width / bend / arrow | 光束，按镜头进度绘制，可弯曲 |
| scatter | origin / direction / count / spread / color / size | 从一点四散的粒子，用于"散射""扩散" |
| particles | count / color / size / speed / opacity | 全场漂浮粒子，用于星尘、尘埃 |
| sphere | x / y / r / color / rim | 星球/球体，带受光渐变 |
| ring | x / y / r / color / width / dash | 光环，缓慢自转 |
| ground | y / color / opacity | 地面/地平线以下 |

全部由确定性 PRNG 生成：同一输入每次渲染得到同一张画面。图层数量上限 14，同一图层可重复出现。

**省略 `sky` 时插画透明**，直接露出风格包的底色与材质——想让画面跟随风格换肤，就不要写死 `sky` 的颜色；只有需要固定氛围的镜头才显式给天空色。

配 `anchor: "overlay"` 时图形铺满全屏、标题浮在上方（自动加文字压暗层）；不写 `anchor` 则用风格包的默认构图。

## 动效语义与镜头运动

镜头 `motion` 决定两件事：入场原语与持续运镜。

| 语义 | 知识任务 | 建议原语 | 镜头运动 |
|---|---|---|---|
| reveal | 揭示 | mask-wipe | 推近 |
| traverse | 跟踪 | slide-left | 横移 |
| explode | 拆解 | fade-up | 拉远 |
| scale | 尺度 | scale-in | 推近 |
| data | 映射 | draw | 静止 |
| path | 因果 | draw | 横移 |
| compare | 对照 | fade-up | 静止 |
| sequence | 顺序 | fade-up | 漂移 |
| emphasis | 强调 | pop | 随拍脉冲 |

运镜幅度取风格包 `motion.drift`（0–1）；`drift` 为 0 的风格完全静止（blueprint、manual、swiss-grid 等技术类默认如此，避免刻度跟着漂）。入场编排最多占镜头时长 35%，超出会自动压缩——短镜头不会因为动画太长而没有画面。

## AI 镜头执行器

```sh
node engine/cli.mjs shots <项目.json> --output <目录>
node engine/cli.mjs generate <项目.json> --executor <执行器.json> --output <目录> [--only <shot-id>]
```

`command` 型（任意本地 CLI，推荐先用它接入已有工具）：

```json
{"type": "command", "command": "node",
 "args": ["./gen.mjs", "--prompt", "{prompt}", "--seed", "{seed}", "--out", "{out}"],
 "timeoutMs": 900000}
```

占位符：`{prompt} {negativePrompt} {seed} {duration} {aspect} {out} {id} {index}`。必须使用 `{out}`，否则命令不知道写到哪里。

`http` 型：

```json
{"type": "http", "endpoint": "http://127.0.0.1:8188/generate",
 "apiKeyEnv": "MY_TOKEN",
 "outputPath": "output", "taskIdPath": "taskId",
 "pollUrl": "http://127.0.0.1:8188/tasks/{taskId}",
 "pollIntervalMs": 3000, "timeoutMs": 900000}
```

同步返回 `output` 就直接落地；只返回 `taskId` 则按 `pollUrl` 轮询，轮询响应可省略 taskId。`output` 可以是本地路径或 http(s) URL。密钥只从环境变量读，缺失时直接失败而不是发一个无鉴权请求。

失败即停：已完成镜头保留，只重跑失败的那一条；`generation-report.json` 记录每条状态。生成后 `verifyShotAssets` 校验存在性与时长容差（±15%）。

## 参考与复用状态

2026-11-22核读以下仓库的公开Skill/README与许可。本次只借鉴工作流思想并自行实现编导审查和批量机制，没有复制外部源代码、提示词全文、样片、音乐或字体，没有安装或运行其引擎；不据此宣称已内置其全部风格。链接指向持续更新的仓库，后续若引入代码，必须固定提交、核查相关文件许可并保留原版权和许可全文。

| 项目与来源 | 可参考的方法 | 适配与许可边界 |
|---|---|---|
| [vibe-knowledge-film](https://github.com/HeyChengC/vibe-knowledge-film) | 把动词变成可见动作、连续道具与对照、先做难镜头再扩全片 | 夜曲/寓言是其两种外观；实际主路线无旁白、Canvas逐帧，不可直接当Remotion配音模板。MIT明确排除参考片字幕、画面和部分复刻示例，见[LICENSE](https://github.com/HeyChengC/vibe-knowledge-film/blob/main/LICENSE)。不复制这些作品。 |
| [huashu-art-motion](https://github.com/alchaincyf/huashu-art-motion) | 分离艺术画法与解说动画语法、镜头表、抽帧与正常速度审片 | 源码MIT；实做风格与研究配方分开，不把卡名当已注册组件。字体、字形与示范素材须另查，见[LICENSE](https://github.com/alchaincyf/huashu-art-motion/blob/main/LICENSE)。不继承其固定色彩禁令、按模型身份分档或私人设置。 |
| [vibe-knowledge](https://github.com/andyhuo520/vibe-knowledge) | 选题结构、事实清单、旁白对位、风格目录与分阶段验收 | 代码文档MIT，示例视频/风格预览图和默认音乐另有限制，见[NOTICE](https://github.com/andyhuo520/vibe-knowledge/blob/main/NOTICE.md)。其cine、其他Skill、MiMo/Renoise和部分macOS工具是外部依赖，不随本插件可用；不带入作者强制BGM或声音。 |
| [mg-styles-15](https://github.com/Vincentwei1021/mg-styles-15) | 将输出规格、技术路线、原创主题、辨识性特征分开；同一主题按画法重新设计 | 15支短样片与提示词不是通用一键科普引擎。原创代码/提示词/影片MIT；字体、字形、音色采样等第三方内容各有许可，见[README许可段](https://github.com/Vincentwei1021/mg-styles-15#license)。保留本插件Remotion时间线，不另装整套渲染栈。 |
| [Hypit](https://github.com/hypit-ai/hypit) | 参考片只作分析证据、明确可复用部分与新内容、分离规划/执行/输出状态 | [修改版Apache许可](https://github.com/hypit-ai/hypit/blob/main/LICENSE)限制多租户/第三方托管、商业再分发，并有名称和标识保留条款；并非无限制的标准Apache-2.0。本插件不复制或捆绑其实现，不因用户想批量制作就新增托管服务。 |
| [code-video-showcase](https://github.com/Moessif/code-video-showcase) | 主题四层 token 与换肤审计、渲染契约与帧数自校验、音画同源、参考片半自动分析工具链 | MIT；其渲染栈为 HTML/Canvas 逐帧 + Playwright + FFmpeg，本插件保留 Remotion 时间线，只借鉴 token 分层、确定性门禁与剪辑表思路。其竖屏能力有限（整片锁 1920×1080），不照搬其画幅策略。 |

适配顺序是：先解决可见的解释过程与配音，再为真实选题实现少量经过验收的完整视觉体系，最后复用并批量生产。风格总数、动效密度和自动评分均不作为质量证明；使用自有原创脚本与获权素材，不承诺爆款。
