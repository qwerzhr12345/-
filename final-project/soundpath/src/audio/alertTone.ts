/**
 * 一级高风险提示音与触觉反馈。
 *
 * 使用 Web Audio API 播放两段短促高频音（约 1046Hz / 1568Hz）。
 * AudioContext 必须在用户手势中解锁；应用会在“开启语音导航”按钮的点击回调里
 * 调用 unlockAudio()。未解锁或浏览器不支持时静默降级，不阻塞语音播报。
 */

type AudioContextConstructor = typeof AudioContext;

let audioContext: AudioContext | null = null;
let lastToneAt = 0;
let disposalRequested = false;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const withWebkit = window as typeof window & {
    webkitAudioContext?: AudioContextConstructor;
  };
  return window.AudioContext ?? withWebkit.webkitAudioContext ?? null;
}

export function isAudioSupported(): boolean {
  return getAudioContextConstructor() !== null;
}

export function unlockAudio(): void {
  if (disposalRequested) return;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return;
  try {
    if (!audioContext) audioContext = new Ctor();
    if (audioContext.state === 'suspended') {
      void audioContext.resume().catch(() => undefined);
    }
  } catch (error) {
    console.warn('[SoundPath] Web Audio 解锁失败：', error);
  }
}

function scheduleBeep(context: AudioContext, frequency: number, startAt: number, duration = 0.095): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
  oscillator.addEventListener('ended', () => {
    oscillator.disconnect();
    gain.disconnect();
  });
}

export function playUrgentTone(): void {
  if (typeof window === 'undefined') return;
  const nowMs = performance.now();
  // 多个高危目标同帧触发时，音效最多每 500ms 一次，避免听觉过载。
  if (nowMs - lastToneAt < 500) return;

  const Ctor = getAudioContextConstructor();
  if (!Ctor) return;

  try {
    if (!audioContext) audioContext = new Ctor();
    if (audioContext.state === 'suspended') {
      void audioContext.resume().catch(() => undefined);
    }
    const now = audioContext.currentTime + 0.01;
    scheduleBeep(audioContext, 1046.5, now, 0.09);
    scheduleBeep(audioContext, 1568.0, now + 0.14, 0.11);
    lastToneAt = nowMs;
  } catch (error) {
    console.warn('[SoundPath] 高风险提示音播放失败：', error);
  }
}

/** 一级高风险震动：[200ms, 停顿100ms, 200ms]。 */
export function vibrateUrgent(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // 部分浏览器在无用户激活时不允许震动，忽略即可。
  }
}

/** 主按钮与控件操作的轻微触觉反馈。 */
export function vibrateTap(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(28);
    }
  } catch {
    // 忽略不支持。
  }
}

export function disposeAudio(): void {
  disposalRequested = true;
  if (audioContext) {
    const context = audioContext;
    audioContext = null;
    void context.close().catch(() => undefined);
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // 忽略。
  }
}
