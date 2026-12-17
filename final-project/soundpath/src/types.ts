export type Zone = 'left' | 'center' | 'right';
export type ZoneLabel = '左前方' | '正前方' | '右前方';
export type RiskLevel = 'high' | 'medium' | 'low';
export type HighestRisk = RiskLevel | 'safe';
export type SpeechFrequency = 'high' | 'standard' | 'low';
export type InferenceBackend = 'webgpu' | 'wasm';
export type EngineStatus = 'loading' | 'ready' | 'error';
export type MediaStatus = 'idle' | 'loading' | 'ready' | 'error';
export type MediaKind = 'camera' | 'upload' | 'demo';
export type FacingMode = 'environment' | 'user';
export type DetectionModelTier = 'fast' | 'accurate';

export interface NormalizedBox {
  /** 左上角 x，按画面宽度归一化（0–1）。 */
  x: number;
  /** 左上角 y，按画面高度归一化（0–1）。 */
  y: number;
  width: number;
  height: number;
}

export interface RawDetection {
  classId: number;
  englishName: string;
  label: string;
  confidence: number;
  realHeightM: number;
  box: NormalizedBox;
}

export interface TrackedDetection extends RawDetection {
  trackId: number;
  zone: Zone;
  zoneLabel: ZoneLabel;
  distanceM: number;
  /** 正数表示正在靠近，负数表示远离，单位 m/s。 */
  closingSpeedMps: number;
  /** 预计碰撞时间（秒）；只有轨迹足够稳定且正在靠近时才有值。 */
  ttcSeconds: number | null;
  risk: RiskLevel;
  riskReason: string;
}

export interface AlertLogEntry {
  id: string;
  /** 触发播报时的 Unix 毫秒时间戳。 */
  timestamp: number;
  priority: 'high' | 'medium';
  zoneLabel: ZoneLabel;
  label: string;
  distanceM: number;
  reason: string;
}

export interface EngineState {
  status: EngineStatus;
  backend: InferenceBackend | null;
  /** 0–100，仅用于界面展示。 */
  progress: number;
  stage: string;
  message: string | null;
  fallbackReason: string | null;
}

export interface SpeechFeedback {
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

/**
 * 手机端推送给电脑监看页的网站状态。电脑用它与最新检测帧一起还原完整网站界面，
 * 而不是只显示 Canvas。所有字段都是只读展示数据。
 */
export interface MonitorViewData {
  navActive: boolean;
  fps: number;
  highestRisk: HighestRisk;
  engineStatus: EngineStatus;
  backend: InferenceBackend | null;
  modelTier: DetectionModelTier;
  sourceLabel: string;
  mediaKind: MediaKind;
  mediaStatus: MediaStatus;
  facingMode: FacingMode;
  frequency: SpeechFrequency;
  focalLengthPx: number;
  isCalibrated: boolean;
  voiceName: string | null;
  speechSupported: boolean;
  detectionsCount: number;
  nearestDistanceM: number | null;
  logs: AlertLogEntry[];
}

export interface MonitorRemoteState extends MonitorViewData {
  monitorActive: boolean;
  monitorUrl: string;
  sentAt: number;
}
