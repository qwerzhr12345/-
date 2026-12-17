import type { HighestRisk, SpeechFrequency } from '../types';

export interface RiskPresentation {
  label: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
  dotClass: string;
  canvasColor: string;
  softCanvasColor: string;
}

export const RISK_PRESENTATION: Readonly<Record<HighestRisk, RiskPresentation>> = {
  high: {
    label: '高危',
    textClass: 'text-danger',
    borderClass: 'border-danger/40',
    bgClass: 'bg-danger/10',
    dotClass: 'bg-danger',
    canvasColor: '#ff4d5e',
    softCanvasColor: 'rgba(255, 77, 94, 0.10)',
  },
  medium: {
    label: '中危',
    textClass: 'text-warning',
    borderClass: 'border-warning/40',
    bgClass: 'bg-warning/10',
    dotClass: 'bg-warning',
    canvasColor: '#fbbf24',
    softCanvasColor: 'rgba(251, 191, 36, 0.10)',
  },
  low: {
    label: '低危',
    textClass: 'text-lowrisk',
    borderClass: 'border-lowrisk/40',
    bgClass: 'bg-lowrisk/10',
    dotClass: 'bg-lowrisk',
    canvasColor: '#22d3ee',
    softCanvasColor: 'rgba(34, 211, 238, 0.10)',
  },
  safe: {
    label: '安全',
    textClass: 'text-safe',
    borderClass: 'border-safe/40',
    bgClass: 'bg-safe/10',
    dotClass: 'bg-safe',
    canvasColor: '#4ade80',
    softCanvasColor: 'rgba(74, 222, 128, 0.09)',
  },
};

export const FREQUENCY_LABELS: Readonly<Record<SpeechFrequency, string>> = {
  high: '高频',
  standard: '标准',
  low: '精简',
};

export const FREQUENCY_DESCRIPTIONS: Readonly<Record<SpeechFrequency, string>> = {
  high: '队列间隔 1.2 秒，适合复杂路口',
  standard: '队列间隔 2.8 秒，日常推荐',
  low: '队列间隔 4.5 秒，降低听觉负担',
};

export function formatLogTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(timestamp));
  } catch {
    const date = new Date(timestamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  }
}

export function formatFocalLength(focalLengthPx: number): string {
  return `${Math.round(focalLengthPx)}px`;
}

export function maskFileName(fileName: string): string {
  return fileName.length > 26 ? `${fileName.slice(0, 23)}…` : fileName;
}
