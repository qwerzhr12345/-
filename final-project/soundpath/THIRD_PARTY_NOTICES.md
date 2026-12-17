# 第三方资源说明

## YOLOv8 COCO ONNX 模型

本项目同时使用两个 Ultralytics 官方导出的真实 COCO 检测模型，由用户在控制面板中选择：
默认的极速 YOLOv8n，以及可选的精准 YOLOv8s。

### YOLOv8n（极速模式）

- 文件：`public/models/yolov8n.onnx`
- 来源：`kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx`（Hugging Face）
  - https://huggingface.co/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx
  - 镜像下载：https://hf-mirror.com/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx
- 模型元数据：Ultralytics YOLOv8n，COCO 80 类，输入 `1×3×640×640`，输出 `1×84×8400`，非端到端（需要项目内 NMS）。
- SHA-256：`013a98f3bc0264a3d793ef29ccbd178ceb0bbb86bc12ff3510273ce85b1c4526`
- Ultralytics YOLOv8 采用 AGPL-3.0 许可证：https://github.com/ultralytics/ultralytics/blob/main/LICENSE
- 若将本项目用于分发或商业部署，请自行评估 AGPL-3.0 义务，或向 Ultralytics 获取商业授权。

备用可用权重（脚本也支持并校验）：
- `salim4n/yolov8n-detect-onnx`：`yolov8n-onnx-web/yolov8n.onnx`
  - SHA-256：`162ec5e9d2886fc411e4b81811c731e81a72c8f85571de1e0ab040833d92d4f2`

### YOLOv8s（精准模式）

- 文件：`public/models/yolov8s.onnx`
- 来源：Hugging Face `orirdx/yolov8s-coco-onnx` 中的 `coco_yolov8s.onnx`
  - https://huggingface.co/orirdx/yolov8s-coco-onnx
  - 镜像：https://hf-mirror.com/orirdx/yolov8s-coco-onnx/resolve/main/coco_yolov8s.onnx
- 模型元数据：Ultralytics YOLOv8s，COCO 80 类，输入 `1×3×640×640`，输出 `1×84×8400`，非端到端（需要项目内 NMS）。
- SHA-256：`ae692a2cd19059a9e4b76427ecefe910d430acf89e3291906743af007b119d5b`
- 与 YOLOv8n 一样采用 Ultralytics AGPL-3.0 许可证；商业分发前请自行评估或获取商业授权。

## ONNX Runtime Web

- npm 包：`onnxruntime-web@1.22.0`
- 许可证：MIT
- 来源：https://github.com/microsoft/onnxruntime

构建时把 `onnxruntime-web/dist` 中的 WASM/JSEP 运行时复制到 `public/ort/`，保证模型推理资源不依赖外部 CDN。

## 内置街景演示视频

- 文件：`public/test-videos/street-walk.mp4`
- 来源：Hugging Face 数据集 `parsafaramarzi/Small-Crowd-and-Traffic-Video-Footages` 中的 `crowd03.mp4`
  - https://huggingface.co/datasets/parsafaramarzi/Small-Crowd-and-Traffic-Video-Footages
- 用途：无摄像头环境下的一键演示素材，应用仍然用真实 YOLOv8 模型对视频逐帧推理。
- 素材只包含多位在真实街道行走的行人；如用于公开商业发布，请再次确认原始素材的授权。

## 字体与图标

界面使用系统字体栈，不下载第三方字体。图标为项目内手绘 SVG。YOLOv8 名称与相关商标归其各自权利人所有。
