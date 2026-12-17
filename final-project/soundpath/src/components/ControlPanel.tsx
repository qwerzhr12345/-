import { useRef } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import type {
  DetectionModelTier,
  EngineStatus,
  FacingMode,
  MediaKind,
  MediaStatus,
  SpeechFrequency,
} from '../types';
import type { MonitorSupport } from '../hooks/useMonitorBroadcaster';
import { DETECTION_MODELS } from '../vision/models';
import {
  CALIBRATION_DISTANCE_M,
  formatDistance,
} from '../vision/distanceEstimator';
import {
  FREQUENCY_DESCRIPTIONS,
  FREQUENCY_LABELS,
  formatFocalLength,
} from '../utils/presentation';
import {
  AlertTriangleIcon,
  CameraIcon,
  CopyIcon,
  FilmIcon,
  MonitorIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  RulerIcon,
  SpeakerIcon,
  UploadIcon,
} from './Icons';

interface ControlPanelProps {
  navActive: boolean;
  busy: boolean;
  engineStatus: EngineStatus;
  engineReady: boolean;
  mediaKind: MediaKind;
  mediaStatus: MediaStatus;
  facingMode: FacingMode;
  frequency: SpeechFrequency;
  focalLengthPx: number;
  isCalibrated: boolean;
  voiceName: string | null;
  speechSupported: boolean;
  modelTier: DetectionModelTier;
  onModelTierChange: (tier: DetectionModelTier) => void;
  monitorActive: boolean;
  monitorSupport: MonitorSupport;
  monitorError: string | null;
  monitorUrl: string;
  onToggleMonitor: () => void;
  onCopyMonitorUrl: () => void;
  onTestSpeech: () => void;
  onToggleNavigation: () => void;
  onStartCamera: () => void;
  onFlipCamera: () => void;
  onLoadDemo: () => void;
  onFileSelected: (file: File) => void;
  onFrequencyChange: (frequency: SpeechFrequency) => void;
  onCalibrate: () => void;
  onResetCalibration: () => void;
  /** 电脑端镜像页：保持控件完整外观，但禁止在电脑上误操作手机。 */
  readOnly?: boolean;
}

interface SourceButtonProps {
  active: boolean;
  label: string;
  detail: string;
  ariaLabel: string;
  onClick: () => void;
  icon: ReactNode;
}

function SourceButton({
  active,
  label,
  detail,
  ariaLabel,
  onClick,
  icon,
}: SourceButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={active}
      className={`group relative flex min-h-[62px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/60 ${
        active
          ? 'border-accent/50 bg-accent/[0.12] text-accent shadow-[inset_0_1px_0_rgba(94,234,212,0.14)]'
          : 'border-white/10 bg-white/[0.035] text-slate-300 hover:border-white/20 hover:bg-white/[0.07]'
      }`}
    >
      <span className={`${active ? 'text-accent' : 'text-slate-400'}`}>{icon}</span>
      <span className="text-[13px] font-semibold leading-none text-white">{label}</span>
      <span className={`text-[11px] leading-tight ${active ? 'text-accent/90' : 'text-slate-400'}`}>
        {detail}
      </span>
      {active && (
        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
      )}
    </button>
  );
}

function SectionHeading({
  index,
  title,
  trailing,
}: {
  index: string;
  title: string;
  trailing?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.18em] text-slate-400">
          {index}
        </span>
        <h3 className="text-[13px] font-semibold tracking-wide text-slate-200">{title}</h3>
      </div>
      {trailing}
    </div>
  );
}

function LoadingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      <span className="h-1 w-1 animate-soft-pulse rounded-full bg-current" />
      <span className="h-1 w-1 animate-soft-pulse rounded-full bg-current [animation-delay:180ms]" />
      <span className="h-1 w-1 animate-soft-pulse rounded-full bg-current [animation-delay:360ms]" />
    </span>
  );
}

/**
 * 底部盲操控制区。主按钮占最大触控面积，所有按钮都有完整的中文 aria-label。
 */
export function ControlPanel({
  navActive,
  busy,
  engineStatus,
  engineReady,
  mediaKind,
  mediaStatus,
  facingMode,
  frequency,
  focalLengthPx,
  isCalibrated,
  voiceName,
  speechSupported,
  modelTier,
  onModelTierChange,
  monitorActive,
  monitorSupport,
  monitorError,
  monitorUrl,
  onToggleMonitor,
  onCopyMonitorUrl,
  onTestSpeech,
  onToggleNavigation,
  onStartCamera,
  onFlipCamera,
  onLoadDemo,
  onFileSelected,
  onFrequencyChange,
  onCalibrate,
  onResetCalibration,
  readOnly = false,
}: ControlPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const primaryAria = navActive
    ? '暂停语音导航。暂停后将停止障碍物播报、关闭摄像头并释放推理资源'
    : '开启语音导航。开启后将实时检测障碍物、估算距离并进行中文语音提醒';
  const primarySubtext = navActive
    ? '正在实时检测前方 · 再次点击可暂停并释放摄像头'
    : engineStatus === 'loading'
      ? '模型准备中，点击后仍会尝试启动'
      : engineStatus === 'error'
        ? '模型不可用，请先在画面区域重新加载'
        : mediaStatus === 'loading'
          ? '信号源准备中，请稍候'
          : '实时检测 · 方位 · 距离 · 语音提醒';

  const cameraDetail =
    facingMode === 'environment' ? '后置 · 默认' : '前置 · 自动镜像';
  const flipTarget = facingMode === 'environment' ? '前置' : '后置';

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFileSelected(file);
  };

  return (
    <section
      className="rounded-2xl border border-white/[0.09] bg-ink-900/[0.78] p-3 shadow-panel sm:p-4"
      aria-labelledby="controls-title"
    >
      <div className="sr-only">
        <h2 id="controls-title">盲操控制面板</h2>
      </div>

      <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
      <button
        type="button"
        onClick={onToggleNavigation}
        disabled={busy}
        aria-label={primaryAria}
        aria-pressed={navActive}
        aria-busy={busy}
        className={`group relative flex min-h-[96px] w-full items-center justify-between gap-4 overflow-hidden rounded-2xl px-5 py-4 text-left transition duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-offset-4 focus-visible:ring-offset-ink-950 sm:min-h-[100px] sm:px-6 ${
          navActive
            ? 'bg-gradient-to-br from-rose-600 to-red-600 text-white shadow-[0_18px_60px_-24px_rgba(225,29,72,0.9)] focus-visible:ring-rose-300'
            : 'bg-gradient-to-br from-emerald-300 via-teal-300 to-cyan-300 text-slate-950 shadow-[0_18px_60px_-22px_rgba(45,212,191,0.75)] focus-visible:ring-accent'
        } ${busy ? 'cursor-wait opacity-80' : 'hover:brightness-[1.045] active:brightness-95'}`}
      >
        <span
          className="pointer-events-none absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/20 blur-2xl"
          aria-hidden="true"
        />
        <span className="relative flex min-w-0 items-center gap-3.5 sm:gap-4">
          <span
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full sm:h-16 sm:w-16 ${
              navActive ? 'bg-white/[0.18] text-white' : 'bg-slate-950/[0.12] text-slate-950'
            }`}
            aria-hidden="true"
          >
            {busy ? (
              <LoadingDots />
            ) : navActive ? (
              <PauseIcon className="h-7 w-7 sm:h-8 sm:w-8" />
            ) : (
              <PlayIcon className="h-8 w-8 translate-x-0.5 sm:h-9 sm:w-9" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-[22px] font-black leading-tight tracking-tight sm:text-[26px]">
              {busy
                ? '正在启动语音导航'
                : navActive
                  ? '暂停语音导航'
                  : '开启语音导航'}
            </span>
            <span
              className={`mt-1.5 block text-xs font-medium leading-snug sm:text-[13px] ${
                navActive ? 'text-white/[0.9]' : 'text-slate-900/75'
              }`}
            >
              {primarySubtext}
            </span>
          </span>
        </span>
        <span
          className={`relative hidden shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold md:inline-flex ${
            navActive
              ? 'border-white/30 bg-white/[0.15] text-white'
              : 'border-slate-950/[0.15] bg-slate-950/[0.07] text-slate-900'
          }`}
          aria-hidden="true"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${navActive ? 'animate-soft-pulse bg-white' : 'bg-slate-950/70'}`}
          />
          {navActive ? '运行中' : '就绪'}
        </span>
      </button>

      <div className="mt-3 space-y-3">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
          <SectionHeading
            index="01"
            title="视频源与识别模型"
            trailing={
              mediaKind === 'camera' ? (
                <button
                  type="button"
                  onClick={onFlipCamera}
                  aria-label={`切换为${flipTarget}摄像头`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <RefreshIcon className="h-3 w-3" />
                  切换为{flipTarget}
                </button>
              ) : undefined
            }
          />
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="视频信号源选择">
            <SourceButton
              active={mediaKind === 'camera'}
              label="摄像头"
              detail={cameraDetail}
              ariaLabel={`切换为${facingMode === 'environment' ? '后置' : '前置'}摄像头画面`}
              onClick={onStartCamera}
              icon={<CameraIcon className="h-5 w-5" />}
            />
            <SourceButton
              active={mediaKind === 'upload'}
              label="上传视频"
              detail="MP4 / WebM"
              ariaLabel="上传本地街景视频，支持 MP4 或 WebM 格式"
              onClick={() => fileInputRef.current?.click()}
              icon={<UploadIcon className="h-5 w-5" />}
            />
            <SourceButton
              active={mediaKind === 'demo'}
              label="内置演示"
              detail="一键街景"
              ariaLabel="加载内置街景演示视频并开始识别"
              onClick={onLoadDemo}
              icon={<FilmIcon className="h-5 w-5" />}
            />
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,.mp4,.webm"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="选择本地街景视频文件"
          />
          <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
            {engineStatus === 'loading'
              ? '模型加载中也可以先切换信号源。所有画面只在浏览器内处理。'
              : engineStatus === 'error'
                ? '推理引擎当前不可用，请先在上方画面区域重新加载模型。'
                : '摄像头默认使用后置镜头。切换到前置时会自动镜像预览。'}
          </p>

          <div className="mt-2.5 rounded-xl border border-white/[0.08] bg-ink-950/55 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-slate-200">识别模型</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {DETECTION_MODELS[modelTier].name} ·{' '}
                  {DETECTION_MODELS[modelTier].detail}
                </p>
              </div>
              <div
                className="grid shrink-0 grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-ink-950/70 p-1"
                role="group"
                aria-label="识别模型精度选择"
              >
                {(['fast', 'accurate'] as const).map((tier) => {
                  const active = modelTier === tier;
                  const info = DETECTION_MODELS[tier];
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => onModelTierChange(tier)}
                      disabled={busy || engineStatus === 'loading'}
                      aria-pressed={active}
                      aria-label={`${info.shortLabel}识别模式，${info.name}，${info.detail}`}
                      className={`min-h-10 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed ${
                        active
                          ? tier === 'accurate'
                            ? 'bg-warning text-ink-950'
                            : 'bg-accent text-ink-950'
                          : 'text-slate-400 hover:bg-white/[0.06] disabled:hover:bg-transparent'
                      }`}
                    >
                      {info.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
              精准模式使用更大的 {DETECTION_MODELS.accurate.name}，检测更准但 FPS
              会降低；切换会暂停导航并重新加载模型（约{' '}
              {DETECTION_MODELS.accurate.approxSizeMB} MB）。
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
          <SectionHeading
            index="02"
            title="语音播报频率"
            trailing={
              <span className="flex items-center gap-2">
                <span className="hidden items-center gap-1 text-[11px] text-slate-300 sm:inline-flex">
                  <SpeakerIcon className="h-3.5 w-3.5" />
                  中文女声 · 1.25×
                </span>
                <button
                  type="button"
                  onClick={onTestSpeech}
                  aria-label="试听中文语音播报"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-accent/25 bg-accent/[0.07] px-2.5 py-2 text-[11px] font-semibold text-accent transition hover:bg-accent/[0.13] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <SpeakerIcon className="h-3.5 w-3.5" />
                  试听
                </button>
              </span>
            }
          />
          <div
            className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-ink-950/60 p-1.5"
            role="group"
            aria-label="播报频率档位"
          >
            {(['low', 'standard', 'high'] as const).map((frequencyKey) => {
              const active = frequency === frequencyKey;
              return (
                <button
                  key={frequencyKey}
                  type="button"
                  onClick={() => onFrequencyChange(frequencyKey)}
                  aria-label={`${FREQUENCY_LABELS[frequencyKey]}播报频率，${FREQUENCY_DESCRIPTIONS[frequencyKey]}`}
                  aria-pressed={active}
                  className={`min-h-11 rounded-lg px-2 py-2 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? 'bg-accent text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {FREQUENCY_LABELS[frequencyKey]}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-start justify-between gap-3">
            <p className="text-xs leading-relaxed text-slate-400">
              {FREQUENCY_DESCRIPTIONS[frequency]}
              <span className="mx-1 text-slate-600">/</span>
              安全去重始终为 4 秒或距离变化 0.5 米
            </p>
          </div>
          {!speechSupported && (
            <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-warning" role="status">
              <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              当前浏览器未启用中文语音合成。请使用最新版 Chrome、Edge 或 Safari。
            </p>
          )}
          <p className="mt-1.5 truncate text-[11px] text-slate-400" title={voiceName ?? undefined}>
            {voiceName ? `当前语音：${voiceName}` : '当前语音：系统默认中文女声'}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            中文女声 · 1.25×。若没有声音，请检查媒体音量与手机侧边静音键，再点“试听”。
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
          <SectionHeading
            index="03"
            title="单目距离校准"
            trailing={
              isCalibrated ? (
                <span className="rounded-full border border-safe/30 bg-safe/10 px-2 py-1 text-[11px] font-semibold text-safe">
                  已校准
                </span>
              ) : (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-300">
                  60° 默认
                </span>
              )
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCalibrate}
              aria-label={`以正前方约 ${formatDistance(CALIBRATION_DISTANCE_M)} 的目标为基准，校准当前设备的焦距`}
              aria-describedby="calibration-help"
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-warning/25 bg-warning/[0.08] px-3 py-2.5 text-sm font-semibold text-warning transition hover:border-warning/40 hover:bg-warning/[0.13] focus:outline-none focus-visible:ring-4 focus-visible:ring-warning/40"
            >
              <RulerIcon className="h-4 w-4" />
              1.5 米基准校准
            </button>
            {isCalibrated && (
              <button
                type="button"
                onClick={onResetCalibration}
                aria-label="重置距离校准，恢复 60 度视场角默认焦距"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/10 px-3 text-xs font-medium text-slate-300 transition hover:bg-white/[0.07] focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/50"
              >
                重置
              </button>
            )}
          </div>
          <p id="calibration-help" className="mt-2 text-xs leading-relaxed text-slate-400">
            请让正前方目标处于约 1.5 米处并保持识别，再按此按钮。校准值会保存到本机
            localStorage。
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-ink-950/50 px-3 py-2">
            <span className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
              focalLengthPx
            </span>
            <span className="font-mono text-[13px] font-semibold text-slate-200">
              {formatFocalLength(focalLengthPx)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-accent/[0.18] bg-accent/[0.025] p-3">
          <SectionHeading
            index="04"
            title="电脑监看"
            trailing={
              monitorActive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2 py-1 text-[11px] font-semibold text-accent">
                  <span className="h-1.5 w-1.5 animate-soft-pulse rounded-full bg-accent" aria-hidden="true" />
                  投屏中
                </span>
              ) : (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300">
                  同一 Wi-Fi
                </span>
              )
            }
          />
          <button
            type="button"
            onClick={onToggleMonitor}
            disabled={monitorSupport === 'unavailable'}
            aria-pressed={monitorActive}
            aria-label={
              monitorActive
                ? '停止电脑监看，结束向电脑浏览器发送完整网站界面'
                : '开启电脑监看，将完整网站界面与检测画面实时发送到同一 Wi-Fi 下的电脑浏览器'
            }
            aria-describedby="monitor-help"
            className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-4 ${
              monitorSupport === 'unavailable'
                ? 'cursor-not-allowed border-white/[0.08] bg-white/[0.025] text-slate-500'
                : monitorActive
                  ? 'border-danger/30 bg-danger/[0.08] text-danger hover:bg-danger/[0.13] focus-visible:ring-danger/30'
                  : 'border-accent/30 bg-accent/[0.08] text-accent hover:bg-accent/[0.13] focus-visible:ring-accent/40'
            }`}
          >
            <MonitorIcon className="h-4 w-4" />
            {monitorActive ? '停止电脑监看' : '开启电脑监看'}
          </button>

          {monitorActive && (
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-white/[0.08] bg-ink-950/70 px-2.5 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-slate-400">在电脑浏览器打开</p>
                <code className="mt-0.5 block break-all font-mono text-[11px] leading-relaxed text-accent">
                  {monitorUrl}
                </code>
              </div>
              <button
                type="button"
                onClick={onCopyMonitorUrl}
                aria-label="复制电脑监看地址"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.09] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <CopyIcon className="h-4 w-4" />
              </button>
            </div>
          )}

          <p id="monitor-help" className="mt-2 text-xs leading-relaxed text-slate-400">
            {monitorSupport === 'unavailable'
              ? '当前访问方式未启用监看中继。请通过 npm run dev 或 npm run preview 启动服务后再使用。'
              : monitorActive
                ? '电脑端会实时还原手机网站的完整界面与数据；请保持手机页面在前台且屏幕常亮。'
                : '通过局域网把完整网站界面发送到电脑浏览器，不需要视频线；仅在同一 Wi-Fi 下传输。'}
          </p>
          {!monitorActive && !navActive && monitorSupport !== 'unavailable' && (
            <p className="mt-1 text-[11px] text-warning">请先开启语音导航，再开启电脑监看。</p>
          )}
          {monitorSupport === 'checking' && (
            <p className="mt-1 text-[11px] text-slate-500" role="status">
              正在检查电脑监看服务…
            </p>
          )}
          {monitorError && (
            <p className="mt-1.5 rounded-lg border border-danger/20 bg-danger/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-rose-100/90" role="alert">
              {monitorError}
            </p>
          )}
        </div>
      </div>
      </fieldset>

      <div className="mt-3 flex items-center justify-between gap-2 px-1">
        <p className="text-[11px] leading-relaxed text-slate-400">
          置信度 0.45 · IoU 0.45 · NMS
        </p>
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
            engineReady ? 'text-safe' : 'text-slate-400'
          }`}
          aria-hidden="true"
        >
          <span
            className={`h-1 w-1 rounded-full ${engineReady ? 'bg-safe' : 'bg-slate-500'}`}
          />
          {engineReady ? '端侧模型已就绪' : '等待模型'}
        </span>
      </div>
    </section>
  );
}
