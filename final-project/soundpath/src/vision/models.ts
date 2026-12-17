import type { DetectionModelTier } from '../types';

export interface DetectionModelInfo {
  tier: DetectionModelTier;
  name: string;
  shortLabel: string;
  file: string;
  detail: string;
  approxSizeMB: number;
}

/**
 * 两个都是 Ultralytics 官方导出的真实 COCO 检测模型，输入 640×640，
 * 输出 1×84×8400（非端到端，使用本项目自己的类别内 NMS）。
 *
 * fast: YOLOv8n，实时优先；accurate: YOLOv8s，识别更准但移动端帧率更低。
 */
export const DETECTION_MODELS: Readonly<Record<DetectionModelTier, DetectionModelInfo>> = {
  fast: {
    tier: 'fast',
    name: 'YOLOv8n',
    shortLabel: '极速',
    file: 'models/yolov8n.onnx',
    detail: '实时优先 · 适合边走边用',
    approxSizeMB: 12.3,
  },
  accurate: {
    tier: 'accurate',
    name: 'YOLOv8s',
    shortLabel: '精准',
    file: 'models/yolov8s.onnx',
    detail: '识别更准 · 帧率较低',
    approxSizeMB: 42.8,
  },
};

export const DEFAULT_MODEL_TIER: DetectionModelTier = 'fast';

export function isDetectionModelTier(value: unknown): value is DetectionModelTier {
  return value === 'fast' || value === 'accurate';
}
