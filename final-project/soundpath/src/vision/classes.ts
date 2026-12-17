export interface TargetClassInfo {
  classId: number;
  englishName: string;
  label: string;
  /** 该类别的先验物理高度（米），用于小孔成像单目测距。 */
  realHeightM: number;
}

/**
 * COCO 80 类顺序。YOLOv8 的 84×8400 输出中，前 4 个通道是 cx/cy/w/h，
 * 随后 80 个通道依次对应此数组的类别索引。
 */
export const COCO_CLASSES = [
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'airplane',
  'bus',
  'train',
  'truck',
  'boat',
  'traffic light',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'bench',
  'bird',
  'cat',
  'dog',
  'horse',
  'sheep',
  'cow',
  'elephant',
  'bear',
  'zebra',
  'giraffe',
  'backpack',
  'umbrella',
  'handbag',
  'tie',
  'suitcase',
  'frisbee',
  'skis',
  'snowboard',
  'sports ball',
  'kite',
  'baseball bat',
  'baseball glove',
  'skateboard',
  'surfboard',
  'tennis racket',
  'bottle',
  'wine glass',
  'cup',
  'fork',
  'knife',
  'spoon',
  'bowl',
  'banana',
  'apple',
  'sandwich',
  'orange',
  'broccoli',
  'carrot',
  'hot dog',
  'pizza',
  'donut',
  'cake',
  'chair',
  'couch',
  'potted plant',
  'bed',
  'dining table',
  'toilet',
  'tv',
  'laptop',
  'mouse',
  'remote',
  'keyboard',
  'cell phone',
  'microwave',
  'oven',
  'toaster',
  'sink',
  'refrigerator',
  'book',
  'clock',
  'vase',
  'scissors',
  'teddy bear',
  'hair drier',
  'toothbrush',
] as const;

/**
 * 出行相关类别及其中文名称、类别先验高度。
 *
 * 高度先验来自常见城市环境中的近似物理尺寸：行人 1.70m、汽车 1.50m、
 * 公交车/卡车 3.00m、自行车/摩托车 1.10m、消防栓/长椅/箱包 0.75m。
 * 红绿灯、犬只和椅子采用保守的近似高度；视觉高度可能包含透视和遮挡误差，
 * 所以测距结果只作为辅助提示，并支持 1.5 米实地校准。
 */
export const TARGET_CLASSES: Readonly<Record<number, TargetClassInfo>> = {
  0: { classId: 0, englishName: 'person', label: '行人', realHeightM: 1.7 },
  1: { classId: 1, englishName: 'bicycle', label: '自行车', realHeightM: 1.1 },
  2: { classId: 2, englishName: 'car', label: '汽车', realHeightM: 1.5 },
  3: { classId: 3, englishName: 'motorcycle', label: '摩托车', realHeightM: 1.1 },
  5: { classId: 5, englishName: 'bus', label: '公交车', realHeightM: 3.0 },
  7: { classId: 7, englishName: 'truck', label: '卡车', realHeightM: 3.0 },
  9: { classId: 9, englishName: 'traffic light', label: '红绿灯', realHeightM: 1.0 },
  10: { classId: 10, englishName: 'fire hydrant', label: '消防栓', realHeightM: 0.75 },
  13: { classId: 13, englishName: 'bench', label: '长椅', realHeightM: 0.75 },
  16: { classId: 16, englishName: 'dog', label: '犬只', realHeightM: 0.6 },
  24: { classId: 24, englishName: 'backpack', label: '背包', realHeightM: 0.75 },
  28: { classId: 28, englishName: 'suitcase', label: '行李箱', realHeightM: 0.75 },
  56: { classId: 56, englishName: 'chair', label: '椅子', realHeightM: 0.9 },
};

export const TARGET_CLASS_IDS: readonly number[] = Object.keys(TARGET_CLASSES).map(Number);

export const TARGET_CLASS_ID_SET: ReadonlySet<number> = new Set(TARGET_CLASS_IDS);

export function getTargetClass(classId: number): TargetClassInfo | null {
  return TARGET_CLASSES[classId] ?? null;
}

export function classIdForEnglishName(name: string): number | null {
  const index = COCO_CLASSES.indexOf(name as (typeof COCO_CLASSES)[number]);
  return index >= 0 ? index : null;
}
