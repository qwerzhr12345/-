import type {
  AlertLogEntry,
  SpeechFrequency,
  ZoneLabel,
} from '../types';

export interface SpeechCandidate {
  trackId: number;
  priority: 'high' | 'medium';
  zoneLabel: ZoneLabel;
  label: string;
  distanceM: number;
  riskReason: string;
  ttcSeconds: number | null;
}

type TaskPriority = 'high' | 'medium' | 'system';

interface SpeechTask {
  id: string;
  priority: TaskPriority;
  trackId: number | null;
  text: string;
  candidate: SpeechCandidate | null;
  createdAt: number;
}

interface DeliveryRecord {
  acceptedAt: number;
  distanceM: number;
}

interface TtsSchedulerOptions {
  frequency?: SpeechFrequency;
  onTriggered?: (entry: AlertLogEntry) => void;
  onHighPriority?: () => void;
}

const DEDUP_COOLDOWN_MS = 4000;
const DEDUP_DISTANCE_DELTA_M = 0.5;
const SPEECH_RATE = 1.25;

const FREQUENCY_GAP_MS: Readonly<Record<SpeechFrequency, number>> = {
  high: 1200,
  standard: 2800,
  low: 4500,
};

function formatSpeechDistance(distanceM: number): string {
  return `${Math.max(0, distanceM).toFixed(1)} 米`;
}

function createTaskId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * 中文 TTS 调度器。
 *
 * 调度规则：
 * - 高危：立即打断低优先级语音、触发提示音/震动回调，并优先播报；
 * - 中危：按距离从近到远排队；
 * - 低危：调用方不会传进来；
 * - 去重：同 trackId 在 4s 冷却内且距离变化 < 0.5m，不再接受播报；
 * - 三档频率仅改变不同播报之间的队列间隔，安全去重阈值保持不变。
 */
export class TtsScheduler {
  private readonly synth: SpeechSynthesis | null;
  private readonly onTriggered?: (entry: AlertLogEntry) => void;
  private readonly onHighPriority?: () => void;
  private readonly voicesChangedHandler = () => this.refreshVoice();

  private frequency: SpeechFrequency;
  private voice: SpeechSynthesisVoice | null = null;
  private highQueue: SpeechTask[] = [];
  private systemQueue: SpeechTask[] = [];
  private normalQueue: SpeechTask[] = [];
  private currentTask: SpeechTask | null = null;
  private currentToken = 0;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private lastAccepted = new Map<number, DeliveryRecord>();
  private queuedTrackIds = new Set<number>();
  private lastSpeechEndedAt = 0;
  private speechPrimed = false;
  private disposed = false;

  constructor(options: TtsSchedulerOptions = {}) {
    this.frequency = options.frequency ?? 'standard';
    this.onTriggered = options.onTriggered;
    this.onHighPriority = options.onHighPriority;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.synth = null;
    } else {
      this.synth = window.speechSynthesis;
      this.refreshVoice();
      try {
        this.synth.addEventListener('voiceschanged', this.voicesChangedHandler);
      } catch {
        // 老旧 Safari 仅支持 onvoiceschanged。
        this.synth.onvoiceschanged = this.voicesChangedHandler;
      }
    }
  }

  get isSupported(): boolean {
    return this.synth !== null && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  getVoiceName(): string | null {
    return this.voice?.name ?? null;
  }

  /**
   * iOS Safari 等浏览器要求 SpeechSynthesis 首次调用发生在用户手势的同步调用栈中。
   * 首次用户操作时播报一句真实短句（而不是 volume=0 的静音 utterance），既给用户
   * “语音已就绪”的确定反馈，也为后续异步推理触发的障碍物播报解锁音频会话。
   */
  prime(): void {
    if (this.speechPrimed || !this.synth || typeof SpeechSynthesisUtterance === 'undefined') {
      return;
    }
    try {
      if (this.synth.paused) this.synth.resume();
      const utterance = new SpeechSynthesisUtterance('语音提示已就绪');
      utterance.lang = 'zh-CN';
      utterance.rate = SPEECH_RATE;
      utterance.pitch = 1.02;
      utterance.volume = 0.9;
      if (this.voice) utterance.voice = this.voice;
      this.synth.speak(utterance);
      this.speechPrimed = true;
    } catch {
      // 不支持时由 isSupported / UI 提示处理。
    }
  }

  setFrequency(frequency: SpeechFrequency): void {
    this.frequency = frequency;
  }

  /**
   * 每帧调用。调度器自行做冷却、去重和音频优先级管理。
   */
  update(candidates: readonly SpeechCandidate[], now: number = Date.now()): void {
    if (this.disposed) return;
    this.pruneDeliveryRecords(now);

    const seenThisFrame = new Set<number>();
    const acceptedHigh: SpeechCandidate[] = [];
    const acceptedMedium: SpeechCandidate[] = [];

    for (const candidate of candidates) {
      if (seenThisFrame.has(candidate.trackId)) continue;
      seenThisFrame.add(candidate.trackId);
      if (this.queuedTrackIds.has(candidate.trackId)) continue;
      if (!this.canAnnounce(candidate.trackId, candidate.distanceM, now)) continue;

      this.lastAccepted.set(candidate.trackId, {
        acceptedAt: now,
        distanceM: candidate.distanceM,
      });
      this.queuedTrackIds.add(candidate.trackId);

      const task = this.createObstacleTask(candidate);
      if (candidate.priority === 'high') {
        this.highQueue.push(task);
        this.highQueue.sort((a, b) => (a.candidate?.distanceM ?? 0) - (b.candidate?.distanceM ?? 0));
        acceptedHigh.push(candidate);
      } else {
        this.normalQueue.push(task);
        this.normalQueue.sort(
          (a, b) => (a.candidate?.distanceM ?? 0) - (b.candidate?.distanceM ?? 0),
        );
        acceptedMedium.push(candidate);
      }

      if (this.onTriggered) {
        const entry: AlertLogEntry = {
          id: createTaskId(),
          timestamp: now,
          priority: candidate.priority,
          zoneLabel: candidate.zoneLabel,
          label: candidate.label,
          distanceM: candidate.distanceM,
          reason: candidate.riskReason,
        };
        try {
          this.onTriggered(entry);
        } catch (error) {
          console.warn('[SoundPath] 播报日志回调失败：', error);
        }
      }
    }

    if (acceptedHigh.length > 0 && this.onHighPriority) {
      for (let i = 0; i < acceptedHigh.length; i += 1) {
        try {
          this.onHighPriority();
        } catch (error) {
          console.warn('[SoundPath] 高优先级提示回调失败：', error);
        }
      }
      this.preemptForHigh();
      return;
    }

    if (this.currentTask === null && acceptedMedium.length > 0) {
      this.scheduleNext(this.nextNormalDelay());
    }
  }

  /** 非障碍物的系统语音（开启/暂停/校准反馈），不写入播报日志。 */
  announceSystem(text: string): void {
    if (this.disposed) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    const task: SpeechTask = {
      id: createTaskId(),
      priority: 'system',
      trackId: null,
      text: trimmed,
      candidate: null,
      createdAt: Date.now(),
    };
    this.systemQueue.push(task);

    if (this.currentTask === null) {
      this.clearGapTimer();
      this.speakNext();
    }
  }

  /** 取消所有播报和等待队列，清理去重记录。用于暂停或切换信号源。 */
  stopAll(): void {
    this.clearGapTimer();
    this.clearWatchdog();
    this.currentToken += 1;
    this.currentTask = null;
    this.highQueue = [];
    this.systemQueue = [];
    this.normalQueue = [];
    this.queuedTrackIds.clear();
    this.lastAccepted.clear();
    this.lastSpeechEndedAt = 0;
    try {
      this.synth?.cancel();
    } catch {
      // 某些 WebView 在 cancel 时抛错，忽略。
    }
  }

  /** 暂停时调用：停掉语音但允许随后播报一条系统反馈。 */
  stopAlertsForPause(): void {
    this.stopAll();
  }

  dispose(): void {
    this.stopAll();
    this.disposed = true;
    if (this.synth) {
      try {
        this.synth.removeEventListener('voiceschanged', this.voicesChangedHandler);
      } catch {
        this.synth.onvoiceschanged = null;
      }
    }
  }

  private canAnnounce(trackId: number, distanceM: number, now: number): boolean {
    const previous = this.lastAccepted.get(trackId);
    if (!previous) return true;
    if (now - previous.acceptedAt >= DEDUP_COOLDOWN_MS) return true;
    return Math.abs(distanceM - previous.distanceM) >= DEDUP_DISTANCE_DELTA_M;
  }

  private createObstacleTask(candidate: SpeechCandidate): SpeechTask {
    let text: string;
    if (candidate.priority === 'high') {
      const approach =
        candidate.ttcSeconds !== null && candidate.ttcSeconds < 2 ? '，正在快速逼近' : '';
      text = `注意！${candidate.zoneLabel} ${formatSpeechDistance(candidate.distanceM)}，${candidate.label}${approach}`;
    } else {
      text = `${candidate.zoneLabel} ${formatSpeechDistance(candidate.distanceM)}，${candidate.label}`;
    }

    return {
      id: createTaskId(),
      priority: candidate.priority,
      trackId: candidate.trackId,
      text,
      candidate,
      createdAt: Date.now(),
    };
  }

  private preemptForHigh(): void {
    this.clearGapTimer();
    if (this.currentTask?.priority === 'high') return;

    if (this.currentTask) {
      // 这是需求要求的 speechSynthesis.cancel()：打断低优先级播报。
      this.cancelCurrentSpeech();
    }
    this.speakNext();
  }

  private cancelCurrentSpeech(): void {
    this.currentToken += 1;
    this.clearWatchdog();
    if (this.currentTask?.trackId !== null && this.currentTask?.trackId !== undefined) {
      this.queuedTrackIds.delete(this.currentTask.trackId);
    }
    this.currentTask = null;
    try {
      this.synth?.cancel();
    } catch {
      // 忽略。
    }
  }

  private speakNext(): void {
    if (this.disposed || this.currentTask) return;

    const task =
      this.highQueue.shift() ?? this.systemQueue.shift() ?? this.normalQueue.shift() ?? null;
    if (!task) return;

    if (!this.isSupported || !this.synth) {
      this.consumeTaskWithoutSpeech(task);
      return;
    }

    const token = ++this.currentToken;
    this.currentTask = task;
    try {
      // 有些移动端在 cancel() 后会让 speechSynthesis 停留在 paused 状态。
      if (this.synth.paused) this.synth.resume();
    } catch {
      // 忽略恢复失败，后续 speak() 仍可能成功。
    }
    const utterance = new SpeechSynthesisUtterance(task.text);
    utterance.lang = 'zh-CN';
    utterance.rate = SPEECH_RATE;
    utterance.pitch = 1.02;
    utterance.volume = 1;
    if (this.voice) utterance.voice = this.voice;

    const finish = () => this.finishSpeech(token, task);
    utterance.onend = finish;
    utterance.onerror = (event) => {
      if (
        event.error === 'canceled' ||
        event.error === 'interrupted' ||
        event.error === 'not-allowed'
      ) {
        if (event.error === 'not-allowed') {
          console.warn('[SoundPath] 浏览器暂时不允许语音合成，请再次点击主按钮以解锁语音。');
        }
        if (token === this.currentToken) this.finishSpeech(token, task);
        return;
      }
      console.warn('[SoundPath] 语音播报失败：', event.error);
      if (token === this.currentToken) this.finishSpeech(token, task);
    };

    const guardMs = Math.max(8000, task.text.length * 700 + 2500);
    this.watchdogTimer = setTimeout(() => {
      if (token !== this.currentToken) return;
      console.warn('[SoundPath] 语音播报超时，继续处理下一条。');
      try {
        this.synth?.cancel();
      } catch {
        // 忽略。
      }
      this.finishSpeech(token, task);
    }, guardMs);

    try {
      this.synth.speak(utterance);
    } catch (error) {
      console.warn('[SoundPath] 无法启动语音合成：', error);
      this.finishSpeech(token, task);
    }
  }

  private finishSpeech(token: number, task: SpeechTask): void {
    if (token !== this.currentToken) return;
    this.clearWatchdog();
    this.currentToken += 1;
    if (task.trackId !== null) this.queuedTrackIds.delete(task.trackId);
    this.currentTask = null;
    this.lastSpeechEndedAt = Date.now();

    if (this.highQueue.length > 0) {
      this.scheduleNext(280);
      return;
    }
    if (this.systemQueue.length > 0) {
      this.scheduleNext(180);
      return;
    }
    if (this.normalQueue.length > 0) {
      this.scheduleNext(this.nextNormalDelay());
    }
  }

  private consumeTaskWithoutSpeech(task: SpeechTask): void {
    if (task.trackId !== null) this.queuedTrackIds.delete(task.trackId);
    this.lastSpeechEndedAt = Date.now();
    if (this.highQueue.length + this.systemQueue.length + this.normalQueue.length > 0) {
      this.scheduleNext(task.priority === 'high' ? 250 : this.nextNormalDelay());
    }
  }

  private nextNormalDelay(): number {
    const gap = FREQUENCY_GAP_MS[this.frequency];
    const elapsed = Date.now() - this.lastSpeechEndedAt;
    return Math.max(0, gap - elapsed);
  }

  private scheduleNext(delayMs: number): void {
    this.clearGapTimer();
    this.gapTimer = setTimeout(() => {
      this.gapTimer = null;
      this.speakNext();
    }, Math.max(0, delayMs));
  }

  private clearGapTimer(): void {
    if (this.gapTimer !== null) {
      clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private refreshVoice(): void {
    if (!this.synth) return;
    let voices: SpeechSynthesisVoice[] = [];
    try {
      voices = this.synth.getVoices();
    } catch {
      return;
    }
    if (voices.length === 0) return;

    const chinese = voices.filter((voice) => /^zh([_-]|$)/i.test(voice.lang));
    if (chinese.length === 0) {
      this.voice = null;
      return;
    }

    const femaleHints =
      /xiaoxiao|xiaoyi|xiaomo|xiaorui|xiaoshuang|huihui|yaoyao|ting|mei|meijia|female|女|natural/i;
    const preferred = chinese.find(
      (voice) => /^zh[-_]CN/i.test(voice.lang) && femaleHints.test(voice.name),
    );
    const mainland = chinese.find((voice) => /^zh[-_]CN/i.test(voice.lang));
    this.voice = preferred ?? mainland ?? chinese[0] ?? null;
  }

  private pruneDeliveryRecords(now: number): void {
    if (this.lastAccepted.size < 128) return;
    for (const [trackId, record] of this.lastAccepted) {
      if (now - record.acceptedAt > 30_000) this.lastAccepted.delete(trackId);
    }
  }
}
