import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { MonitorRemoteState, MonitorViewData } from '../types';

export type MonitorSupport = 'checking' | 'available' | 'unavailable';

interface MonitorBroadcaster {
  active: boolean;
  support: MonitorSupport;
  error: string | null;
  monitorUrl: string;
  start: () => Promise<boolean>;
  stop: () => void;
  updateViewData: (data: MonitorViewData) => void;
}

const MONITOR_FRAME_ENDPOINT = '/api/monitor/frame';
const MONITOR_STATE_ENDPOINT = '/api/monitor/state';
const MONITOR_STATUS_ENDPOINT = '/api/monitor/status';
const SEND_INTERVAL_MS = 250;
const STATE_INTERVAL_MS = 650;
const CAPTURE_MAX_WIDTH = 900;
const JPEG_QUALITY = 0.62;

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

interface WakeLockNavigator {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

function describeMonitorError(error: unknown): string {
  if (error instanceof TypeError) {
    return '无法连接电脑监看服务。请确认手机与电脑在同一局域网，且电脑端开发/预览服务正在运行。';
  }
  return error instanceof Error ? error.message : '电脑监看启动失败，请重试。';
}

/**
 * 把 CameraView 已经合成好的检测画布（视频 + 框 + 距离标签 + 三区线）和完整网站
 * 状态（FPS、风险、日志、控件状态）通过局域网发送给电脑监看页。电脑据此重建
 * 整个手机网站界面，而不只是显示检测画面。
 *
 * 该功能依赖 vite.config.ts 中的本地监看中继；纯静态部署时会被检测为不可用。
 */
export function useMonitorBroadcaster(
  canvasRef: RefObject<HTMLCanvasElement | null>,
): MonitorBroadcaster {
  const [active, setActive] = useState(false);
  const [support, setSupport] = useState<MonitorSupport>('checking');
  const [error, setError] = useState<string | null>(null);
  const supportRef = useRef<MonitorSupport>('checking');
  const activeRef = useRef(false);
  const mountedRef = useRef(true);
  const timerRef = useRef<number | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameInFlightRef = useRef<Promise<void> | null>(null);
  const stateInFlightRef = useRef<Promise<void> | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const viewDataRef = useRef<MonitorViewData | null>(null);

  const monitorUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URL('monitor', `${window.location.origin}/`).toString();
  }, []);

  const setSupportState = useCallback((next: MonitorSupport) => {
    supportRef.current = next;
    if (mountedRef.current) setSupport(next);
  }, []);

  const updateViewData = useCallback((data: MonitorViewData) => {
    viewDataRef.current = data;
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel) {
      void sentinel.release().catch(() => undefined);
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (
      !activeRef.current ||
      typeof document === 'undefined' ||
      document.visibilityState !== 'visible' ||
      wakeLockRef.current
    ) {
      return;
    }
    const wakeLockApi = (navigator as unknown as WakeLockNavigator).wakeLock;
    if (!wakeLockApi) return;
    try {
      const sentinel = await wakeLockApi.request('screen');
      if (!activeRef.current) {
        await sentinel.release();
        return;
      }
      wakeLockRef.current = sentinel;
      sentinel.addEventListener('release', () => {
        if (wakeLockRef.current === sentinel) wakeLockRef.current = null;
      });
    } catch {
      // 屏幕常亮不受支持时保持原状，PC 端会通过帧时间检测到中断。
    }
  }, []);

  const clearRemoteFrameAfterPendingSend = useCallback(() => {
    const pending = [frameInFlightRef.current, stateInFlightRef.current].filter(
      (operation): operation is Promise<void> => operation !== null,
    );
    void (async () => {
      if (pending.length > 0) {
        await Promise.allSettled(pending);
      }
      try {
        await fetch(MONITOR_FRAME_ENDPOINT, {
          method: 'DELETE',
          cache: 'no-store',
        });
      } catch {
        // 页面卸载/离线时忽略；电脑端会在数秒无新帧后显示中断。
      }
    })();
  }, []);

  const stop = useCallback(() => {
    const wasActive = activeRef.current;
    activeRef.current = false;
    clearTimer();
    releaseWakeLock();
    if (mountedRef.current) {
      setActive(false);
      setError(null);
    }
    if (wasActive || frameInFlightRef.current || stateInFlightRef.current) {
      clearRemoteFrameAfterPendingSend();
    }
  }, [clearRemoteFrameAfterPendingSend, clearTimer, releaseWakeLock]);

  /** 从检测 Canvas 生成一帧 JPEG，必要时缩放到 960px 宽。 */
  const captureFrame = useCallback(async (): Promise<Blob> => {
    const source = canvasRef.current;
    if (!source || source.width < 2 || source.height < 2) {
      throw new Error('手机画面尚未就绪，请稍候再开启电脑监看。');
    }

    let captureCanvas = captureCanvasRef.current;
    if (!captureCanvas) {
      captureCanvas = document.createElement('canvas');
      captureCanvasRef.current = captureCanvas;
    }

    const targetWidth = Math.min(CAPTURE_MAX_WIDTH, source.width);
    const scale = targetWidth / source.width;
    const targetHeight = Math.max(1, Math.round(source.height * scale));
    if (captureCanvas.width !== targetWidth || captureCanvas.height !== targetHeight) {
      captureCanvas.width = targetWidth;
      captureCanvas.height = targetHeight;
    }

    const context = captureCanvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('无法准备电脑监看画面。');
    context.fillStyle = '#03070d';
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      captureCanvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY);
    });
    if (!blob) throw new Error('无法编码电脑监看画面。');
    return blob;
  }, [canvasRef]);

  const sendState = useCallback(async (): Promise<void> => {
    if (!activeRef.current || !viewDataRef.current || stateInFlightRef.current) return;
    const payload: MonitorRemoteState = {
      ...viewDataRef.current,
      monitorActive: true,
      monitorUrl,
      sentAt: Date.now(),
    };

    const operation = (async () => {
      const response = await fetch(MONITOR_STATE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SoundPath-Monitor': '1',
        },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.includes('application/json')) {
        if (response.status === 404 || contentType.includes('text/html')) {
          setSupportState('unavailable');
          throw new Error(
            '当前页面没有启用完整电脑监看服务。请通过 npm run dev 或 npm run preview 启动，而不是普通静态服务器。',
          );
        }
        throw new Error(`电脑监看状态发送失败（HTTP ${response.status}）。`);
      }
      const result = (await response.json()) as { ok?: boolean };
      if (result.ok !== true) throw new Error('电脑监看服务未确认收到网站状态。');
    })();

    stateInFlightRef.current = operation;
    try {
      await operation;
    } finally {
      if (stateInFlightRef.current === operation) stateInFlightRef.current = null;
    }
  }, [monitorUrl, setSupportState]);

  // 网站状态独立于 JPEG 编码循环发送。即使手机端生成一帧较慢，电脑上的
  // 风险、FPS、日志和控件高亮仍然持续更新。
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      void sendState().catch(() => undefined);
    }, STATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [active, sendState]);

  const sendFrame = useCallback(async (): Promise<void> => {
    if (!activeRef.current) return;
    const blob = await captureFrame();
    if (!activeRef.current) return;

    const operation = (async () => {
      const response = await fetch(MONITOR_FRAME_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'image/jpeg',
          'X-SoundPath-Monitor': '1',
        },
        body: blob,
        cache: 'no-store',
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.includes('application/json')) {
        if (response.status === 404 || contentType.includes('text/html')) {
          setSupportState('unavailable');
          throw new Error(
            '当前页面没有启用电脑监看服务。请通过 npm run dev 或 npm run preview 启动，而不是普通静态服务器。',
          );
        }
        throw new Error(`电脑监看发送失败（HTTP ${response.status}）。`);
      }
      const result = (await response.json()) as { ok?: boolean };
      if (result.ok !== true) throw new Error('电脑监看服务未确认收到画面。');
    })();

    frameInFlightRef.current = operation;
    try {
      await operation;
    } finally {
      if (frameInFlightRef.current === operation) frameInFlightRef.current = null;
    }
  }, [captureFrame, setSupportState]);

  const scheduleLoop = useCallback(() => {
    clearTimer();
    if (!activeRef.current) return;

    const tick = async () => {
      if (!activeRef.current) return;
      try {
        await sendFrame();
      } catch (sendError) {
        if (!activeRef.current) return;
        activeRef.current = false;
        clearTimer();
        releaseWakeLock();
        if (mountedRef.current) {
          setActive(false);
          setError(describeMonitorError(sendError));
        }
        clearRemoteFrameAfterPendingSend();
        return;
      }

      if (activeRef.current) {
        timerRef.current = window.setTimeout(() => {
          void tick();
        }, SEND_INTERVAL_MS);
      }
    };

    timerRef.current = window.setTimeout(() => {
      void tick();
    }, SEND_INTERVAL_MS);
  }, [clearRemoteFrameAfterPendingSend, clearTimer, releaseWakeLock, sendFrame]);

  const start = useCallback(async (): Promise<boolean> => {
    if (activeRef.current) return true;
    if (supportRef.current === 'unavailable') {
      setError(
        '当前页面没有启用电脑监看服务。请通过 npm run dev 或 npm run preview 启动后再试。',
      );
      return false;
    }
    if (!canvasRef.current) {
      setError('手机画面尚未就绪，请稍候再试。');
      return false;
    }

    setError(null);
    activeRef.current = true;
    try {
      await sendFrame();
      await sendState();
      if (!mountedRef.current) {
        activeRef.current = false;
        return false;
      }
      setActive(true);
      setSupportState('available');
      void acquireWakeLock();
      scheduleLoop();
      return true;
    } catch (startError) {
      activeRef.current = false;
      releaseWakeLock();
      if (mountedRef.current) {
        setActive(false);
        setError(describeMonitorError(startError));
      }
      clearRemoteFrameAfterPendingSend();
      return false;
    }
  }, [
    acquireWakeLock,
    canvasRef,
    clearRemoteFrameAfterPendingSend,
    releaseWakeLock,
    scheduleLoop,
    sendFrame,
    sendState,
    setSupportState,
  ]);

  // 检查服务端是否由带监看中继的 Vite server 提供。
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(MONITOR_STATUS_ENDPOINT, { cache: 'no-store' });
        const contentType = response.headers.get('content-type') ?? '';
        if (!response.ok || !contentType.includes('application/json')) {
          throw new Error('没有监看中继');
        }
        const result = (await response.json()) as { available?: boolean };
        if (!cancelled && !activeRef.current) {
          setSupportState(result.available === true ? 'available' : 'unavailable');
        }
      } catch {
        if (!cancelled && !activeRef.current) {
          setSupportState('unavailable');
        }
      }
    })();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      mountedRef.current = false;
      activeRef.current = false;
      clearTimer();
      releaseWakeLock();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearRemoteFrameAfterPendingSend();
      if (captureCanvasRef.current) {
        captureCanvasRef.current.width = 1;
        captureCanvasRef.current.height = 1;
        captureCanvasRef.current = null;
      }
    };
  }, [
    acquireWakeLock,
    clearRemoteFrameAfterPendingSend,
    clearTimer,
    releaseWakeLock,
    setSupportState,
  ]);

  return {
    active,
    support,
    error,
    monitorUrl,
    start,
    stop,
    updateViewData,
  };
}
