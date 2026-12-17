import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AlertLogEntry,
  EngineState,
  HighestRisk,
  MonitorRemoteState,
  ZoneLabel,
} from '../types';
import { formatDistance } from '../vision/distanceEstimator';
import { DETECTION_MODELS } from '../vision/models';
import { formatLogTime, RISK_PRESENTATION } from '../utils/presentation';
import { AlertLog } from './AlertLog';
import { ControlPanel } from './ControlPanel';
import { PrivacyNote, SafetyCard } from './SafetyPanel';
import { StatusBar } from './StatusBar';
import {
  CameraIcon,
  FullscreenIcon,
  LockIcon,
  MonitorIcon,
  RefreshIcon,
} from './Icons';

type ViewerState = 'connecting' | 'waiting' | 'unsupported' | 'offline';

// 手机端 JPEG 编码与端侧推理共用主线程，繁忙时可能出现数秒间隔；状态数据
// 会独立刷新，因此画面新鲜度窗口放宽到 6 秒，避免把正常的帧率波动误判为暂停。
const LIVE_WINDOW_MS = 6000;
const ZONES: ZoneLabel[] = ['左前方', '正前方', '右前方'];
const RISKS: HighestRisk[] = ['safe', 'low', 'medium', 'high'];

function asString(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === 'string' && value.length > 0
    ? value.slice(0, maxLength)
    : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * 网络数据只用于展示，但仍然做一层白名单归一化，避免旧版本或异常数据破坏渲染。
 */
function normalizeRemoteState(raw: unknown): MonitorRemoteState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.navActive !== 'boolean') return null;

  const rawLogs = Array.isArray(value.logs) ? value.logs : [];
  const logs: AlertLogEntry[] = [];
  for (const item of rawLogs.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const priority =
      entry.priority === 'high' || entry.priority === 'medium' ? entry.priority : null;
    const zoneLabel = ZONES.includes(entry.zoneLabel as ZoneLabel)
      ? (entry.zoneLabel as ZoneLabel)
      : null;
    const timestamp = asNumber(entry.timestamp, 0);
    const distanceM = asNumber(entry.distanceM, Number.NaN);
    const label = asString(entry.label, '', 32);
    const reason = asString(entry.reason, '', 120);
    const id = asString(entry.id, '', 80);
    if (!priority || !zoneLabel || !timestamp || !Number.isFinite(distanceM) || !label || !reason || !id) {
      continue;
    }
    logs.push({ id, timestamp, priority, zoneLabel, label, distanceM, reason });
  }

  const backend =
    value.backend === 'webgpu' || value.backend === 'wasm' ? value.backend : null;
  const engineStatus =
    value.engineStatus === 'ready' || value.engineStatus === 'error'
      ? value.engineStatus
      : 'loading';
  const mediaKind =
    value.mediaKind === 'upload' || value.mediaKind === 'demo'
      ? value.mediaKind
      : 'camera';
  const mediaStatus =
    value.mediaStatus === 'ready' ||
    value.mediaStatus === 'loading' ||
    value.mediaStatus === 'error'
      ? value.mediaStatus
      : 'idle';
  const facingMode = value.facingMode === 'user' ? 'user' : 'environment';
  const frequency =
    value.frequency === 'high' || value.frequency === 'low' ? value.frequency : 'standard';
  const nearest = asNumber(value.nearestDistanceM, Number.NaN);

  return {
    navActive: value.navActive,
    fps: Math.min(120, Math.max(0, asNumber(value.fps, 0))),
    highestRisk: RISKS.includes(value.highestRisk as HighestRisk)
      ? (value.highestRisk as HighestRisk)
      : 'safe',
    engineStatus,
    backend,
    modelTier: value.modelTier === 'accurate' ? 'accurate' : 'fast',
    sourceLabel: asString(value.sourceLabel, '手机画面', 48),
    mediaKind,
    mediaStatus,
    facingMode,
    frequency,
    focalLengthPx: Math.max(1, asNumber(value.focalLengthPx, 624)),
    isCalibrated: value.isCalibrated === true,
    voiceName: typeof value.voiceName === 'string' ? value.voiceName.slice(0, 120) : null,
    speechSupported: value.speechSupported === true,
    detectionsCount: Math.max(0, Math.floor(asNumber(value.detectionsCount, 0))),
    nearestDistanceM: Number.isFinite(nearest) ? nearest : null,
    logs,
    monitorActive: true,
    monitorUrl: asString(
      value.monitorUrl,
      typeof window === 'undefined' ? '/monitor' : `${window.location.origin}/monitor`,
      300,
    ),
    sentAt: asNumber(value.sentAt, Date.now()),
  };
}

function WaitingShell({
  viewerState,
  onReconnect,
}: {
  viewerState: ViewerState;
  onReconnect: () => void;
}) {
  const unsupported = viewerState === 'unsupported';
  const offline = viewerState === 'offline';

  return (
    <div className="flex min-h-dvh flex-col bg-[#02050a] text-white">
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-ink-950/95 px-3 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/[0.08] text-accent">
            <MonitorIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold text-white sm:text-base">
              声径 · 电脑完整演示
            </h1>
            <p className="truncate text-[11px] text-slate-400">
              手机网站整体镜像 · 只读
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold ${
            unsupported || offline
              ? 'border-danger/30 bg-danger/10 text-danger'
              : 'border-warning/30 bg-warning/10 text-warning'
          }`}
          aria-live="polite"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${unsupported || offline ? 'bg-danger' : 'animate-soft-pulse bg-warning'}`}
            aria-hidden="true"
          />
          {unsupported ? '服务未启用' : offline ? '连接中断' : '等待手机'}
        </span>
      </header>

      <main className="flex flex-1 items-center justify-center p-4">
        {unsupported ? (
          <div className="max-w-xl rounded-2xl border border-danger/25 bg-danger/[0.06] p-5 text-center">
            <p className="text-base font-semibold text-white">本页面没有完整监看中继</p>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-300">
              完整网站镜像需要由
              <code className="mx-1 rounded bg-black/30 px-1 py-0.5 font-mono text-[11px]">
                vite.config.ts
              </code>
              启用的本地中继服务。请通过
              <code className="mx-1 rounded bg-black/30 px-1 py-0.5 font-mono text-[11px]">
                npm run dev
              </code>
              或
              <code className="mx-1 rounded bg-black/30 px-1 py-0.5 font-mono text-[11px]">
                npm run preview
              </code>
              启动本应用，而不是直接打开静态文件。
            </p>
            <button
              type="button"
              onClick={onReconnect}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/[0.15] bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/[0.1] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RefreshIcon className="h-4 w-4" />
              重新连接
            </button>
          </div>
        ) : offline ? (
          <div className="max-w-md rounded-2xl border border-danger/25 bg-danger/[0.06] p-5 text-center">
            <p className="text-base font-semibold text-white">无法连接监看服务</p>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-300">
              请检查电脑端开发/预览服务是否仍在运行，以及手机和电脑是否在同一局域网。
            </p>
            <button
              type="button"
              onClick={onReconnect}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/[0.15] bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/[0.1] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RefreshIcon className="h-4 w-4" />
              重新连接
            </button>
          </div>
        ) : (
          <div className="w-full max-w-2xl px-2 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/20 bg-accent/[0.07] text-accent">
              <CameraIcon className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-white">等待手机网站画面</h2>
            <p className="mx-auto mt-2 max-w-lg text-[13px] leading-relaxed text-slate-300">
              手机开启“电脑监看”后，这里会显示完整的声径网站：顶部状态栏、实时检测画面、
              控制面板、FPS、风险等级、语音日志和安全提示都会实时同步。
            </p>
            <ol className="mx-auto mt-4 grid max-w-xl gap-2 text-left text-xs text-slate-400 sm:grid-cols-2">
              {[
                '手机与这台电脑连接同一个 Wi-Fi。',
                '手机浏览器打开同一个 https:// 地址，启动语音导航。',
                '手机点击“04 电脑监看 → 开启电脑监看”。',
                '保持手机屏幕常亮并停留在声径页面。',
              ].map((step, index) => (
                <li
                  key={step}
                  className="flex gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2.5"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/10 font-mono text-[10px] text-accent">
                    {index + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
            {viewerState === 'connecting' && (
              <p className="mt-4 text-[11px] text-slate-500" role="status">
                正在检查监看服务…
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function MirrorCameraCard({
  frameUrl,
  state,
  isLive,
  isStale,
}: {
  frameUrl: string | null;
  state: MonitorRemoteState;
  isLive: boolean;
  isStale: boolean;
}) {
  const risk = state.navActive ? RISK_PRESENTATION[state.highestRisk] : null;
  const nearest =
    state.nearestDistanceM !== null ? formatDistance(state.nearestDistanceM) : null;
  const summary = state.navActive
    ? `实时检测画面，共 ${state.detectionsCount} 个出行相关目标${nearest ? `，最近目标约 ${nearest}` : ''}。`
    : '手机端实时画面当前为待机状态。';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-white/[0.09] bg-ink-900/[0.85] shadow-panel"
      aria-labelledby="live-view-title"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-3.5 py-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-2.5 w-2.5 shrink-0 rounded-full ${
              state.navActive
                ? 'bg-safe shadow-[0_0_12px_rgba(74,222,128,0.85)]'
                : 'bg-slate-600'
            } ${isLive ? 'animate-soft-pulse' : ''}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 id="live-view-title" className="text-[15px] font-semibold text-white">
                实时检测画面
              </h2>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold tracking-[0.16em] ${
                  state.navActive ? 'bg-safe/[0.15] text-safe' : 'bg-white/[0.08] text-slate-200'
                }`}
              >
                {state.navActive ? '检测中' : '预览'}
              </span>
            </div>
            <p className="truncate text-xs text-slate-300">
              {state.sourceLabel} · 三区分隔 · 手机端推理
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-accent/25 bg-accent/[0.08] px-2 py-1 text-[11px] font-medium text-accent">
            <MonitorIcon className="hidden h-3 w-3 sm:inline" />
            手机同步
          </span>
          <span className="hidden rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-300 sm:inline">
            {DETECTION_MODELS[state.modelTier].name} · 640
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLive ? 'animate-soft-pulse bg-safe' : 'bg-current opacity-60'}`}
              aria-hidden="true"
            />
            {isLive ? 'LIVE' : 'WAIT'}
          </span>
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden bg-ink-950">
        {frameUrl ? (
          <img
            src={frameUrl}
            alt={summary}
            className={`h-full w-full object-contain transition-opacity duration-200 ${
              isLive ? 'opacity-100' : 'opacity-60'
            }`}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-slate-400">正在等待手机检测帧…</p>
          </div>
        )}

        {state.navActive && (
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px animate-scan-line bg-gradient-to-r from-transparent via-accent/75 to-transparent"
            aria-hidden="true"
          />
        )}
        {state.navActive && state.highestRisk !== 'safe' && (
          <div
            className={`pointer-events-none absolute inset-0 z-[5] ring-2 ring-inset ${
              state.highestRisk === 'high'
                ? 'ring-danger/[0.35]'
                : state.highestRisk === 'medium'
                  ? 'ring-warning/[0.28]'
                  : 'ring-lowrisk/[0.2]'
            }`}
            aria-hidden="true"
          />
        )}

        <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-white/[0.14] bg-black/60 px-2 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-sm">
            {state.detectionsCount} 个目标
          </span>
          {nearest && (
            <span className="rounded-md border border-white/[0.14] bg-black/60 px-2 py-1 font-mono text-[11px] text-slate-100 backdrop-blur-sm">
              最近 {nearest}
            </span>
          )}
          {risk && (
            <span
              className={`rounded-md border px-2 py-1 text-[11px] font-semibold backdrop-blur-sm ${risk.borderClass} ${risk.bgClass} ${risk.textClass}`}
            >
              {risk.label}
            </span>
          )}
        </div>

        {isStale && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
            <div className="rounded-xl border border-warning/30 bg-ink-950/90 px-4 py-3 text-center shadow-panel">
              <p className="text-sm font-semibold text-warning">手机画面已暂停</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                请保持手机屏幕亮起、页面在前台，并确认“电脑监看”仍然开启。
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-3 py-2.5 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-full bg-danger" aria-hidden="true" />
            高危
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-full bg-warning" aria-hidden="true" />
            中危
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-full bg-lowrisk" aria-hidden="true" />
            低危
          </span>
          <span>白线为左/中/右分区</span>
        </div>
        <span className="inline-flex items-center gap-1.5 text-slate-500">
          <LockIcon className="h-3 w-3" />
          检测帧只在局域网中继，不写入磁盘
        </span>
      </div>
    </section>
  );
}

/**
 * 电脑端“完整网站”演示页。
 *
 * 手机把检测画布 JPEG 和网站状态（导航、FPS、风险、日志、控件状态）发送到本项目
 * 的局域网中继；本页用这些数据实时重建手机上的整个网站界面。由于 iOS 不允许网页
 * 直接抓取整个手机屏幕，这不是系统级的屏幕镜像，而是完整网站内容与效果的实时镜像。
 */
export function MonitorPage() {
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [lastFrameAt, setLastFrameAt] = useState(0);
  const [remoteState, setRemoteState] = useState<MonitorRemoteState | null>(null);
  const [viewerState, setViewerState] = useState<ViewerState>('connecting');
  const [now, setNow] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const frameUrlRef = useRef<string | null>(null);
  const etagRef = useRef<string | null>(null);

  const clearFrame = useCallback(() => {
    if (frameUrlRef.current) {
      URL.revokeObjectURL(frameUrlRef.current);
      frameUrlRef.current = null;
    }
    setFrameUrl(null);
    setLastFrameAt(0);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // 部分浏览器需要更明确的用户手势，保留 F11 作为后备。
    }
  }, []);

  useEffect(() => {
    document.title = '声径 · 电脑完整演示';
    return () => {
      document.title = '声径 SoundPath · 盲人出行辅助';
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleFullscreen]);

  // 轮询检测画布帧。ETag / 304 避免重复下载未变化的帧。
  useEffect(() => {
    let stopped = false;
    let blocked = false;
    let pollTimer: number | null = null;
    const controller = new AbortController();

    const schedule = (delay: number) => {
      if (stopped || blocked) return;
      pollTimer = window.setTimeout(() => {
        void poll();
      }, delay);
    };

    const poll = async (): Promise<void> => {
      if (stopped || blocked) return;
      if (document.hidden) {
        schedule(700);
        return;
      }

      let delay = 130;
      try {
        const headers: HeadersInit = {};
        if (etagRef.current) headers['If-None-Match'] = etagRef.current;
        const response = await fetch('/api/monitor/frame', {
          cache: 'no-store',
          headers,
          signal: controller.signal,
        });

        if (response.status === 304) {
          delay = 130;
        } else if (response.status === 204) {
          etagRef.current = null;
          clearFrame();
          setRemoteState(null);
          setViewerState('waiting');
          delay = 450;
        } else if (response.status === 200) {
          const contentType = response.headers.get('content-type') ?? '';
          if (!contentType.includes('image/jpeg')) {
            blocked = true;
            setViewerState('unsupported');
            return;
          }
          const blob = await response.blob();
          if (!blob.size) throw new Error('empty frame');
          const nextUrl = URL.createObjectURL(blob);
          if (frameUrlRef.current) URL.revokeObjectURL(frameUrlRef.current);
          frameUrlRef.current = nextUrl;
          setFrameUrl(nextUrl);
          etagRef.current = response.headers.get('etag');
          setLastFrameAt(Date.now());
          setViewerState('waiting');
          delay = 130;
        } else if (response.status === 404 || response.status === 405) {
          blocked = true;
          setViewerState('unsupported');
          return;
        } else {
          setViewerState('offline');
          delay = 900;
        }
      } catch (error) {
        if (stopped || (error instanceof DOMException && error.name === 'AbortError')) return;
        setViewerState('offline');
        delay = 900;
      }

      schedule(delay);
    };

    void poll();
    return () => {
      stopped = true;
      controller.abort();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
    };
  }, [clearFrame, reloadKey]);

  // 完整网站状态单独轮询，避免为状态刷新拖慢视频帧。
  useEffect(() => {
    let stopped = false;
    let blocked = false;
    let pollTimer: number | null = null;
    const controller = new AbortController();

    const schedule = (delay: number) => {
      if (stopped || blocked) return;
      pollTimer = window.setTimeout(() => {
        void poll();
      }, delay);
    };

    const poll = async (): Promise<void> => {
      if (stopped || blocked) return;
      if (document.hidden) {
        schedule(1000);
        return;
      }

      let delay = 600;
      try {
        const response = await fetch('/api/monitor/state', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const contentType = response.headers.get('content-type') ?? '';
        if (response.ok && contentType.includes('application/json')) {
          const payload = (await response.json()) as { state?: unknown };
          const nextState = normalizeRemoteState(payload.state);
          setRemoteState(nextState);
          if (nextState) delay = 600;
          else delay = 700;
        } else if (response.status === 404 || contentType.includes('text/html')) {
          blocked = true;
          setViewerState('unsupported');
          return;
        } else {
          delay = 1000;
        }
      } catch (error) {
        if (stopped || (error instanceof DOMException && error.name === 'AbortError')) return;
        delay = 1000;
      }

      schedule(delay);
    };

    void poll();
    return () => {
      stopped = true;
      controller.abort();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
    };
  }, [reloadKey]);

  useEffect(() => {
    return () => {
      if (frameUrlRef.current) {
        URL.revokeObjectURL(frameUrlRef.current);
        frameUrlRef.current = null;
      }
    };
  }, []);

  const reconnect = () => {
    clearFrame();
    setRemoteState(null);
    etagRef.current = null;
    setViewerState('connecting');
    setReloadKey((value) => value + 1);
  };

  const isLive = lastFrameAt > 0 && now - lastFrameAt < LIVE_WINDOW_MS;
  const isStale = Boolean(remoteState && frameUrl) && !isLive;

  if (!remoteState) {
    return <WaitingShell viewerState={viewerState} onReconnect={reconnect} />;
  }

  const engine: EngineState = {
    status: remoteState.engineStatus,
    backend: remoteState.backend,
    progress: 100,
    stage: '手机端模型已就绪',
    message: null,
    fallbackReason: null,
  };
  const statusText = !isLive
    ? viewerState === 'offline'
      ? '连接中断'
      : '信号暂停'
    : remoteState.navActive
      ? '实时同步'
      : '手机待机';
  const statusClasses = !isLive
    ? 'border-warning/30 bg-warning/10 text-warning'
    : 'border-safe/30 bg-safe/10 text-safe';

  return (
    <div className="min-h-dvh bg-ink-950 text-slate-100">
      <StatusBar
        engine={engine}
        fps={remoteState.fps}
        highestRisk={remoteState.highestRisk}
        navActive={remoteState.navActive}
      />

      <main className="mx-auto max-w-[1440px] px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pt-4 lg:px-8">
        {!isFullscreen && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/[0.055] px-3.5 py-2.5">
            <div className="flex min-w-0 items-start gap-2.5">
              <MonitorIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-white">
                  电脑演示镜像
                  <span className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                    只读
                  </span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  手机端网站的完整界面与实时数据 —— 状态栏、检测画面、控制面板、
                  FPS、风险等级和语音日志。操作请在手机上完成。
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold ${statusClasses}`}
                aria-live="polite"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${isLive ? 'animate-soft-pulse bg-safe' : 'bg-current'}`}
                  aria-hidden="true"
                />
                {statusText}
              </span>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="全屏展示完整手机网站镜像"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <FullscreenIcon className="h-4 w-4" />
                全屏
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(340px,0.82fr)] lg:items-start lg:gap-5">
          <div className="min-w-0 space-y-3.5">
            <MirrorCameraCard
              frameUrl={frameUrl}
              state={remoteState}
              isLive={isLive}
              isStale={isStale}
            />

            <ControlPanel
              navActive={remoteState.navActive}
              busy={false}
              engineStatus={remoteState.engineStatus}
              engineReady={remoteState.engineStatus === 'ready'}
              mediaKind={remoteState.mediaKind}
              mediaStatus={remoteState.mediaStatus}
              facingMode={remoteState.facingMode}
              frequency={remoteState.frequency}
              focalLengthPx={remoteState.focalLengthPx}
              isCalibrated={remoteState.isCalibrated}
              voiceName={remoteState.voiceName}
              speechSupported={remoteState.speechSupported}
              modelTier={remoteState.modelTier}
              onModelTierChange={() => undefined}
              monitorActive
              monitorSupport="available"
              monitorError={null}
              monitorUrl={remoteState.monitorUrl}
              onToggleMonitor={() => undefined}
              onCopyMonitorUrl={() => undefined}
              onTestSpeech={() => undefined}
              onToggleNavigation={() => undefined}
              onStartCamera={() => undefined}
              onFlipCamera={() => undefined}
              onLoadDemo={() => undefined}
              onFileSelected={() => undefined}
              onFrequencyChange={() => undefined}
              onCalibrate={() => undefined}
              onResetCalibration={() => undefined}
              readOnly
            />
          </div>

          <aside
            className="min-w-0 space-y-3.5 lg:sticky lg:top-[88px]"
            aria-label="播报日志与安全信息"
          >
            <AlertLog
              logs={remoteState.logs}
              onClear={() => undefined}
              readOnly
            />
            <SafetyCard />
            <PrivacyNote />
          </aside>
        </div>

        <footer className="mt-5 border-t border-white/[0.06] pb-3 pt-4">
          <div className="flex flex-col items-start justify-between gap-2 text-[11px] leading-relaxed text-slate-500 sm:flex-row sm:items-center">
            <p>
              声径 SoundPath · 电脑只读镜像 · 手机端 {DETECTION_MODELS[remoteState.modelTier].name} 640×640 · 状态每秒同步
            </p>
            <p className="font-mono">
              {remoteState.logs.length > 0
                ? `最近日志 ${formatLogTime(remoteState.logs[0].timestamp)}`
                : '等待播报触发'}{' '}
              · F 全屏 · F11 浏览器全屏
            </p>
          </div>
        </footer>
      </main>

      {isFullscreen && (
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          className="fixed bottom-4 right-4 z-50 inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.18] bg-black/60 px-3 text-xs font-semibold text-white opacity-80 backdrop-blur-sm transition hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="退出全屏查看"
        >
          <FullscreenIcon className="h-4 w-4" />
          退出全屏
        </button>
      )}
    </div>
  );
}
