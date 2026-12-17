# 声径 SoundPath · 盲人出行辅助系统

> 在手机浏览器与桌面浏览器中运行的端侧 AI 出行辅助应用：真实 YOLOv8 障碍物检测、单目测距、基于 IoU 的多目标追踪、三级风险判断与中文语音播报。
>
> **推理在本机浏览器中完成，本项目不是模拟数据演示。应用会真实加载 `public/models/yolov8n.onnx`（极速模式）或 `public/models/yolov8s.onnx`（精准模式）并执行 ONNX 推理。只有主动开启“电脑监看”时，检测画面与网站状态才通过局域网发送到电脑演示页。**

---

## 1. 功能一览

| 模块 | 已实现能力 |
| --- | --- |
| 双输入视频源 | 默认请求后置摄像头（`facingMode: "environment"`，理想 1280×720）；支持上传本地 MP4/WebM；内置一键街景演示视频 |
| 电脑完整演示 | 无需转接器：手机把检测画布和网站状态通过同一 Wi-Fi 发送到电脑 `/monitor`，电脑实时还原**完整声径网站**：顶部状态栏、检测画面、控制面板、FPS、风险等级、语音日志和安全提示；不是只显示检测框 |
| 端侧推理 | `onnxruntime-web` 动态加载真实 YOLOv8 COCO ONNX 模型；**极速 YOLOv8n / 精准 YOLOv8s** 可切换；优先 WebGPU，失败时自动回退 WASM；顶部实时显示后端与 FPS |
| 模型精度 | 默认极速 YOLOv8n，保证实时性；控制面板可切换到更大的 YOLOv8s，检测更准但移动端 FPS 明显降低；切换会暂停导航并重新加载模型 |
| 检测后处理 | 完整解析 YOLOv8 `[1,84,8400]` 输出、13 类出行目标过滤、类别内 NMS（置信度 0.45，IoU 0.45） |
| 单目测距 | 小孔成像公式；60° 主视场角默认焦距；1.5 米基准一键校准，保存到 `localStorage` |
| 空间方位 | 左前方 `[0, 0.35)`、正前方 `[0.35, 0.65]`、右前方 `(0.65, 1.0]` |
| 多目标追踪 | 帧间 IoU 匹配，稳定分配 `trackId`，记录平滑后的距离轨迹，通过最小二乘拟合逼近速度与 TTC |
| 三级风险 | 正前方 <1.2m 或任意方位 TTC<2s 为高危；1.2–3.0m 为中危；>3m 只绘框不播报 |
| 语音调度 | 中文女声（优先选择 zh-CN 女性音色）、1.25× 语速；高危打断低优先级播报，中危按距离排队；4s/0.5m 防复读 |
| 触觉与警报音 | Web Audio 双高频短音 + `navigator.vibrate([200,100,200])`；主按钮带震动和语音反馈 |
| 无障碍界面 | 移动端竖屏优先、深色高对比、96px 主按钮、完整 `aria-label`、语义化状态、可折叠最近 10 条播报日志、屏幕阅读器可读的画面摘要 |
| 资源管理 | 暂停/切换信号源时停止 MediaStream 音视频轨道；释放 ONNX 输入 Tensor 和预处理缓存；卸载时释放推理会话、object URL、语音和 AudioContext |
| HTTPS | `@vitejs/plugin-basic-ssl` 让开发服务器自动启用 HTTPS，允许手机在同一局域网安全访问摄像头 |

---

## 2. 技术栈

- Vite 7 + React 19 + TypeScript 5.9
- Tailwind CSS 3.4
- `onnxruntime-web@1.22.0`（WebGPU / WASM）
- YOLOv8n（极速）/ YOLOv8s（精准）COCO ONNX，输入 `640×640`，输出 `1×84×8400`（非端到端，前端实现 NMS）
- Web Speech API、Web Audio API、Vibration API、MediaDevices API
- `@vitejs/plugin-basic-ssl`

要求 **Node.js >= 20.19.0**（Vite 7 的最低 Node 版本），npm >= 10。

---

## 3. 目录结构

```text
soundpath/
├─ public/
│  ├─ models/yolov8n.onnx              # 真实 YOLOv8n COCO 极速模型（12.3 MB）
│  ├─ models/yolov8s.onnx              # 真实 YOLOv8s COCO 精准模型（42.8 MB）
│  ├─ ort/                             # 由 scripts/setup-assets.mjs 复制的 ORT WASM/JSEP 运行时
│  ├─ test-videos/street-walk.mp4      # 内置真实街景测试视频
│  └─ favicon.svg
├─ scripts/
│  ├─ setup-assets.mjs                 # postinstall/predev/prebuild：模型与 ORT 资源准备
│  └─ download-model.mjs               # 多镜像真实模型下载 + SHA-256 校验
├─ src/
│  ├─ App.tsx                          # 视频源、推理循环、校准、导航状态编排
│  ├─ main.tsx
│  ├─ index.css
│  ├─ types.ts
│  ├─ audio/
│  │  ├─ alertTone.ts                  # 双高频警报音、震动、AudioContext 解锁与释放
│  │  └─ ttsScheduler.ts               # 高危抢占、距离队列、4s/0.5m 去重、女声选择
│  ├─ components/
│  │  ├─ CameraView.tsx                # 视频 + Canvas 叠加层 + 三区分隔线 + 检测框
│  │  ├─ ControlPanel.tsx              # 96px 主按钮与辅助盲操控件
│  │  ├─ MonitorPage.tsx               # 电脑端 /monitor 完整网站实时演示页
│  │  ├─ SafetyPanel.tsx               # 安全提示与局域网隐私说明（手机/电脑共用）
│  │  ├─ AlertLog.tsx                  # 可折叠最近 10 条播报日志
│  │  ├─ StatusBar.tsx                 # 后端、FPS、运行状态、最高风险
│  │  ├─ Icons.tsx
│  │  └─ ...
│  ├─ hooks/
│  │  ├─ useMediaController.ts         # 摄像头/文件/演示源生命周期、轨道释放、镜像
│  │  └─ useMonitorBroadcaster.ts      # 检测 JPEG + 完整网站状态 → 局域网中继
│  ├─ vision/
│  │  ├─ models.ts                     # 极速/精准模型文件与 UI 文案
│  │  ├─ yoloDetector.ts               # 模型加载、letterbox、WebGPU/WASM、解析、NMS
│  │  ├─ distanceEstimator.ts          # 小孔成像、FOV 默认焦距、1.5m 校准
│  │  ├─ tracker.ts                    # IoU 追踪、距离轨迹、速度、TTC
│  │  ├─ risk.ts                       # 三级风险、方位划分
│  │  └─ classes.ts                    # COCO 80 类与 13 类出行目标先验高度
│  └─ utils/presentation.ts
├─ index.html
├─ vite.config.ts                      # HTTPS、COOP/COEP、/api/monitor 局域网监看中继
├─ package.json
├─ THIRD_PARTY_NOTICES.md
└─ README.md
```

---

## 4. 快速启动

```bash
cd soundpath
npm install
npm run dev -- --host 0.0.0.0
```

`npm install` 会触发 `postinstall`：

1. 检查 `public/models/yolov8n.onnx`，若不存在则自动从可用的公开镜像下载并校验 SHA-256；同时检查可选的 `public/models/yolov8s.onnx`，缺失时提示精准模式不可用；
2. 从 `node_modules/onnxruntime-web/dist` 复制 WASM/JSEP 运行时到 `public/ort/`，避免运行时依赖 CDN。

启动后终端会输出类似：

```text
VITE v7.3.8  ready in ...
➜  Local:   https://localhost:5173/
➜  Network: https://192.168.1.23:5173/
```

桌面浏览器直接打开 **https://localhost:5173/**。首次会提示自签名证书风险，选择继续访问。

> `npm run dev` 脚本本身已通过 `vite.config.ts` 监听 `0.0.0.0`；显式追加 `-- --host 0.0.0.0` 也完全兼容验收命令。

### 4.1 手机真机局域网访问（必须 HTTPS）

1. 手机与电脑连接同一个 Wi-Fi；关闭会拦截局域网访问的代理/VPN。
2. 在电脑项目目录启动：
   ```bash
   npm run dev -- --host 0.0.0.0
   ```
3. 查看终端里的 `Network` 地址，也可以自行查询局域网 IPv4：
   - Windows：`ipconfig`
   - macOS：`ipconfig getifaddr en0`
   - Linux：`hostname -I`
4. 在手机浏览器输入 **HTTPS** 地址，例如：
   ```text
   https://192.168.1.23:5173/
   ```
   ⚠️ 不要改成 `http://`。非 HTTPS 页面下 `navigator.mediaDevices.getUserMedia` 会被浏览器直接禁用，应用也会显示橙色安全提示。
5. 通过自签名证书警告：
   - Android Chrome：点“高级” → “继续前往（不安全）”。
   - iOS Safari：点“显示详细信息” → “访问此网站”。
   - 在系统弹出的摄像头权限请求中选择允许。
6. 如果 Windows 防火墙询问是否允许 Node.js 访问网络，请勾选“专用网络”并允许。
7. 页面启动后会自动请求后置摄像头作为预览；点击底部大按钮才会开始实时检测和语音导航。

**关于自签名证书**：`@vitejs/plugin-basic-ssl` 生成的是开发用自签名证书。若某台手机在绕过证书警告后仍不允许调用摄像头（有些系统的安全策略更严格），请使用 `mkcert` 生成受本机信任的证书并在 Vite 中替换，或把构建产物部署到具有可信证书的 HTTPS 静态服务器。核心要求始终是：页面必须是浏览器认可的 secure context。

### 4.2 无摄像头演示

点击“内置演示 → 一键街景”即可。应用会加载真实街景 MP4 并自动开始真实模型推理；也可以点击“上传视频”选择本地 MP4/WebM。

### 4.3 电脑完整演示：把整个手机网站实时显示到电脑（无需转接器）

手机端不仅发送**检测画布**（摄像头视频 + 检测框 + 类别/距离标签 + 三区分隔线），
还会发送网站状态（导航状态、FPS、风险等级、视频源、播报频率、校准状态、
最近 10 条语音日志等）。电脑 `/monitor` 用这些数据实时还原**完整的声径网站**：

- 顶部品牌、运行状态、推理后端、FPS、最高风险；
- 实时检测画面（手机检测画布，含检测框与距离）；
- 完整的控制面板（视频源、语音频率、1.5 米校准、电脑监看、主按钮高亮）；
- 实时播报日志、安全使用提示和局域网隐私说明。

电脑上的控制按钮是**只读**的，操作仍要在手机上完成。推理、摄像头、测距和语音
都运行在手机上，电脑只负责显示，因此这种“完整网站镜像”不使用转接器或采集卡。

1. 电脑保持服务运行：`npm run dev -- --host 0.0.0.0`（或 `npm run preview -- --host 0.0.0.0`）。
2. 手机打开 `https://<电脑局域网IP>:5173/`，点击“开启语音导航”。
3. 在手机控制面板滚动到 **“04 电脑监看”**，点击 **“开启电脑监看”**。手机页面会显示电脑监看地址。
4. 在电脑浏览器打开：
   ```text
   https://localhost:5173/monitor
   ```
   如果电脑和手机使用的是不同主机，则用手机页面显示的地址，例如：
   ```text
   https://192.168.1.23:5173/monitor
   ```
5. 电脑会自动显示完整网站。点击 **“全屏”**（快捷键 `F`）进入演示全屏，只保留网站本身，按 `Esc` 退出。
6. 手机停止监看、暂停语音导航、切换信号源或网页被关闭时，电脑页面会自动清空，回到等待状态。

工作原理：

- `vite.config.ts` 内置一个局域网内存中继：
  - `/api/monitor/frame`：手机约每 250ms 发送一张最新检测 JPEG，电脑用 ETag 轮询；
  - `/api/monitor/state`：网站状态约每 650ms 更新一次，让 FPS、风险、日志和控制面板高亮持续同步。
- 服务端只保留最新一帧和最新状态，不录制、不落盘；手机停止监看时立即清除。
- 电脑显示的是**网站界面的完整实时重建**，不是手机操作系统或 Safari 浏览器界面的录屏。
  iOS 不允许普通网页抓取整个手机屏幕；如果要显示真正的手机系统画面（包括地址栏、其他 App），
  仍需要使用 AirPlay / USB-C 采集卡等系统级投屏方案。需要展示本网站的全部效果时，当前镜像页即可。

限制：

- 电脑完整演示必须通过 `npm run dev` 或 `npm run preview` 启动（中继服务随它们提供）。把 `dist/` 放在普通纯静态服务器上时，监看按钮会显示“服务未启用”。
- 手机必须停留在声径页面并保持屏幕亮起；页面会尝试申请 Screen Wake Lock，但浏览器或低电量模式可能拒绝，仍请手动保持屏幕常亮。
- 手机忙于推理时，JPEG 帧率可能临时降低；网站状态会继续刷新，电脑会在数秒无新帧后才显示“信号暂停”。
- 该监看接口没有账号体系，只适合可信局域网。不要把 5173 端口直接暴露到公网。
- 若场地 Wi-Fi 启用了客户端隔离，手机和电脑互相无法访问；请换用不隔离的局域网，或用手机热点让电脑加入后重新启动服务。

---

## 5. 使用方式

1. **开启语音导航**：点击底部整宽大按钮。开启后会播放“语音导航已开启”反馈并开始检测。
2. **暂停**：再次点击主按钮，立即停止检测与语音，释放摄像头轨道和逐帧 Tensor 资源。文件/演示视频会暂停播放。
3. **切换信号源**：控制面板“视频信号源”中可选摄像头、上传视频、内置演示。切换时自动暂停旧源并按需继续导航。
4. **播报频率**：
   - 精简：队列间隔 4.5s；
   - 标准：队列间隔 2.8s（默认）；
   - 高频：队列间隔 1.2s。
   - 安全去重规则在所有档位保持一致：同一 `trackId` 4 秒内且距离变化小于 0.5m 不重复播报。
5. **1.5 米校准**：
   - 开启导航，把目标放在正前方约 1.5m；
   - 等画面出现检测框后点击“1.5 米基准校准”；
   - 应用会选正前方检测框中最大的目标，用该类别先验高度反推 `focalLengthPx`，并保存到 `localStorage` 的 `soundpath.focalLengthPx.v1`；
   - 重新加载后仍生效；点击“重置”恢复 60° 视场角的默认值；
   - 若正前方目标明显不在 1.5m 附近，或检测框异常，应用会拒绝本次校准，避免污染测距。
6. **电脑完整演示**：开启语音导航后，在控制面板中开启“电脑监看”，同一局域网电脑的 `/monitor` 会实时显示完整手机网站界面与数据。详见 4.3 节。
7. **日志**：右侧（手机在下方）的实时播报日志保留最近 10 条，包含时间、风险级别、方位、类别、距离和触发原因。可折叠、可清空。

> 建议首次在熟悉环境内测试音量、语音音色与 1.5 米校准。使用耳机时请保留一只耳朵感知环境。本工具不能替代盲杖、导盲犬或人工引导。

---

## 6. 算法与参数

### 6.1 图像预处理与 YOLOv8 解析

- 视频帧按 **letterbox** 等比缩放放入 `640×640`，RGB → NCHW，像素值归一化到 `[0,1]`，空白填充 `#727272`。
- 支持两种 YOLOv8 输出布局：
  - `[1, 84, 8400]`：属性优先，索引 `attribute × 8400 + anchor`（当前模型的布局）；
  - `[1, 8400, 84]`：锚点优先。
- 只提取以下 13 个 COCO 类别，并映射为中文：

  | COCO id | 英文 | 中文 | 先验高度 |
  | --- | --- | --- | --- |
  | 0 | person | 行人 | 1.70 m |
  | 1 | bicycle | 自行车 | 1.10 m |
  | 2 | car | 汽车 | 1.50 m |
  | 3 | motorcycle | 摩托车 | 1.10 m |
  | 5 | bus | 公交车 | 3.00 m |
  | 7 | truck | 卡车 | 3.00 m |
  | 9 | traffic light | 红绿灯 | 1.00 m |
  | 10 | fire hydrant | 消防栓 | 0.75 m |
  | 13 | bench | 长椅 | 0.75 m |
  | 16 | dog | 犬只 | 0.60 m |
  | 24 | backpack | 背包 | 0.75 m |
  | 28 | suitcase | 行李箱 | 0.75 m |
  | 56 | chair | 椅子 | 0.90 m |

- 置信度过滤后做 **类别内 NMS**：`confThreshold=0.45`、`iouThreshold=0.45`。
- `traffic light`、`dog` 等类别的物理高度变化较大，结果应视为辅助估计。

### 6.2 单目测距与校准

小孔成像：

```text
D = (H_real × focalLengthPx) / h_pixel
```

项目统一以 **720p 参考画面**保存 `focalLengthPx`，因此 720p 摄像头、480p 上传视频与 1080p 视频共享同一个相机焦距参数：

```text
h_pixel@720 = normalizedBoxHeight × 720
D = H_real × focalLengthPx / h_pixel@720
```

- 默认垂直视场角：`FOV = 60°`
- 默认焦距：`720 / 2 / tan(30°) ≈ 623.54 px`
- 1.5m 校准反推：
  ```text
  focalLengthPx = 1.5 × h_pixel@720 / H_real
  ```
- 合理的手机焦距被限制在 `200–5000px`；若当前正前方目标按默认焦距估算不在 0.35–4.5m，则拒绝校准并提示先走近目标或重置。

### 6.3 方位、追踪与 TTC

- 方位：根据框中心点 `x / frameWidth` 落点判断左前方/正前方/右前方。
- 追踪：按类别匹配，IoU 阈值 0.3；连续未匹配超过 8 帧或 1.5s 后淘汰轨迹。所有帧结果都分配稳定 `trackId`。
- 距离平滑：EMA；速度：对最近约 2.2s 的距离轨迹做最小二乘线性拟合，取负斜率并限幅，避免相邻帧框高抖动造成误报。
- `TTC = 平滑距离 / 正向逼近速度`；仅在速度大于 0.2m/s 且历史长度至少 350ms 时提供，TTC<2.0s 判为高危。

### 6.4 三级风险

| 等级 | 条件 | 视觉 | 语音 |
| --- | --- | --- | --- |
| 一级高危（红） | 正前方 <1.2m，或任意方位 TTC<2.0s 且正在逼近 | 红色框 + 双高频音 + 震动 | 取消当前低优先级播报并立即插队 |
| 二级中危（琥珀） | 距离 1.2–3.0m；侧前方 <1.2m 也按中危提醒 | 琥珀色框 | 按距离由近到远排队 |
| 三级低危（青） | >3.0m | 青色框 | 不播报，仅标注 |

触发原因会写入日志，例如：

- `正前方仅 1.0m（低于 1.2m）`
- `快速逼近，TTC 1.4s`
- `处于 1.2–3.0m 预警范围（2.2m）`

### 6.5 中文 TTS 调度

- 语言 `zh-CN`，默认语速 `1.25×`，优先选择名称中带 Xiaoxiao / Xiaoyi / Huihui / Ting / Female 等特征的中文女声，否则回退到首个中文音色。
- 高危播报示例：`注意！正前方 1.0 米，行人`
- 中危播报示例：`左前方 2.2 米，自行车`
- 高危时调用 `speechSynthesis.cancel()` 打断当前低优先级播报，并同时触发 Web Audio 双音和震动。
- 去重键为 `trackId`：**4 秒内且距离变化 <0.5m 不再接受新播报**；距上次播报超过 4 秒或距离变化达到 0.5m 才允许。
- 低危不会进入调度器。日志按“触发”记录，最多保留 10 条。

---

## 7. 无障碍、隐私与资源释放

- 深色高对比设计，主操作按钮 96px，触控目标大。
- 所有按钮都有完整中文 `aria-label`；来源切换、频率切换使用 `aria-pressed`；风险/引擎状态使用 `aria-live="polite"`；Canvas 提供动态画面文字摘要。
- 可跳过导航的键盘链接、可见焦点环、支持 `prefers-reduced-motion`。
- 摄像头画面只进入内存中的 Canvas 与 ONNX Tensor，不会发出网络请求。
- 暂停、切换源和卸载时：
  - `MediaStream.getTracks().forEach(track => track.stop())`；
  - `video.srcObject = null`；
  - `URL.revokeObjectURL`；
  - 当前 ONNX Tensor 解除引用，释放预处理画布缓存；
  - SpeechSynthesis 队列清空并取消；
  - ONNX `InferenceSession.release()` 在卸载/重载模型时调用。

---

## 8. 模型准备、构建与部署

### 8.1 模型文件

- 路径：`public/models/yolov8n.onnx`
- 真实来源：Hugging Face `kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx`
- 大小：12,851,145 字节
- SHA-256：
  ```text
  013a98f3bc0264a3d793ef29ccbd178ceb0bbb86bc12ff3510273ce85b1c4526
  ```
- 自动下载：
  ```bash
  npm run download:model
  npm run download:model -- --force
  ```
- 若 hf-mirror 不可达，脚本会依次尝试 Hugging Face 官方域名和另一个模型仓库；也可以指定自己的镜像：
  ```bash
  # macOS / Linux / Git Bash
  YOLO_MODEL_URL="https://你的镜像/yolov8n.onnx" npm run download:model -- --force

  # Windows PowerShell
  $env:YOLO_MODEL_URL = "https://你的镜像/yolov8n.onnx"; npm run download:model -- --force

  # Windows cmd
  set YOLO_MODEL_URL=https://你的镜像/yolov8n.onnx && npm run download:model -- --force
  ```
- 项目已附带模型；`npm run download:model` 在文件存在且大小正常时会跳过。需要强制刷新时使用 `-- --force`。
- 手动放置模型：下载后命名为 `yolov8n.onnx`，覆盖到 `public/models/yolov8n.onnx` 即可。
- 备用手动来源：
  - https://hf-mirror.com/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx
  - https://huggingface.co/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx
  - https://hf-mirror.com/salim4n/yolov8n-detect-onnx/resolve/main/yolov8n-onnx-web/yolov8n.onnx

#### 精准模式模型（YOLOv8s）

- 路径：`public/models/yolov8s.onnx`
- 来源：Hugging Face `orirdx/yolov8s-coco-onnx` 中的 `coco_yolov8s.onnx`
  - https://huggingface.co/orirdx/yolov8s-coco-onnx
  - https://hf-mirror.com/orirdx/yolov8s-coco-onnx/resolve/main/coco_yolov8s.onnx
- 大小：44,869,837 字节
- SHA-256：
  ```text
  ae692a2cd19059a9e4b76427ecefe910d430acf89e3291906743af007b119d5b
  ```
- 已用 ONNX 元数据验证：Ultralytics YOLOv8s、COCO 80 类、输入 `1×3×640×640`、输出 `1×84×8400`、`end2end=False`。
- 项目已附带该模型；若文件缺失，`setup-assets` 会提示精准模式不可用，但应用仍可用极速模式运行。

#### 关于“再用现场数据训练”

当前两种模型都是 **COCO 通用预训练模型**，不是用本项目的真实使用场景微调出来的。
把 n 换成 s 可以提高通用检测能力，但不能凭空解决特定场景中的漏检或类别错误。
如果要在实际路线中继续提升，需要：

1. 采集真实现场图像/视频，尤其是当前漏检、误检、遮挡、逆光、台阶和室内场景；
2. 给目标画框并标注类别（建议至少数百到上千张有代表性样本）；
3. 在带 GPU 的环境中基于 YOLOv8s 做微调、划分验证集并看 mAP/召回率；
4. 导出为 640×640、非端到端、`1×84×8400` 的 ONNX，再替换 `public/models/yolov8s.onnx`。

没有真实标注数据时，仅靠改阈值或反复导出不能负责任地声称“训练得更准”。

- 使用 AGPL-3.0 的 YOLOv8 权重时请遵守 Ultralytics 许可证，详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

### 8.2 类型检查与生产构建

```bash
npm run typecheck
npm run build
```

构建流程：

```text
node scripts/setup-assets.mjs --quiet
tsc -b
vite build
```

产物在 `dist/`，包含模型、内置演示视频、WASM 运行时与静态资源。`vite.config.ts` 设置了 COOP/COEP 以启用 WASM 多线程；若部署平台不支持这些响应头，应用会自动以单线程 WASM 工作（首次加载页面时 `crossOriginIsolated` 为 false 时 `onnxruntime-web` 的线程数被设为 1）。

静态服务器还需要：

- 为 `.wasm` 返回 `application/wasm`；
- 启用 HTTPS（手机摄像头必需）；
- 建议配置响应头：
  ```text
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  ```

本地预览：

```bash
npm run preview -- --host 0.0.0.0
```

预览地址通常是 `https://localhost:4173/`（`@vitejs/plugin-basic-ssl` 同样作用于 preview server）；手机访问方式同上。生产环境建议用 Nginx/Caddy/Cloudflare 等可信 HTTPS。

---

## 9. 常见问题

### 手机打开后没有摄像头画面

1. 确认地址以 `https://` 开头；
2. 在证书警告页选择继续访问，并确认页面没有继续显示“不是 HTTPS”提示；
3. 检查浏览器是否已授权摄像头；
4. 检查电脑防火墙是否拦截 5173 端口；
5. 确认手机和电脑在同一网络且未启用隔离（部分公共 Wi-Fi 会隔离客户端）。

### 控制台提示 WebGPU 不可用

正常的自动回退行为。应用会继续使用 WASM，并将在顶部显示 `WASM`，同时以 toast 提醒。Chrome/Edge 的部分版本或没有 GPU 暴露的环境（如 headless 浏览器）会如此。

### 距离明显不准

单目测距依赖：
- 目标类别的先验高度；
- 1.5 米校准；
- 目标不被遮挡、姿态正常；
- 手机镜头没有数码变焦/超广角切换。

请先校准并只把距离作为辅助信息。不要仅凭播报作出穿越马路的判断。

### 语音没有声音

- 检查系统媒体音量和浏览器站点声音权限；
- 部分浏览器只有在用户点击后才会允许语音合成，请先点击“开启语音导航”；
- iOS 的屏幕使用时间/静音开关可能影响浏览器语音，请连接耳机测试；
- 浏览器语音合成音色由系统提供，不同设备的中文女声名称会不同。

### 构建时 Node 版本报错

使用 Node >= 20.19（推荐 Node 22/24）并清理旧 `node_modules` 后重新 `npm install`。

---

## 10. 验收与已验证项目

- `npm run typecheck` 通过，`npm run build` 零 TypeScript 错误、零打包错误。
- 在真实 Chrome + 真实 YOLOv8 ONNX 模型下验证：
  - 摄像头后置画面启动；
  - 内置街景视频逐帧推理，能输出多名行人；
  - 单目距离、追踪和日志真实变化；
  - 1.5 米校准写入 `localStorage`，复位恢复正常；
  - 暂停后 MediaStream 轨道被释放；
  - WebGPU 不可用时自动回退 WASM；
  - 无未处理的浏览器异常。
- 算法单元检查覆盖：NMS、默认/校准焦距、风险级别、TTC、去重、0.5m 变化放行、4s 冷却、高危取消并抢占中优先级语音。
- 实际语音合成事件验证：用户点击后，静音 prime、启动播报、推理后的障碍物播报均能依次进入 `SpeechSynthesis` 队列并触发 `start/end` 事件。
- WebGPU 与 WASM 两种后端都完成了真实模型加载和真实推理验证；无 GPU 的 headless 环境会自动显示 WASM，WebGPU 可用环境会显示 WebGPU。
- 极速/精准切换已验证：切到 YOLOv8s 后会暂停导航、重新加载 42.8 MB 模型并持久化选择；同一 headless WASM 环境下约从 9 FPS 降至 2 FPS，因此默认保持极速、精准作为显式选项。
- 电脑完整演示端到端验证：手机开启语音导航 → 开启监看 → 电脑 `/monitor` 显示完整网站（状态栏、实时画面、控制面板、FPS/风险、日志、安全提示）；暂停手机导航后电脑自动回到等待状态。电脑全屏模式仅保留完整网站，控制面板为只读。

---

## 11. 多设备启动速查

```bash
# 首次
cd soundpath
npm install

# 开发（HTTPS + 局域网）
npm run dev -- --host 0.0.0.0
# 手机访问终端打印的 https://<局域网IP>:5173

# 构建
npm run build

# 本地预览
npm run preview -- --host 0.0.0.0
```

---

## 12. 免责声明

本项目是出行辅助与教学/研究原型，不构成医疗器械或安全认证产品。环境光线、遮挡、逆光、雨雾、非标准目标、单目距离先验和浏览器兼容性都会造成漏检或误报。请始终使用盲杖、导盲犬或合适的人工协助，并以真实环境判断为准。
