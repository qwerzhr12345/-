/**
 * 单目小孔成像测距。
 *
 * 公式：D = (H_real × focalLengthPx) / h_pixel
 *
 * 所有像素高度都按 720p 参考画面归一化，这样同一部手机从 720p 摄像头切到
 * 480p 上传视频时，视觉角度不变、焦距也不变。对当前分辨率的等价做法是：
 *   h_pixel_current = normalizedHeight × frameHeight
 *   focal_current  = focalLengthPx × frameHeight / 720
 * 因此估算结果与分辨率无关。
 */
export const REFERENCE_FRAME_HEIGHT_PX = 720;
export const DEFAULT_VERTICAL_FOV_DEG = 60;
export const DEFAULT_FOCAL_LENGTH_PX =
  REFERENCE_FRAME_HEIGHT_PX / 2 / Math.tan((DEFAULT_VERTICAL_FOV_DEG * Math.PI) / 360);
// 手机摄像头在 720p 参考高度上的焦距通常约为 250–1500px。低于 200px 意味着
// 垂直视场角超过约 84°，几乎不可能是正常的手机后置镜头；这也能拒绝把远处小目标
// 误当作 1.5 米基准产生的异常校准。
export const MIN_FOCAL_LENGTH_PX = 200;
export const MAX_FOCAL_LENGTH_PX = 5000;
export const CALIBRATION_DISTANCE_M = 1.5;
export const FOCAL_STORAGE_KEY = 'soundpath.focalLengthPx.v1';

export function focalLengthFromVerticalFov(
  fovDeg: number = DEFAULT_VERTICAL_FOV_DEG,
  frameHeightPx: number = REFERENCE_FRAME_HEIGHT_PX,
): number {
  return frameHeightPx / 2 / Math.tan((fovDeg * Math.PI) / 360);
}

export function isValidFocalLength(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= MIN_FOCAL_LENGTH_PX &&
    value <= MAX_FOCAL_LENGTH_PX
  );
}

export function roundFocalLength(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 优先读取本地持久化的校准焦距；非法值自动回退到 60° 垂直视场角计算结果。
 */
export function loadStoredFocalLength(): number {
  if (typeof window === 'undefined') return roundFocalLength(DEFAULT_FOCAL_LENGTH_PX);
  try {
    const raw = window.localStorage.getItem(FOCAL_STORAGE_KEY);
    if (!raw) return roundFocalLength(DEFAULT_FOCAL_LENGTH_PX);
    const parsed = Number.parseFloat(raw);
    return isValidFocalLength(parsed) ? roundFocalLength(parsed) : roundFocalLength(DEFAULT_FOCAL_LENGTH_PX);
  } catch {
    return roundFocalLength(DEFAULT_FOCAL_LENGTH_PX);
  }
}

export function saveStoredFocalLength(focalLengthPx: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FOCAL_STORAGE_KEY, String(roundFocalLength(focalLengthPx)));
  } catch {
    // 隐私模式或 Storage 被禁用时仍允许本次运行使用，界面会给出提示。
  }
}

export function clearStoredFocalLength(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(FOCAL_STORAGE_KEY);
  } catch {
    // 忽略存储不可用。
  }
}

/**
 * 基础小孔成像公式，像素高度与焦距必须处于同一参考分辨率。
 * 返回米；非法输入返回 null。
 */
export function estimateDistanceFromPixelHeight(
  realHeightM: number,
  boxHeightPx: number,
  focalLengthPx: number,
): number | null {
  if (
    !Number.isFinite(realHeightM) ||
    realHeightM <= 0 ||
    !Number.isFinite(boxHeightPx) ||
    boxHeightPx <= 0 ||
    !Number.isFinite(focalLengthPx) ||
    focalLengthPx <= 0
  ) {
    return null;
  }

  const distanceM = (realHeightM * focalLengthPx) / boxHeightPx;
  if (!Number.isFinite(distanceM) || distanceM <= 0) return null;

  // 行人检测框可能只有几个像素高，极端外推没有实际参考价值。
  return Math.min(100, Math.max(0.1, distanceM));
}

/**
 * 使用归一化框高与 720p 参考焦距估算距离。
 */
export function estimateDistanceFromBox(
  realHeightM: number,
  normalizedBoxHeight: number,
  focalLengthPxAt720: number,
): number | null {
  const boxHeightPx = normalizedBoxHeight * REFERENCE_FRAME_HEIGHT_PX;
  return estimateDistanceFromPixelHeight(realHeightM, boxHeightPx, focalLengthPxAt720);
}

/**
 * 1.5 米基准校准：当已知目标实际距离为 1.5m 时，根据其像素高度反推焦距。
 *   focal = D × h_pixel / H_real
 * 超出合理范围（模型框异常）时返回 null。
 */
export function focalLengthFromCalibration(
  normalizedBoxHeight: number,
  realHeightM: number,
  calibrationDistanceM: number = CALIBRATION_DISTANCE_M,
): number | null {
  if (
    !Number.isFinite(normalizedBoxHeight) ||
    normalizedBoxHeight <= 0 ||
    !Number.isFinite(realHeightM) ||
    realHeightM <= 0 ||
    !Number.isFinite(calibrationDistanceM) ||
    calibrationDistanceM <= 0
  ) {
    return null;
  }

  const boxHeightPx = normalizedBoxHeight * REFERENCE_FRAME_HEIGHT_PX;
  const focal = (calibrationDistanceM * boxHeightPx) / realHeightM;
  if (!isValidFocalLength(focal)) return null;
  return roundFocalLength(focal);
}

export function formatDistance(distanceM: number): string {
  if (!Number.isFinite(distanceM)) return '—';
  return `${distanceM.toFixed(1)}m`;
}
