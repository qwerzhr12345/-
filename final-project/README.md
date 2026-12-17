# 声径 SoundPath · 深度学习实验期末项目

![电脑端完整网站镜像](screenshots/01_电脑端完整网站镜像_1440x1000.png)

> 把真实 YOLOv8 放进手机浏览器，用“检测框 + 单目测距 + 三区风险 + 中文语音 + 电脑整站镜像”把前方三米内的危险提前说出来。

作者：朱泓睿（0242122933）  
课程：深度学习实验（2026 秋）

## 演示素材

- **[观看 45 秒演示视频（MP4）](demo.mp4)** · [视频说明](demo-notes.md)
- [下载完整展示素材包（ZIP，约 7.5MB）](SoundPath_展示素材包.zip)
- [项目简介与亮点（可直接用于展示网页）](01_项目简介与亮点.md)
- [完整源码与本地运行说明](soundpath/)

### 核心截图

| 电脑端完整网站镜像 | 手机端实时避障 |
|---|---|
| <img src="screenshots/01_电脑端完整网站镜像_1440x1000.png" alt="电脑端完整网站镜像" width="640"> | <img src="screenshots/02_手机端实时避障_1170x2532.png" alt="手机端实时避障" width="250"> |

其他截图：

- [模型选择与电脑监看（完整控制面板长图）](screenshots/03_模型选择与电脑监看_1425x1952.png)
- [风险分级与语音日志（放大截图）](screenshots/04_风险分级与语音日志_900x1000.png)

### 演示视频说明

45 秒视频使用**项目实际运行界面的截图**剪辑，中文旁白为后期合成，不是手机实时系统录音。
浏览器中的实际系统语音在手机端运行时播放；如果展示网页需要“真机录屏原声”，请用手机重新录制同名 MP4 替换。
详见 [demo-notes.md](demo-notes.md)。

## 项目背景与解决的痛点

普通地图只解决“往哪走”，视障者更难判断前方三米是否有行人、车辆或台阶。声径用手机摄像头和端侧 AI 实时识别目标、估计距离并语音提醒，为出行增加一层提前预警。

## 核心功能

1. **端侧实时检测**：真实 YOLOv8n / YOLOv8s COCO ONNX 模型在浏览器内运行；输入 640×640，输出 `1×84×8400`；从 COCO 80 类中筛选 13 类出行相关目标（行人、自行车、汽车、摩托车、公交车、卡车、红绿灯、消防栓、长椅、犬只、背包、行李箱、椅子），类别内 NMS（置信度 0.45，IoU 0.45）。
2. **单目测距与校准**：小孔成像 `D = H_real × focalLengthPx / h_pixel`，类别先验高度 + 检测框高度；默认 60° 垂直视场角，约 624px 焦距；支持 1.5 米基准校准并保存到 `localStorage`。
3. **目标跟踪与三区风险**：IoU 多目标跟踪、最小二乘拟合接近速度、TTC；左前方 `[0, 0.35)`、正前方 `[0.35, 0.65]`、右前方 `(0.65, 1]`；正前方 <1.2m 或 TTC <2.0s 为高危，1.2–3.0m 为中危，>3m 只画框不播报。
4. **中文语音调度与电脑整站镜像**：中文女声 1.25×；高危抢占、中危按距离排队；同一目标 4s 内且距离变化 <0.5m 不重复；档位间隔 1.2s / 2.8s / 4.5s；手机计算，电脑 `/monitor` 通过局域网只读还原完整手机网站（状态栏、检测画面、控制面板、FPS、风险、语音日志）。

## 技术栈

| 层级 | 实现 |
|---|---|
| 模型 | YOLOv8n（极速）/ YOLOv8s（精准），COCO 预训练，640×640 |
| 模型结构 | C2f 主干、PAN-FPN 多尺度融合、解耦式 anchor-free 检测头 |
| 推理框架 | `onnxruntime-web@1.22.0`，WebGPU 优先，失败回退 WASM |
| 前端 | React 19 + TypeScript 5.9 + Vite 7 + Tailwind CSS 3.4 |
| 视觉/交互 | Canvas 2D、MediaDevices、Web Speech、Web Audio、Vibration、Screen Wake Lock |
| 本地服务 | Vite dev/preview 的局域网中继：JPEG 帧（ETag/304）+ 网站状态 JSON；只保留最新数据，不落盘 |

模型文件：`soundpath/public/models/yolov8n.onnx`（约 12.3MB）、`yolov8s.onnx`（约 42.8MB）。均为 Ultralytics 官方导出的非端到端 COCO 模型；模型与 ORT 运行时已随仓库提交，安装依赖后可直接运行。

## 性能与验证

测试条件：Chrome headless、390×844 手机视口、WASM 后端（测试机无可用 GPU）、内置街景视频；FPS 是包含预处理、ONNX 推理、后处理和 Canvas 绘制的检测环路帧率。

| 指标 | 结果 |
|---|---|
| COCO mAP@0.5:0.95（官方模型级指标） | YOLOv8n 37.3；YOLOv8s 44.9 |
| 检测环路 FPS | YOLOv8n 约 9.2 FPS；YOLOv8s 约 2.2 FPS |
| 单帧检测环路耗时（由 FPS 折算） | 约 109ms / 约 455ms |
| 检测类别 | 13 类 |
| 语音去重 | 4s 冷却，距离变化 ≥0.5m 才再次播报 |
| 语音档位间隔 | 1.2s / 2.8s / 4.5s |
| 电脑端状态同步 | 约 650ms/次；帧发送间隔约 250ms |

说明：

- COCO mAP 是官方模型级指标，不是本项目在真实盲道、室内或弱光场景上的自建数据准确率；项目尚未完成真实场景的独立精度评测。
- WebGPU 可用设备上的 FPS 会高于表中 WASM 结果；iPhone 17 的实际帧率需要在目标设备上复测。
- 电脑端镜像是完整网站界面的实时重建，不是手机系统或 Safari 的录屏；需要真正的系统级投屏时仍需 AirPlay / 采集卡。

## 本地运行

环境：Node.js >= 20.19.0、npm >= 10，现代 Safari / Chrome。

```bash
cd final-project/soundpath
npm install
npm run dev -- --host 0.0.0.0
```

- 手机：终端打印的 Network 地址，例如 `https://<电脑局域网IP>:5173/`
- 电脑监看：`https://localhost:5173/monitor`
- 首次访问需接受自签名证书
- 无摄像头时点击“内置演示 → 一键街景”，再在“04 电脑监看”中开启电脑监看
- 生产构建：`npm run typecheck && npm run build && npm run preview -- --host 0.0.0.0`

电脑整站镜像依赖 `npm run dev` 或 `npm run preview` 提供的本地中继；如果只把 `dist/` 放到普通纯静态托管，手机检测和语音可用，但电脑完整镜像不可用。

## 目录

```
final-project/
├── README.md
├── 01_项目简介与亮点.md
├── demo.mp4                         45 秒演示成片
├── demo-notes.md                    视频制作说明
├── SoundPath_展示素材包.zip          完整提交素材包
├── screenshots/                     4 张核心截图
└── soundpath/                       可运行源码（模型和 ORT 已包含）
    ├── src/
    ├── public/
    ├── scripts/
    ├── package.json
    └── ...
```

## 已知限制

- 模型为 COCO 通用预训练模型，真实盲道、台阶、室内场景仍需采集现场数据做微调。
- 单目测距依赖类别先验高度、视角和遮挡条件，1.5 米校准能改善但不能消除误差。
- 强逆光、遮挡和极低照度可能导致漏检。
- 本应用是辅助预警原型，不能替代盲杖、导盲犬或人工引导。

## 第三方资源

YOLOv8 模型、onnxruntime-web 和内置街景演示视频的来源与许可证见 [THIRD_PARTY_NOTICES.md](soundpath/THIRD_PARTY_NOTICES.md)。Ultralytics YOLOv8 采用 AGPL-3.0 许可证；分发或商业部署前请自行评估相关义务。
