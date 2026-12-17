import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlertLogEntry,
  DetectionModelTier,
  EngineState,
  HighestRisk,
  MonitorViewData,
  SpeechFeedback,
  SpeechFrequency,
  TrackedDetection,
} from './types';
import { AlertLog } from './components/AlertLog';
import { CameraView } from './components/CameraView';
import { ControlPanel } from './components/ControlPanel';
import { PrivacyNote, SafetyCard } from './components/SafetyPanel';
import { StatusBar } from './components/StatusBar';
import { AlertTriangleIcon, CheckIcon, SpeakerIcon } from './components/Icons';
import { useMediaController } from './hooks/useMediaController';
import { useMonitorBroadcaster } from './hooks/useMonitorBroadcaster';
import {
  clearStoredFocalLength,
  DEFAULT_FOCAL_LENGTH_PX,
  focalLengthFromCalibration,
  loadStoredFocalLength,
  roundFocalLength,
  saveStoredFocalLength,
} from './vision/distanceEstimator';
import { highestRiskOf } from './vision/risk';
import {
  DEFAULT_MODEL_TIER,
  DETECTION_MODELS,
  isDetectionModelTier,
} from './vision/models';
import { SimpleTracker } from './vision/tracker';
import { YoloDetector } from './vision/yoloDetector';
import type { SpeechCandidate } from './audio/ttsScheduler';
import { TtsScheduler } from './audio/ttsScheduler';
import {
  disposeAudio,
  playUrgentTone,
  unlockAudio,
  vibrateTap,
  vibrateUrgent,
} from './audio/alertTone';
import { FREQUENCY_LABELS } from './utils/presentation';

const FREQUENCY_STORAGE_KEY = 'soundpath.speechFrequency.v1';
const MODEL_TIER_STORAGE_KEY = 'soundpath.modelTier.v1';

interface ToastMessage {
  id: number;
  message: string;
  tone: SpeechFeedback['tone'];
}

function createInitialEngineState(): EngineState {
  return {
    status: 'loading',
    backend: null,
    progress: 0,
    stage: '准备加载检测模型',
    message: null,
    fallbackReason: null,
  };
}

function loadSpeechFrequency(): SpeechFrequency {
  try {
    const raw = window.localStorage.getItem(FREQUENCY_STORAGE_KEY);
    if (raw === 'high' || raw === 'standard' || raw === 'low') return raw;
  } catch {
    // localStorage 可能被禁用。
  }
  return 'standard';
}

function persistSpeechFrequency(frequency: SpeechFrequency): void {
  try {
    window.localStorage.setItem(FREQUENCY_STORAGE_KEY, frequency);
  } catch {
    // 忽略存储失败，本次会话仍可使用所选频率。
  }
}

function loadStoredModelTier(): DetectionModelTier {
  try {
    const raw = window.localStorage.getItem(MODEL_TIER_STORAGE_KEY);
    if (isDetectionModelTier(raw)) return raw;
  } catch {
    // localStorage 可能被禁用。
  }
  return DEFAULT_MODEL_TIER;
}

function persistModelTier(tier: DetectionModelTier): void {
  try {
    window.localStorage.setItem(MODEL_TIER_STORAGE_KEY, tier);
  } catch {
    // 忽略存储失败，本次会话仍可使用所选模型。
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Safari/权限限制时使用下面的兼容方案。
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

function ToastIcon({ tone }: { tone: SpeechFeedback['tone'] }) {
  if (tone === 'success') return <CheckIcon className="h-4 w-4" />;
  if (tone === 'error' || tone === 'warning') {
    return <AlertTriangleIcon className="h-4 w-4" />;
  }
  return <SpeakerIcon className="h-4 w-4" />;
}

const TOAST_STYLES: Readonly<Record<SpeechFeedback['tone'], string>> = {
  info: 'border-white/[0.12] bg-ink-800 text-slate-100',
  success: 'border-safe/30 bg-emerald-950/80 text-emerald-100',
  warning: 'border-warning/30 bg-amber-950/75 text-amber-100',
  error: 'border-danger/[0.35] bg-rose-950/80 text-rose-100',
};

const TOAST_ICON_STYLES: Readonly<Record<SpeechFeedback['tone'], string>> = {
  info: 'text-accent',
  success: 'text-safe',
  warning: 'text-warning',
  error: 'text-danger',
};

/**
 * 声径 SoundPath 主应用：
 * 视频源、端侧 YOLO 检测循环、追踪/风险/语音调度在此编排。
 */
export default function App() {
  const media = useMediaController();
  const {
    videoRef,
    status: mediaStatus,
    kind: mediaKind,
    facingMode,
    mirror,
    sourceLabel,
    error: mediaError,
    sourceVersion,
    startCamera,
    startDemo,
    startFile,
    ensureReady,
    stopForPause,
    retry: retryMedia,
  } = media;

  const [engine, setEngine] = useState<EngineState>(createInitialEngineState);
  const engineRef = useRef<EngineState>(engine);
  const [navEnabled, setNavEnabled] = useState(false);
  const navRef = useRef(false);
  const [detections, setDetections] = useState<TrackedDetection[]>([]);
  const latestDetectionsRef = useRef<TrackedDetection[]>([]);
  const [fps, setFps] = useState(0);
  const [logs, setLogs] = useState<AlertLogEntry[]>([]);
  const [frequency, setFrequency] = useState<SpeechFrequency>(loadSpeechFrequency);
  const frequencyRef = useRef(frequency);
  const [focalLengthPx, setFocalLengthPx] = useState<number>(loadStoredFocalLength);
  const focalRef = useRef(focalLengthPx);
  const [modelTier, setModelTier] = useState<DetectionModelTier>(loadStoredModelTier);
  const [isStarting, setIsStarting] = useState(false);
  const startingRef = useRef(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [speechSupported, setSpeechSupported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
  );
  const [voiceName, setVoiceName] = useState<string | null>(null);
  const [secureContext] = useState(() =>
    typeof window === 'undefined' ? true : window.isSecureContext,
  );

  const detectionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<YoloDetector | null>(null);
  const trackerRef = useRef<SimpleTracker | null>(null);
  const schedulerRef = useRef<TtsScheduler | null>(null);
  const engineLoadIdRef = useRef(0);
  const detectionEpochRef = useRef(0);
  const navigationIntentRef = useRef(0);
  const pendingAutoStartRef = useRef(false);
  const autoCameraStartedRef = useRef(false);
  const backendNoticeRef = useRef<string | null>(null);
  const monitor = useMonitorBroadcaster(detectionCanvasRef);

  const applyEngine = useCallback((next: EngineState) => {
    engineRef.current = next;
    setEngine(next);
  }, []);

  const showToast = useCallback((message: string, tone: SpeechFeedback['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToast({ id, message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
      toastTimerRef.current = null;
    }, tone === 'error' ? 8000 : 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const setNavigationState = useCallback((enabled: boolean) => {
    navRef.current = enabled;
    setNavEnabled(enabled);
  }, []);

  const clearDetections = useCallback(() => {
    latestDetectionsRef.current = [];
    setDetections([]);
    setFps(0);
  }, []);

  const announce = useCallback((text: string) => {
    schedulerRef.current?.announceSystem(text);
  }, []);

  const handleAlertTriggered = useCallback((entry: AlertLogEntry) => {
    setLogs((previous) => [entry, ...previous].slice(0, 10));
  }, []);

  const handleHighPriority = useCallback(() => {
    playUrgentTone();
    vibrateUrgent();
  }, []);

  // ---- 语音调度器初始化 ----
  useEffect(() => {
    const scheduler = new TtsScheduler({
      frequency: frequencyRef.current,
      onTriggered: handleAlertTriggered,
      onHighPriority: handleHighPriority,
    });
    schedulerRef.current = scheduler;
    setSpeechSupported(scheduler.isSupported);
    setVoiceName(scheduler.getVoiceName());

    const speech = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    const updateVoice = () => setVoiceName(scheduler.getVoiceName());
    if (speech) {
      try {
        speech.addEventListener('voiceschanged', updateVoice);
      } catch {
        speech.onvoiceschanged = updateVoice;
      }
    }
    const voiceTimer = window.setTimeout(updateVoice, 600);

    return () => {
      window.clearTimeout(voiceTimer);
      if (speech) {
        try {
          speech.removeEventListener('voiceschanged', updateVoice);
        } catch {
          speech.onvoiceschanged = null;
        }
      }
      scheduler.dispose();
      schedulerRef.current = null;
    };
  }, [handleAlertTriggered, handleHighPriority]);

  useEffect(() => {
    return () => disposeAudio();
  }, []);

  // ---- 模型加载 ----
  const loadEngine = useCallback(async () => {
    const loadId = engineLoadIdRef.current + 1;
    engineLoadIdRef.current = loadId;

    const previous = detectorRef.current;
    detectorRef.current = null;
    previous?.dispose();

    backendNoticeRef.current = null;
    const selectedModel = DETECTION_MODELS[modelTier];
    const loading = createInitialEngineState();
    loading.progress = 1;
    loading.stage = `准备加载 ${selectedModel.name}`;
    applyEngine(loading);

    const detector = new YoloDetector();
    detectorRef.current = detector;
    const modelUrl = new URL(
      `${import.meta.env.BASE_URL}${selectedModel.file}`,
      window.location.href,
    ).toString();

    try {
      const loaded = await detector.load(modelUrl, (progress) => {
        if (engineLoadIdRef.current !== loadId || detectorRef.current !== detector) return;
        const previousState = engineRef.current;
        if (previousState.status !== 'loading') return;
        // 在 setState 更新器之外同步维护 ref，避免 React 延迟执行 updater 时把已经
        // 变成 ready 的 engineRef 又覆盖回 loading（会导致异步按钮逻辑判断错误）。
        const next: EngineState = {
          ...previousState,
          progress: Math.max(previousState.progress, progress.progress),
          stage: progress.detail ?? previousState.stage,
        };
        engineRef.current = next;
        setEngine(next);
      });

      if (engineLoadIdRef.current !== loadId || detectorRef.current !== detector) {
        detector.dispose();
        return;
      }
      applyEngine({ ...loaded });
    } catch (error) {
      detector.dispose();
      if (engineLoadIdRef.current !== loadId) return;
      if (detectorRef.current === detector) detectorRef.current = null;
      const message =
        error instanceof Error ? error.message : '未知错误，请重新下载模型后再试。';
      applyEngine({
        ...createInitialEngineState(),
        status: 'error',
        stage: '模型加载失败',
        message,
      });
      console.error('[SoundPath] 推理引擎加载失败：', error);
    }
  }, [applyEngine, modelTier]);

  useEffect(() => {
    void loadEngine();
    return () => {
      engineLoadIdRef.current += 1;
      detectorRef.current?.dispose();
      detectorRef.current = null;
    };
  }, [loadEngine]);

  useEffect(() => {
    if (engine.status === 'ready' && engine.fallbackReason && !backendNoticeRef.current) {
      backendNoticeRef.current = engine.fallbackReason;
      showToast('WebGPU 不可用，已自动回退到 WASM 推理后端。', 'info');
    }
  }, [engine.status, engine.fallbackReason, showToast]);

  // ---- 默认请求后置摄像头（仅请求画面，不自动开启语音导航）----
  useEffect(() => {
    if (autoCameraStartedRef.current) return;
    autoCameraStartedRef.current = true;
    const timer = window.setTimeout(() => {
      void startCamera('environment');
    }, 60);
    return () => window.clearTimeout(timer);
  }, [startCamera]);

  // ---- 暂停 / 停止导航 ----
  const stopNavigation = useCallback(
    (releaseMedia: boolean) => {
      const wasActive = navRef.current;
      navigationIntentRef.current += 1;
      pendingAutoStartRef.current = false;
      startingRef.current = false;
      setIsStarting(false);
      navRef.current = false;
      setNavEnabled(false);
      detectionEpochRef.current += 1;
      trackerRef.current?.reset();
      trackerRef.current = null;
      schedulerRef.current?.stopAll();
      clearDetections();
      if (releaseMedia) stopForPause();
      return wasActive;
    },
    [clearDetections, stopForPause],
  );

  const activateNavigation = useCallback(
    (announcement?: string) => {
      if (engineRef.current.status !== 'ready' || !detectorRef.current) return false;
      // 不在这里调用 speechSynthesis.cancel()：调用方刚在用户手势里完成了 TTS
      // prime（静音 utterance），立即 cancel 会让 iOS Safari 丢失语音解锁状态。
      detectionEpochRef.current += 1;
      trackerRef.current?.reset();
      trackerRef.current = null;
      clearDetections();
      setNavigationState(true);
      if (announcement) schedulerRef.current?.announceSystem(announcement);
      return true;
    },
    [clearDetections, setNavigationState],
  );

  // ---- 主按钮：开启 / 暂停 ----
  const handleToggleNavigation = useCallback(async () => {
    unlockAudio();
    vibrateTap();

    if (navRef.current) {
      const wasCamera = mediaKind === 'camera';
      stopNavigation(true);
      showToast('语音导航已暂停', 'info');
      announce(
        wasCamera
          ? '语音导航已暂停，摄像头已释放。'
          : '语音导航已暂停，障碍物检测已停止。',
      );
      return;
    }

    if (startingRef.current) return;

    // 必须在用户点击的同步调用栈中执行，才能解锁 iOS 的语音合成。
    schedulerRef.current?.prime();

    if (engineRef.current.status === 'loading') {
      const message = '模型还在加载，请稍候再试。';
      showToast(message, 'warning');
      announce(message);
      return;
    }
    if (engineRef.current.status === 'error' || !detectorRef.current) {
      const message = '推理引擎不可用，请先在画面区域重新加载模型。';
      showToast(message, 'error');
      announce(message);
      return;
    }
    if (mediaStatus === 'loading') {
      const message = '画面正在启动，请稍候再点击开启。';
      showToast(message, 'warning');
      announce(message);
      return;
    }

    startingRef.current = true;
    setIsStarting(true);
    const intent = navigationIntentRef.current + 1;
    navigationIntentRef.current = intent;

    try {
      const ready = await ensureReady();
      if (intent !== navigationIntentRef.current) return;
      if (!ready) {
        const message = '无法获取画面，请检查摄像头权限，或使用内置演示视频。';
        showToast(message, 'error');
        announce(message);
        return;
      }
      if (engineRef.current.status !== 'ready' || !detectorRef.current) {
        const message = '推理引擎尚未就绪，请稍候重试。';
        showToast(message, 'warning');
        announce(message);
        return;
      }

      const started = activateNavigation('语音导航已开启，正在检测前方。');
      if (started) {
        showToast('语音导航已开启，正在实时检测。', 'success');
      }
    } finally {
      if (intent === navigationIntentRef.current) {
        startingRef.current = false;
        setIsStarting(false);
      }
    }
  }, [
    activateNavigation,
    announce,
    ensureReady,
    mediaKind,
    mediaStatus,
    showToast,
    stopNavigation,
  ]);

  // ---- 切换视频源 ----
  const beginSourceChange = useCallback(() => {
    const wasActive = navRef.current;
    stopNavigation(false);
    return {
      wasActive,
      intent: navigationIntentRef.current,
    };
  }, [stopNavigation]);

  const handleStartCamera = useCallback(async () => {
    unlockAudio();
    if (mediaKind === 'camera' && mediaStatus !== 'error') {
      if (navRef.current) return;
      if (mediaStatus === 'loading') {
        showToast('摄像头正在启动，请稍候。', 'info');
        return;
      }
      if (mediaStatus === 'ready') {
        showToast('摄像头画面已就绪。', 'info');
        return;
      }
    }

    const { wasActive, intent } = beginSourceChange();
    schedulerRef.current?.prime();
    if (wasActive) announce('正在重新打开摄像头，请稍候。');
    const ok = await startCamera(facingMode);
    if (intent !== navigationIntentRef.current) return;

    if (!ok) {
      const message = '摄像头启动失败，请检查权限，或改用内置演示视频。';
      showToast(message, 'error');
      announce(message);
      return;
    }
    if (wasActive) {
      const resumed = activateNavigation('摄像头已恢复，语音导航继续。');
      if (resumed) showToast('摄像头已恢复，导航继续。', 'success');
    } else {
      showToast('摄像头预览已就绪，点击开启语音导航。', 'success');
    }
  }, [
    activateNavigation,
    announce,
    beginSourceChange,
    facingMode,
    mediaKind,
    mediaStatus,
    showToast,
    startCamera,
  ]);

  const handleFlipCamera = useCallback(async () => {
    unlockAudio();
    const target = facingMode === 'environment' ? 'user' : 'environment';
    const { wasActive, intent } = beginSourceChange();
    schedulerRef.current?.prime();
    const ok = await startCamera(target);
    if (intent !== navigationIntentRef.current) return;

    if (!ok) {
      const message = '切换摄像头失败，请重试或使用后置摄像头。';
      showToast(message, 'error');
      announce(message);
      return;
    }
    if (wasActive) {
      const resumed = activateNavigation(
        target === 'user' ? '已切换为前置摄像头，语音导航继续。' : '已切换为后置摄像头，语音导航继续。',
      );
      if (resumed) showToast('摄像头已切换，导航继续。', 'success');
    } else {
      showToast(
        target === 'user' ? '已切换为前置摄像头（自动镜像）。' : '已切换为后置摄像头。',
        'success',
      );
    }
  }, [activateNavigation, announce, beginSourceChange, facingMode, showToast, startCamera]);

  const handleFileSelected = useCallback(
    async (file: File) => {
      unlockAudio();
      const { wasActive, intent } = beginSourceChange();
      schedulerRef.current?.prime();
      const ok = await startFile(file);
      if (intent !== navigationIntentRef.current) return;

      if (!ok) {
        const message = '视频载入失败，请换一个 MP4 或 WebM 文件。';
        showToast(message, 'error');
        announce(message);
        return;
      }
      if (wasActive) {
        const resumed = activateNavigation('视频已载入，语音导航继续。');
        if (resumed) showToast('视频已载入，导航继续。', 'success');
      } else {
        showToast('视频已载入，点击开启语音导航开始检测。', 'success');
      }
    },
    [activateNavigation, announce, beginSourceChange, showToast, startFile],
  );

  const handleLoadDemo = useCallback(async () => {
    unlockAudio();
    const { wasActive, intent } = beginSourceChange();
    schedulerRef.current?.prime();
    const ok = await startDemo();
    if (intent !== navigationIntentRef.current) return;

    if (!ok) {
      const message = '内置演示视频加载失败，请上传本地视频。';
      showToast(message, 'error');
      announce(message);
      return;
    }

    if (engineRef.current.status === 'ready' && detectorRef.current) {
      const resumed = activateNavigation(
        wasActive
          ? '内置街景演示已载入，语音导航继续。'
          : '内置街景演示已启动，正在检测前方。',
      );
      if (resumed) {
        showToast('内置街景演示已启动，真实模型正在推理。', 'success');
      }
    } else if (engineRef.current.status === 'loading') {
      pendingAutoStartRef.current = true;
      showToast('演示视频已载入，模型就绪后将自动开启语音导航。', 'info');
    } else {
      showToast('演示视频已载入，但推理引擎当前不可用。', 'error');
    }
  }, [activateNavigation, announce, beginSourceChange, showToast, startDemo]);

  const handleRetryMedia = useCallback(async () => {
    unlockAudio();
    const { wasActive, intent } = beginSourceChange();
    schedulerRef.current?.prime();
    const ok = await retryMedia();
    if (intent !== navigationIntentRef.current) return;
    if (!ok) {
      const message = '信号源仍然无法启动，请检查权限或网络后重试。';
      showToast(message, 'error');
      announce(message);
      return;
    }
    if (wasActive && activateNavigation('信号源已恢复，语音导航继续。')) {
      showToast('信号源已恢复，导航继续。', 'success');
    } else {
      showToast('信号源已恢复。', 'success');
    }
  }, [activateNavigation, announce, beginSourceChange, retryMedia, showToast]);

  const handleModelTierChange = useCallback(
    (nextTier: DetectionModelTier) => {
      if (nextTier === modelTier) return;
      unlockAudio();
      vibrateTap();
      const wasNavigating = navRef.current;
      if (wasNavigating) {
        navigationIntentRef.current += 1;
        stopNavigation(true);
      }
      persistModelTier(nextTier);
      setModelTier(nextTier);
      const model = DETECTION_MODELS[nextTier];
      const message = `已切换为${model.shortLabel}模式（${model.name}），正在重新加载模型。${
        wasNavigating ? '语音导航已暂停，模型就绪后请重新开启。' : ''
      }`;
      showToast(message, 'info');
      schedulerRef.current?.prime();
      schedulerRef.current?.announceSystem(message);
    },
    [modelTier, showToast, stopNavigation],
  );

  const handleRetryEngine = useCallback(async () => {
    navigationIntentRef.current += 1;
    if (navRef.current) stopNavigation(true);
    showToast(`正在重新加载 ${DETECTION_MODELS[modelTier].name} 模型…`, 'info');
    await loadEngine();
  }, [loadEngine, modelTier, showToast, stopNavigation]);

  // 电脑监看只应展示正在进行的检测过程。暂停导航、切换源或发生运行错误时，
  // 自动停止推流并清空电脑端画面，避免电脑停留在过期帧或空白画布上。
  useEffect(() => {
    if (!navEnabled && monitor.active) {
      monitor.stop();
    }
  }, [monitor.active, monitor.stop, navEnabled]);

  const handleToggleMonitor = useCallback(async () => {
    unlockAudio();
    vibrateTap();
    if (monitor.active) {
      monitor.stop();
      showToast('电脑监看已停止。', 'info');
      return;
    }
    if (!navRef.current) {
      showToast('请先开启语音导航，再开启电脑监看。', 'warning');
      return;
    }

    const started = await monitor.start();
    if (started) {
      showToast('电脑监看已开启，请在电脑浏览器打开下方地址。', 'success');
    } else {
      showToast('电脑监看启动失败，请查看控制面板中的错误提示。', 'error');
    }
  }, [monitor, showToast]);

  const handleCopyMonitorUrl = useCallback(async () => {
    const copied = await copyTextToClipboard(monitor.monitorUrl);
    showToast(
      copied ? '电脑监看地址已复制。' : '复制失败，请手动输入电脑监看地址。',
      copied ? 'success' : 'warning',
    );
  }, [monitor.monitorUrl, showToast]);

  const handleTestSpeech = useCallback(() => {
    unlockAudio();
    vibrateTap();
    const scheduler = schedulerRef.current;
    if (!scheduler?.isSupported) {
      showToast('当前浏览器未启用语音合成，请使用最新版 Safari 或 Chrome。', 'error');
      return;
    }
    scheduler.prime();
    scheduler.announceSystem('语音导航语音已就绪。正前方两米，行人。');
    showToast('已发出语音试听。若没有声音，请检查媒体音量和静音键。', 'info');
  }, [showToast]);

  useEffect(() => {
    if (!pendingAutoStartRef.current) return;
    if (engine.status === 'error') {
      pendingAutoStartRef.current = false;
      return;
    }
    if (engine.status === 'ready' && mediaStatus === 'ready' && !navRef.current) {
      pendingAutoStartRef.current = false;
      if (activateNavigation('模型已就绪，内置街景演示开始。')) {
        showToast('内置街景演示已启动。', 'success');
      }
    }
  }, [activateNavigation, engine.status, mediaStatus, showToast]);

  // ---- 实时检测循环 ----
  const handleRuntimeFailure = useCallback(
    (message: string) => {
      if (!navRef.current) return;
      stopNavigation(true);
      showToast(message, 'error');
      announce('推理出现异常，已暂停导航。请重新开启或切换视频源。');
    },
    [announce, showToast, stopNavigation],
  );

  useEffect(() => {
    if (!navEnabled || engine.status !== 'ready') return;
    if (mediaStatus !== 'ready' || sourceVersion === 0) return;
    const detector = detectorRef.current;
    if (!detector) return;

    const tracker = new SimpleTracker();
    trackerRef.current = tracker;
    const epoch = detectionEpochRef.current + 1;
    detectionEpochRef.current = epoch;
    let active = true;
    let consecutiveErrors = 0;
    let fpsSamples: number[] = [];
    let lastFpsPublish = 0;
    let scheduledTimer: number | null = null;

    clearDetections();

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        scheduledTimer = window.setTimeout(resolve, ms);
      });

    const loop = async () => {
      while (active) {
        if (epoch !== detectionEpochRef.current || !navRef.current) return;
        if (document.hidden) {
          await wait(500);
          continue;
        }

        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.paused) {
          await wait(120);
          continue;
        }

        const iterationStart = performance.now();
        try {
          const rawDetections = await detector.detect(video);
          if (
            !active ||
            !navRef.current ||
            epoch !== detectionEpochRef.current ||
            detectorRef.current !== detector
          ) {
            return;
          }

          const tracked = tracker.update(rawDetections, performance.now(), focalRef.current);
          const displayDetections = [...tracked].sort((a, b) => {
            const order = { high: 0, medium: 1, low: 2 };
            return order[a.risk] - order[b.risk] || a.distanceM - b.distanceM;
          });
          latestDetectionsRef.current = displayDetections;
          setDetections(displayDetections);

          const candidates: SpeechCandidate[] = [];
          for (const detectionItem of tracked) {
            if (detectionItem.risk === 'low') continue;
            candidates.push({
              trackId: detectionItem.trackId,
              priority: detectionItem.risk,
              zoneLabel: detectionItem.zoneLabel,
              label: detectionItem.label,
              distanceM: detectionItem.distanceM,
              riskReason: detectionItem.riskReason,
              ttcSeconds: detectionItem.ttcSeconds,
            });
          }
          schedulerRef.current?.update(candidates, Date.now());

          const completedAt = performance.now();
          fpsSamples.push(completedAt);
          // 保留至少两个样本、最多 10 秒窗口。WebGPU 的软件适配器或较慢手机上
          // 单帧可能超过 2 秒；如果窗口过短会一直显示 0.0 FPS。
          while (fpsSamples.length > 2 && completedAt - fpsSamples[0] > 10_000) {
            fpsSamples.shift();
          }
          if (fpsSamples.length >= 2 && completedAt - lastFpsPublish > 320) {
            const first = fpsSamples[0];
            const last = fpsSamples[fpsSamples.length - 1];
            const measured = last > first ? ((fpsSamples.length - 1) * 1000) / (last - first) : 0;
            setFps(measured);
            lastFpsPublish = completedAt;
          }
          consecutiveErrors = 0;
        } catch (inferenceError) {
          if (!active) return;
          consecutiveErrors += 1;
          console.error('[SoundPath] 单帧推理失败：', inferenceError);
          if (consecutiveErrors >= 4) {
            active = false;
            handleRuntimeFailure('推理连续失败，已暂停导航。请检查设备性能后重试。');
            return;
          }
          await wait(300);
          continue;
        }

        const elapsed = performance.now() - iterationStart;
        const minInterval = detector.backend === 'webgpu' ? 30 : 85;
        await wait(Math.max(0, minInterval - elapsed));
      }
    };

    void loop();

    return () => {
      active = false;
      if (scheduledTimer !== null) window.clearTimeout(scheduledTimer);
      if (trackerRef.current === tracker) trackerRef.current = null;
      tracker.reset();
      detector.releaseFrameResources();
      setFps(0);
    };
  }, [
    clearDetections,
    engine.status,
    handleRuntimeFailure,
    mediaStatus,
    navEnabled,
    sourceVersion,
    videoRef,
  ]);

  useEffect(() => {
    latestDetectionsRef.current = detections;
  }, [detections]);

  useEffect(() => {
    frequencyRef.current = frequency;
  }, [frequency]);

  useEffect(() => {
    focalRef.current = focalLengthPx;
  }, [focalLengthPx]);

  // ---- 播报频率 ----
  const handleFrequencyChange = useCallback(
    (nextFrequency: SpeechFrequency) => {
      if (nextFrequency === frequencyRef.current) return;
      frequencyRef.current = nextFrequency;
      setFrequency(nextFrequency);
      persistSpeechFrequency(nextFrequency);
      schedulerRef.current?.setFrequency(nextFrequency);
      vibrateTap();
      showToast(`播报频率已切换为“${FREQUENCY_LABELS[nextFrequency]}”。`, 'info');
    },
    [showToast],
  );

  // ---- 1.5 米校准 ----
  const handleCalibrate = useCallback(() => {
    unlockAudio();
    vibrateTap();

    if (!navRef.current) {
      const message = '请先开启语音导航，并让正前方目标处于约 1.5 米处。';
      showToast(message, 'warning');
      announce(message);
      return;
    }

    const centerDetections = latestDetectionsRef.current
      .filter((item) => item.zone === 'center')
      .sort((a, b) => b.box.height - a.box.height);
    const target = centerDetections[0];
    if (!target) {
      const message = '正前方未检测到目标。请将目标置于正前方约 1.5 米处，等待画面出现检测框后再校准。';
      showToast(message, 'warning');
      announce(message);
      return;
    }

    // 避免把正前方十几米外的汽车/路牌当成 1.5 米基准。若此前已有异常校准，
    // 用户可先“重置”再校准。
    if (target.distanceM < 0.35 || target.distanceM > 4.5) {
      const message = '正前方目标看起来不在 1.5 米附近。请走近目标，或先重置校准后再试。';
      showToast(message, 'warning');
      announce(message);
      return;
    }

    const nextFocalLength = focalLengthFromCalibration(target.box.height, target.realHeightM);
    if (nextFocalLength === null) {
      const message = '检测框过小或结果异常，无法反推可信焦距。请让目标靠近至约 1.5 米后重试。';
      showToast(message, 'error');
      announce(message);
      return;
    }

    focalRef.current = nextFocalLength;
    setFocalLengthPx(nextFocalLength);
    saveStoredFocalLength(nextFocalLength);
    schedulerRef.current?.stopAll();
    trackerRef.current?.reset();
    schedulerRef.current?.prime();
    const message = `校准完成：${target.label}处于约 1.5 米，焦距已保存为 ${Math.round(nextFocalLength)} 像素。`;
    showToast(message, 'success');
    announce('距离校准完成，新的焦距已保存。');
  }, [announce, showToast]);

  const handleResetCalibration = useCallback(() => {
    unlockAudio();
    vibrateTap();
    const defaultFocal = roundFocalLength(DEFAULT_FOCAL_LENGTH_PX);
    focalRef.current = defaultFocal;
    setFocalLengthPx(defaultFocal);
    clearStoredFocalLength();
    schedulerRef.current?.stopAll();
    trackerRef.current?.reset();
    schedulerRef.current?.prime();
    showToast('已恢复 60° 垂直视场默认焦距。', 'info');
    announce('已恢复默认焦距。');
  }, [announce, showToast]);

  const highestRisk: HighestRisk = useMemo(
    () => highestRiskOf(detections.map((item) => item.risk)),
    [detections],
  );
  const isCalibrated =
    Math.abs(focalLengthPx - roundFocalLength(DEFAULT_FOCAL_LENGTH_PX)) > 0.5;
  const engineReady = engine.status === 'ready' && engine.backend !== null;

  // 电脑完整体验页需要的网站状态。它和检测帧分开推送，帧保持流畅，
  // 状态以约 1.5Hz 的频率刷新，足以同步 FPS、风险、日志与控件高亮。
  const monitorViewData: MonitorViewData = useMemo(() => {
    const nearest = detections.reduce(
      (current, item) => Math.min(current, item.distanceM),
      Number.POSITIVE_INFINITY,
    );
    return {
      navActive: navEnabled,
      fps: Math.round(fps * 10) / 10,
      highestRisk,
      engineStatus: engine.status,
      backend: engine.backend,
      modelTier,
      sourceLabel,
      mediaKind,
      mediaStatus,
      facingMode,
      frequency,
      focalLengthPx: Math.round(focalLengthPx),
      isCalibrated,
      voiceName,
      speechSupported,
      detectionsCount: detections.length,
      nearestDistanceM: Number.isFinite(nearest) ? Math.round(nearest * 10) / 10 : null,
      logs: logs.slice(0, 10),
    };
  }, [
    detections,
    engine.backend,
    engine.status,
    facingMode,
    focalLengthPx,
    fps,
    frequency,
    highestRisk,
    isCalibrated,
    logs,
    mediaKind,
    mediaStatus,
    modelTier,
    navEnabled,
    sourceLabel,
    speechSupported,
    voiceName,
  ]);

  useEffect(() => {
    monitor.updateViewData(monitorViewData);
  }, [monitor.updateViewData, monitorViewData]);

  const handleClearLogs = useCallback(() => setLogs([]), []);

  return (
    <div
      className="min-h-dvh bg-ink-950 text-slate-100"
      data-nav-active={navEnabled ? 'true' : 'false'}
      data-engine-status={engine.status}
      data-backend={engine.backend ?? 'none'}
      data-model-tier={modelTier}
    >
      <a
        href="#main-controls"
        className="fixed left-3 top-3 z-[100] -translate-y-24 rounded-lg bg-accent px-4 py-3 font-semibold text-slate-950 transition focus:translate-y-0"
      >
        跳到操作面板
      </a>

      <StatusBar engine={engine} fps={fps} highestRisk={highestRisk} navActive={navEnabled} />

      <main
        id="main-controls"
        className="mx-auto max-w-[1440px] px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pt-4 lg:px-8"
      >
        {!secureContext && (
          <div
            className="mb-3 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/[0.08] px-3.5 py-3 text-warning"
            role="alert"
          >
            <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold">当前不是 HTTPS 安全环境</p>
              <p className="mt-1 text-amber-100/90">
                手机浏览器在 HTTP 页面禁止调用摄像头。请运行
                <code className="mx-1 rounded bg-black/25 px-1 py-0.5 font-mono text-[11px]">
                  npm run dev -- --host 0.0.0.0
                </code>
                后访问 https://本机局域网IP:5173，并在证书提示页选择继续；也可先使用内置演示视频。
              </p>
            </div>
          </div>
        )}

        {toast && (
          <div className="mb-3">
            <div
              className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 shadow-panel ${TOAST_STYLES[toast.tone]}`}
              role={toast.tone === 'error' || toast.tone === 'warning' ? 'alert' : 'status'}
              aria-live="polite"
            >
              <span className={`mt-0.5 shrink-0 ${TOAST_ICON_STYLES[toast.tone]}`}>
                <ToastIcon tone={toast.tone} />
              </span>
              <p className="flex-1 text-[13px] leading-relaxed">{toast.message}</p>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="关闭提示消息"
                className="-m-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-current opacity-70 transition hover:bg-white/10 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  ×
                </span>
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(340px,0.82fr)] lg:items-start lg:gap-5">
          <div className="min-w-0 space-y-3.5">
            <CameraView
              videoRef={videoRef}
              canvasRef={detectionCanvasRef}
              detections={detections}
              highestRisk={highestRisk}
              navActive={navEnabled}
              mirror={mirror}
              mediaStatus={mediaStatus}
              mediaError={mediaError}
              sourceLabel={sourceLabel}
              mediaKind={mediaKind}
              engine={engine}
              modelTier={modelTier}
              monitorActive={monitor.active}
              onRetryMedia={() => {
                void handleRetryMedia();
              }}
              onLoadDemo={() => {
                void handleLoadDemo();
              }}
              onRetryEngine={() => {
                void handleRetryEngine();
              }}
            />

            <ControlPanel
              navActive={navEnabled}
              busy={isStarting}
              engineStatus={engine.status}
              engineReady={engineReady}
              mediaKind={mediaKind}
              mediaStatus={mediaStatus}
              facingMode={facingMode}
              frequency={frequency}
              focalLengthPx={focalLengthPx}
              isCalibrated={isCalibrated}
              voiceName={voiceName}
              speechSupported={speechSupported}
              modelTier={modelTier}
              onModelTierChange={handleModelTierChange}
              monitorActive={monitor.active}
              monitorSupport={monitor.support}
              monitorError={monitor.error}
              monitorUrl={monitor.monitorUrl}
              onToggleMonitor={() => {
                void handleToggleMonitor();
              }}
              onCopyMonitorUrl={() => {
                void handleCopyMonitorUrl();
              }}
              onTestSpeech={handleTestSpeech}
              onToggleNavigation={() => {
                void handleToggleNavigation();
              }}
              onStartCamera={() => {
                void handleStartCamera();
              }}
              onFlipCamera={() => {
                void handleFlipCamera();
              }}
              onLoadDemo={() => {
                void handleLoadDemo();
              }}
              onFileSelected={(file) => {
                void handleFileSelected(file);
              }}
              onFrequencyChange={handleFrequencyChange}
              onCalibrate={handleCalibrate}
              onResetCalibration={handleResetCalibration}
            />
          </div>

          <aside className="min-w-0 space-y-3.5 lg:sticky lg:top-[88px]" aria-label="播报日志与安全信息">
            <AlertLog logs={logs} onClear={handleClearLogs} />
            <SafetyCard />
            <PrivacyNote />
          </aside>
        </div>

        <footer className="mt-5 border-t border-white/[0.06] pb-3 pt-4">
          <div className="flex flex-col items-start justify-between gap-2 text-[11px] leading-relaxed text-slate-500 sm:flex-row sm:items-center">
            <p>
              声径 SoundPath · YOLOv8n / YOLOv8s 640×640 · onnxruntime-web · 默认本机推理，电脑监看仅走局域网
            </p>
            <p className="font-mono">
              13 类出行目标 · NMS 0.45 · 默认 60° FOV · 中文女声 1.25×
            </p>
          </div>
        </footer>
      </main>
    </div>
  );
}
