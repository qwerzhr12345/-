import type { NormalizedBox, RawDetection, TrackedDetection } from '../types';
import { estimateDistanceFromBox } from './distanceEstimator';
import { assessRisk, classifyZone, ZONE_LABELS } from './risk';

interface HistorySample {
  t: number;
  distance: number;
}

interface Track {
  id: number;
  classId: number;
  box: NormalizedBox;
  lastSeenAt: number;
  missedFrames: number;
  smoothedDistanceM: number;
  closingSpeedMps: number;
  ttcSeconds: number | null;
  history: HistorySample[];
}

const IOU_MATCH_THRESHOLD = 0.3;
const MAX_MISSED_FRAMES = 8;
const MAX_TRACK_AGE_MS = 1500;
const MAX_HISTORY_MS = 2200;
const MAX_HISTORY_SAMPLES = 12;
const MAX_CLOSING_SPEED_MPS = 25;
const MIN_TTC_SPEED_MPS = 0.2;
const MIN_TTC_HISTORY_MS = 350;

export function boxIoU(a: NormalizedBox, b: NormalizedBox): number {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;

  const intersectionWidth = Math.max(0, Math.min(ax2, bx2) - Math.max(a.x, b.x));
  const intersectionHeight = Math.max(0, Math.min(ay2, by2) - Math.max(a.y, b.y));
  const intersection = intersectionWidth * intersectionHeight;
  if (intersection <= 0) return 0;

  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * 基于帧间 IoU 的轻量多目标追踪器。
 *
 * 同一个 trackId 会连续记录目标距离。速度使用最近轨迹的最小二乘斜率计算，
 * 而不是只看相邻两帧，因此对检测框的像素抖动更稳定。所有输出目标都会带上
 * 方位、估算距离、风险级别与 TTC。
 */
export class SimpleTracker {
  private tracks = new Map<number, Track>();
  private nextTrackId = 1;

  update(
    detections: readonly RawDetection[],
    timestampMs: number,
    focalLengthPxAt720: number,
  ): TrackedDetection[] {
    this.pruneExpiredTracks(timestampMs);

    const matchedTrackIds = new Set<number>();
    const sortedDetections = [...detections].sort((a, b) => b.confidence - a.confidence);
    const results: TrackedDetection[] = [];

    for (const detection of sortedDetections) {
      let bestTrack: Track | null = null;
      let bestIou = IOU_MATCH_THRESHOLD;

      for (const track of this.tracks.values()) {
        if (track.classId !== detection.classId) continue;
        if (matchedTrackIds.has(track.id)) continue;
        if (timestampMs - track.lastSeenAt > MAX_TRACK_AGE_MS) continue;

        const overlap = boxIoU(track.box, detection.box);
        if (overlap >= bestIou) {
          bestIou = overlap;
          bestTrack = track;
        }
      }

      const measuredDistance = estimateDistanceFromBox(
        detection.realHeightM,
        detection.box.height,
        focalLengthPxAt720,
      );
      if (measuredDistance === null) continue;

      const track =
        bestTrack ?? this.createTrack(detection, timestampMs, measuredDistance);

      const previousDistance = track.smoothedDistanceM;
      track.box = detection.box;
      track.classId = detection.classId;
      track.lastSeenAt = timestampMs;
      track.missedFrames = 0;
      // 指数平滑抑制框高抖动；第一帧直接采用实测值。
      track.smoothedDistanceM =
        previousDistance > 0 ? previousDistance * 0.56 + measuredDistance * 0.44 : measuredDistance;

      track.history.push({ t: timestampMs, distance: track.smoothedDistanceM });
      this.trimHistory(track, timestampMs);

      const measuredClosingSpeed = this.estimateClosingSpeed(track.history);
      if (Number.isFinite(measuredClosingSpeed)) {
        track.closingSpeedMps =
          measuredClosingSpeed === 0
            ? track.closingSpeedMps * 0.7
            : track.closingSpeedMps === 0
              ? measuredClosingSpeed
              : track.closingSpeedMps * 0.5 + measuredClosingSpeed * 0.5;
      }

      const ttc =
        track.closingSpeedMps > MIN_TTC_SPEED_MPS
          ? track.smoothedDistanceM / track.closingSpeedMps
          : null;
      track.ttcSeconds = ttc !== null && ttc > 0 && ttc < 60 ? ttc : null;

      matchedTrackIds.add(track.id);

      const centerX = detection.box.x + detection.box.width / 2;
      const zone = classifyZone(centerX);
      const risk = assessRisk({
        zone,
        distanceM: track.smoothedDistanceM,
        ttcSeconds: track.ttcSeconds,
        closingSpeedMps: track.closingSpeedMps,
      });

      results.push({
        ...detection,
        trackId: track.id,
        zone,
        zoneLabel: ZONE_LABELS[zone],
        distanceM: track.smoothedDistanceM,
        closingSpeedMps: track.closingSpeedMps,
        ttcSeconds: track.ttcSeconds,
        risk: risk.level,
        riskReason: risk.reason,
      });
    }

    for (const track of this.tracks.values()) {
      if (!matchedTrackIds.has(track.id)) {
        track.missedFrames += 1;
      }
    }
    this.pruneExpiredTracks(timestampMs);

    return results;
  }

  reset(): void {
    this.tracks.clear();
    this.nextTrackId = 1;
  }

  getActiveTrackCount(): number {
    return this.tracks.size;
  }

  private createTrack(
    detection: RawDetection,
    timestampMs: number,
    distanceM: number,
  ): Track {
    const track: Track = {
      id: this.nextTrackId++,
      classId: detection.classId,
      box: detection.box,
      lastSeenAt: timestampMs,
      missedFrames: 0,
      smoothedDistanceM: distanceM,
      closingSpeedMps: 0,
      ttcSeconds: null,
      history: [],
    };
    this.tracks.set(track.id, track);
    return track;
  }

  private trimHistory(track: Track, timestampMs: number): void {
    while (
      track.history.length > 0 &&
      timestampMs - track.history[0].t > MAX_HISTORY_MS
    ) {
      track.history.shift();
    }
    while (track.history.length > MAX_HISTORY_SAMPLES) {
      track.history.shift();
    }
  }

  private estimateClosingSpeed(history: readonly HistorySample[]): number {
    if (history.length < 3) return 0;
    const first = history[0];
    const last = history[history.length - 1];
    if (last.t - first.t < MIN_TTC_HISTORY_MS) return 0;

    // 最小二乘拟合 d(t) = a + b*t，靠近速度为 -b。
    const n = history.length;
    let sumT = 0;
    let sumD = 0;
    let sumTT = 0;
    let sumTD = 0;
    for (const sample of history) {
      const t = sample.t / 1000;
      sumT += t;
      sumD += sample.distance;
      sumTT += t * t;
      sumTD += t * sample.distance;
    }
    const denominator = n * sumTT - sumT * sumT;
    if (Math.abs(denominator) < 1e-8) return 0;

    const slope = (n * sumTD - sumT * sumD) / denominator;
    const closingSpeed = Math.max(
      -MAX_CLOSING_SPEED_MPS,
      Math.min(MAX_CLOSING_SPEED_MPS, -slope),
    );
    return Math.abs(closingSpeed) < 0.05 ? 0 : closingSpeed;
  }

  private pruneExpiredTracks(timestampMs: number): void {
    for (const [id, track] of this.tracks) {
      const expired =
        track.missedFrames > MAX_MISSED_FRAMES ||
        timestampMs - track.lastSeenAt > MAX_TRACK_AGE_MS;
      if (expired) this.tracks.delete(id);
    }
  }
}
