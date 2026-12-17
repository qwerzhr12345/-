import type { RiskLevel, Zone, ZoneLabel } from '../types';

export const ZONE_LABELS: Readonly<Record<Zone, ZoneLabel>> = {
  left: '左前方',
  center: '正前方',
  right: '右前方',
};

/**
 * 将目标框中心 x 按画面宽度比例划分为三个方位：
 * [0, 0.35) 左前方，[0.35, 0.65] 正前方，(0.65, 1] 右前方。
 */
export function classifyZone(centerXNormalized: number): Zone {
  if (centerXNormalized < 0.35) return 'left';
  if (centerXNormalized <= 0.65) return 'center';
  return 'right';
}

export interface RiskInput {
  zone: Zone;
  distanceM: number;
  ttcSeconds: number | null;
  closingSpeedMps: number;
}

export interface RiskResult {
  level: RiskLevel;
  reason: string;
}

const HIGH_DISTANCE_M = 1.2;
const MEDIUM_DISTANCE_M = 3.0;
const TTC_EMERGENCY_SECONDS = 2.0;
const MIN_APPROACH_SPEED_MPS = 0.2;

/**
 * 三级风险评估。
 *
 * - 一级高危：正前方 < 1.2m，或任意方位正在快速逼近且 TTC < 2.0s。
 * - 二级中危：1.2m–3.0m 范围。侧前方 <1.2m 也按中危提醒，避免漏报。
 * - 三级低危：>3m 只绘制，不排队播报。
 */
export function assessRisk(input: RiskInput): RiskResult {
  const { zone, distanceM, ttcSeconds, closingSpeedMps } = input;
  const highReasons: string[] = [];

  if (zone === 'center' && distanceM < HIGH_DISTANCE_M) {
    highReasons.push(`正前方仅 ${distanceM.toFixed(1)}m（低于 1.2m）`);
  }

  if (
    ttcSeconds !== null &&
    Number.isFinite(ttcSeconds) &&
    ttcSeconds < TTC_EMERGENCY_SECONDS &&
    closingSpeedMps > MIN_APPROACH_SPEED_MPS
  ) {
    highReasons.push(`快速逼近，TTC ${ttcSeconds.toFixed(1)}s`);
  }

  if (highReasons.length > 0) {
    return { level: 'high', reason: highReasons.join('；') };
  }

  if (zone !== 'center' && distanceM < HIGH_DISTANCE_M) {
    return {
      level: 'medium',
      reason: `侧前方近距离 ${distanceM.toFixed(1)}m，请留意`,
    };
  }

  if (distanceM <= MEDIUM_DISTANCE_M) {
    return {
      level: 'medium',
      reason: `处于 1.2–3.0m 预警范围（${distanceM.toFixed(1)}m）`,
    };
  }

  return {
    level: 'low',
    reason: '距离超过 3.0m，仅标注不播报',
  };
}

export function highestRiskOf(levels: readonly RiskLevel[]): RiskLevel | 'safe' {
  if (levels.includes('high')) return 'high';
  if (levels.includes('medium')) return 'medium';
  if (levels.includes('low')) return 'low';
  return 'safe';
}

export function riskLabel(risk: RiskLevel | 'safe'): string {
  switch (risk) {
    case 'high':
      return '高危';
    case 'medium':
      return '中危';
    case 'low':
      return '低危';
    default:
      return '安全';
  }
}
