import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import type {
  DetectionModelTier,
  EngineState,
  HighestRisk,
  MediaKind,
  MediaStatus,
  RiskLevel,
  TrackedDetection,
} from '../types';
import { formatDistance } from '../vision/distanceEstimator';
import { DETECTION_MODELS } from '../vision/models';
import { RISK_PRESENTATION } from '../utils/presentation';
import {
  AlertTriangleIcon,
  CameraIcon,
  FilmIcon,
  LockIcon,
  MonitorIcon,
  RefreshIcon,
} from './Icons';

interface CameraViewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  detections: TrackedDetection[];
  highestRisk: HighestRisk;
  navActive: boolean;
  mirror: boolean;
  mediaStatus: MediaStatus;
  mediaError: string | null;
  sourceLabel: string;
  mediaKind: MediaKind;
  engine: EngineState;
  modelTier: DetectionModelTier;
  monitorActive: boolean;
  onRetryMedia: () => void;
  onLoadDemo: () => void;
  onRetryEngine: () => void;
}

interface OverlayButtonProps {
  children: ReactNode;
  onClick: () => void;
  ariaLabel: string;
  variant?: 'primary' | 'secondary';
  icon?: ReactNode;
}

function LoadingSpinner({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden="true"
    />
  );
}

function OverlayButton({
  children,
  onClick,
  ariaLabel,
  variant = 'secondary',
  icon,
}: OverlayButtonProps) {
  const classes =
    variant === 'primary'
      ? 'bg-accent text-ink-950 hover:bg-teal-300 focus-visible:ring-accent'
      : 'border border-white/[0.15] bg-white/[0.07] text-white hover:bg-white/[0.12] focus-visible:ring-white/60';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-4 ${classes}`}
    >
      {icon}
      {children}
    </button>
  );
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

interface VideoRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function getContainedVideoRect(
  canvasWidth: number,
  canvasHeight: number,
  videoWidth: number,
  videoHeight: number,
): VideoRect {
  const canvasAspect = canvasWidth / canvasHeight;
  const videoAspect = videoWidth / videoHeight;
  if (videoAspect >= canvasAspect) {
    const width = canvasWidth;
    const height = width / videoAspect;
    return { x: 0, y: (canvasHeight - height) / 2, width, height };
  }
  const height = canvasHeight;
  const width = height * videoAspect;
  return { x: (canvasWidth - width) / 2, y: 0, width, height };
}

function riskForDetection(risk: RiskLevel) {
  return RISK_PRESENTATION[risk];
}

function drawZoneGuide(
  ctx: CanvasRenderingContext2D,
  videoRect: VideoRect,
  mirrored: boolean,
): void {
  const { x, y, width, height } = videoRect;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 7]);
  for (const fraction of [0.35, 0.65]) {
    const lineX = x + width * fraction;
    ctx.beginPath();
    ctx.moveTo(lineX, y + 38);
    ctx.lineTo(lineX, y + height - 10);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const labels = mirrored
    ? ['右前方', '正前方', '左前方']
    : ['左前方', '正前方', '右前方'];
  const labelFontSize = Math.max(10, Math.min(12, width / 42));
  ctx.font = `600 ${labelFontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textBaseline = 'middle';
  const centers = [0.175, 0.5, 0.825];

  labels.forEach((label, index) => {
    const centerX = x + width * centers[index];
    const textWidth = ctx.measureText(label).width;
    const paddingX = 7;
    const labelWidth = textWidth + paddingX * 2;
    const labelHeight = labelFontSize + 10;
    const labelX = Math.max(x + 4, Math.min(x + width - labelWidth - 4, centerX - labelWidth / 2));
    const labelY = y + 8;
    drawRoundedRect(ctx, labelX, labelY, labelWidth, labelHeight, 7);
    ctx.fillStyle = 'rgba(3, 8, 16, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(226, 238, 255, 0.82)';
    ctx.textAlign = 'center';
    ctx.fillText(label, labelX + labelWidth / 2, labelY + labelHeight / 2 + 0.5);
  });
  ctx.restore();
}

function rectanglesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function drawDetections(
  ctx: CanvasRenderingContext2D,
  videoRect: VideoRect,
  detections: TrackedDetection[],
  mirrored: boolean,
): void {
  const { x, y, width, height } = videoRect;
  const fontSize = Math.max(11, Math.min(14, width / 30));
  const labelHeight = fontSize + 11;
  const zoneLabelStripHeight = 34;
  const placedLabels: Array<{ x: number; y: number; width: number; height: number }> = [];
  const riskOrder = { low: 0, medium: 1, high: 2 };

  // 先画低危、最后画高危，保证紧急目标的框和标签位于最上层。
  const ordered = [...detections].sort((a, b) => riskOrder[a.risk] - riskOrder[b.risk]);

  for (const detection of ordered) {
    const normalized = detection.box;
    const top = y + normalized.y * height;
    const boxHeight = normalized.height * height;
    const rawLeft = x + normalized.x * width;
    const boxWidth = normalized.width * width;
    const left = mirrored ? x + width - (normalized.x + normalized.width) * width : rawLeft;
    if (left + boxWidth < x || left > x + width || top + boxHeight < y || top > y + height) {
      continue;
    }

    const colors = riskForDetection(detection.risk);
    const strokeWidth = detection.risk === 'high' ? 3 : detection.risk === 'medium' ? 2.4 : 2;
    const clippedLeft = Math.max(x, left);
    const clippedTop = Math.max(y, top);
    const clippedRight = Math.min(x + width, left + boxWidth);
    const clippedBottom = Math.min(y + height, top + boxHeight);
    if (clippedRight <= clippedLeft || clippedBottom <= clippedTop) continue;

    ctx.save();
    drawRoundedRect(
      ctx,
      clippedLeft,
      clippedTop,
      clippedRight - clippedLeft,
      clippedBottom - clippedTop,
      5,
    );
    ctx.fillStyle = colors.softCanvasColor;
    ctx.fill();
    ctx.strokeStyle = colors.canvasColor;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();

    const label = `${detection.label} ${formatDistance(detection.distanceM)}`;
    ctx.font = `700 ${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    const textWidth = ctx.measureText(label).width;
    const labelWidth = textWidth + 14;
    const labelX = Math.max(x + 3, Math.min(x + width - labelWidth - 3, clippedLeft));
    const preferredY = Math.max(
      y + zoneLabelStripHeight,
      clippedTop - labelHeight - 5,
    );
    let labelY = Math.min(y + height - labelHeight - 4, preferredY);

    // 极简标签避让：拥挤场景中把重叠标签向下错开，减少“行人/距离”文字互相覆盖。
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const candidate = { x: labelX, y: labelY, width: labelWidth, height: labelHeight };
      const overlaps = placedLabels.some((placed) => rectanglesOverlap(candidate, placed));
      if (!overlaps) break;
      labelY += labelHeight + 3;
      if (labelY > y + height - labelHeight - 4) {
        labelY = Math.max(y + zoneLabelStripHeight, preferredY - (attempt + 1) * (labelHeight + 3));
      }
    }
    placedLabels.push({ x: labelX, y: labelY, width: labelWidth, height: labelHeight });

    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 8;
    drawRoundedRect(ctx, labelX, labelY, labelWidth, labelHeight, 5);
    ctx.fillStyle = colors.canvasColor;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = detection.risk === 'high' ? '#080c13' : '#061018';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, labelX + 7, labelY + labelHeight / 2 + 0.5);
    ctx.restore();
  }
}

function buildCanvasSummary(
  detections: TrackedDetection[],
  navActive: boolean,
  engineStatus: EngineState['status'],
): string {
  if (engineStatus === 'loading') return '实时检测画面。YOLOv8 检测模型正在加载。';
  if (engineStatus === 'error') return '实时检测画面。推理引擎加载失败，请重试。';
  if (!navActive) {
    return detections.length > 0
      ? `实时画面预览。暂停前画面中有 ${detections.length} 个出行相关目标。`
      : '实时画面预览。语音导航当前未开启。';
  }
  if (detections.length === 0) return '实时检测画面。当前视野内没有识别到出行相关目标。';

  const ranked = [...detections].sort((a, b) => {
    const riskOrder = { high: 0, medium: 1, low: 2 };
    return riskOrder[a.risk] - riskOrder[b.risk] || a.distanceM - b.distanceM;
  });
  const nearest = ranked[0];
  return `实时检测画面。共 ${detections.length} 个目标。最需留意：${nearest.zoneLabel}${nearest.label}，距离 ${formatDistance(nearest.distanceM)}，${RISK_PRESENTATION[nearest.risk].label}。`;
}

/**
 * 中央实时画布：视频、三区分隔、检测框、中文类别与估算距离。
 *
 * 视频通过 Canvas 按 contain 方式完整显示，窄屏 16:9、竖屏/横屏切换时保持比例且不会
 * 拉伸检测坐标。前置摄像头开启镜像时，框、三区标签和方位标记同步翻转。
 */
export function CameraView({
  videoRef,
  canvasRef,
  detections,
  highestRisk,
  navActive,
  mirror,
  mediaStatus,
  mediaError,
  sourceLabel,
  mediaKind,
  engine,
  modelTier,
  monitorActive,
  onRetryMedia,
  onLoadDemo,
  onRetryEngine,
}: CameraViewProps) {
  const detectionsRef = useRef(detections);
  const navActiveRef = useRef(navActive);
  const mirrorRef = useRef(mirror);

  useEffect(() => {
    detectionsRef.current = detections;
  }, [detections]);

  useEffect(() => {
    navActiveRef.current = navActive;
  }, [navActive]);

  useEffect(() => {
    mirrorRef.current = mirror;
  }, [mirror]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;

    let animationFrame = 0;
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('orientationchange', resize);

    const draw = () => {
      animationFrame = requestAnimationFrame(draw);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width <= 0 || height <= 0) return;

      const scale = canvas.width / width;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);

      const background = context.createLinearGradient(0, 0, width, height);
      background.addColorStop(0, '#050a12');
      background.addColorStop(0.55, '#07111e');
      background.addColorStop(1, '#03070d');
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);

      const video = videoRef.current;
      const hasVideo =
        video !== null &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0;

      if (!hasVideo) {
        context.save();
        context.strokeStyle = 'rgba(94, 234, 212, 0.09)';
        context.lineWidth = 1;
        const gap = 32;
        for (let x = gap; x < width; x += gap) {
          context.beginPath();
          context.moveTo(x, 0);
          context.lineTo(x, height);
          context.stroke();
        }
        for (let y = gap; y < height; y += gap) {
          context.beginPath();
          context.moveTo(0, y);
          context.lineTo(width, y);
          context.stroke();
        }
        context.restore();
        return;
      }

      const videoRect = getContainedVideoRect(
        width,
        height,
        video.videoWidth,
        video.videoHeight,
      );
      context.save();
      if (mirrorRef.current) {
        context.translate(videoRect.x + videoRect.width, videoRect.y);
        context.scale(-1, 1);
        context.drawImage(video, 0, 0, videoRect.width, videoRect.height);
      } else {
        context.drawImage(video, videoRect.x, videoRect.y, videoRect.width, videoRect.height);
      }
      context.restore();

      const topShade = context.createLinearGradient(0, videoRect.y, 0, videoRect.y + 72);
      topShade.addColorStop(0, 'rgba(2, 6, 12, 0.58)');
      topShade.addColorStop(1, 'rgba(2, 6, 12, 0)');
      context.fillStyle = topShade;
      context.fillRect(videoRect.x, videoRect.y, videoRect.width, 72);

      drawZoneGuide(context, videoRect, mirrorRef.current);
      if (navActiveRef.current) {
        drawDetections(context, videoRect, detectionsRef.current, mirrorRef.current);
      }

      context.save();
      context.strokeStyle = 'rgba(255,255,255,0.12)';
      context.lineWidth = 1;
      context.strokeRect(
        videoRect.x + 0.5,
        videoRect.y + 0.5,
        videoRect.width - 1,
        videoRect.height - 1,
      );
      context.restore();
    };

    animationFrame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      window.removeEventListener('orientationchange', resize);
    };
  }, [videoRef]);

  const summary = buildCanvasSummary(detections, navActive, engine.status);
  const actionableError = Boolean(mediaError) && mediaStatus === 'error';
  const showEngineError = engine.status === 'error';
  const showEngineLoading = engine.status === 'loading';
  const showMediaError = !showEngineError && !showEngineLoading && actionableError;
  const showMediaLoading =
    !showEngineError && !showEngineLoading && !showMediaError && mediaStatus === 'loading';
  const showIdle =
    !showEngineError &&
    !showEngineLoading &&
    !showMediaError &&
    !showMediaLoading &&
    mediaStatus === 'idle' &&
    !navActive;

  const liveLabel = navActive ? '检测中' : '预览';
  const sourceHelp =
    mediaKind === 'camera'
      ? '后置摄像头默认不镜像；前置摄像头自动镜像。'
      : '本地视频只在设备内处理，不会上传。';

  return (
    <section
      className="overflow-hidden rounded-2xl border border-white/[0.09] bg-ink-900/[0.85] shadow-panel"
      aria-labelledby="live-view-title"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-3.5 py-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-2.5 w-2.5 shrink-0 rounded-full ${
              navActive
                ? 'bg-safe shadow-[0_0_12px_rgba(74,222,128,0.85)]'
                : mediaStatus === 'ready'
                  ? 'bg-accent/80'
                  : 'bg-slate-600'
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 id="live-view-title" className="text-[15px] font-semibold text-white">
                实时检测画面
              </h2>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold tracking-[0.16em] ${
                  navActive ? 'bg-safe/[0.15] text-safe' : 'bg-white/[0.08] text-slate-200'
                }`}
              >
                {liveLabel}
              </span>
            </div>
            <p className="truncate text-xs text-slate-300">
              {sourceLabel} · 三区分隔 · 端侧运行
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {monitorActive && (
            <span
              className="inline-flex items-center gap-1.5 rounded-md border border-accent/25 bg-accent/[0.08] px-2 py-1 text-[11px] font-medium text-accent"
              aria-label="电脑监看正在实时接收完整网站界面"
            >
              <MonitorIcon className="hidden h-3 w-3 sm:inline" />
              电脑投屏
            </span>
          )}
          <span className="hidden rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-300 sm:inline">
            {DETECTION_MODELS[modelTier].name} · 640
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${navActive ? 'animate-soft-pulse bg-safe' : 'bg-current opacity-60'}`}
              aria-hidden="true"
            />
            {navActive ? 'LIVE' : 'READY'}
          </span>
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden bg-ink-950">
        <video
          ref={videoRef}
          className="pointer-events-none absolute h-px w-px opacity-0"
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          role="img"
          tabIndex={0}
          aria-label={summary}
          aria-describedby="canvas-description"
        />
        <p id="canvas-description" className="sr-only">
          虚线把画面分为左前方、正前方和右前方。红色框代表高危，琥珀色框代表中危，青色框代表
          低危；每个框上标有类别和估算距离。距离大于三米的目标只显示而不播报。
        </p>

        {navActive && (
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px animate-scan-line bg-gradient-to-r from-transparent via-accent/75 to-transparent"
            aria-hidden="true"
          />
        )}
        {navActive && highestRisk !== 'safe' && (
          <div
            className={`pointer-events-none absolute inset-0 z-[5] ring-2 ring-inset ${
              highestRisk === 'high'
                ? 'ring-danger/[0.35]'
                : highestRisk === 'medium'
                  ? 'ring-warning/[0.18]'
                  : 'ring-lowrisk/20'
            }`}
            aria-hidden="true"
          />
        )}

        {!showEngineError && !showEngineLoading && !showMediaError && !showMediaLoading && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-white/10 bg-ink-950/80 px-3 py-2 text-[11px] text-slate-200 backdrop-blur-sm sm:text-xs">
            <span
              className={`h-1.5 w-1.5 rounded-full ${navActive ? 'animate-soft-pulse bg-safe' : 'bg-slate-500'}`}
              aria-hidden="true"
            />
            {navActive
              ? detections.length > 0
                ? `识别到 ${detections.length} 个目标 · 最近 ${formatDistance(Math.min(...detections.map((item) => item.distanceM)))}`
                : '正在扫描前方 · 暂未发现目标'
              : mediaStatus === 'ready'
                ? '预览模式 · 尚未开启语音导航'
                : '画面未启动'}
          </div>
        )}

        {showEngineLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950/[0.78] px-5 backdrop-blur-[3px]">
            <div className="w-full max-w-sm text-center" role="status" aria-live="polite">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/20 bg-accent/[0.07] text-accent">
                <LoadingSpinner />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-white">正在准备端侧视觉引擎</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
                {engine.stage}
                {engine.backend ? ` · ${engine.backend === 'webgpu' ? 'WebGPU' : 'WASM'}` : ''}
              </p>
              <div
                className="mx-auto mt-4 h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-white/[0.08]"
                role="progressbar"
                aria-label="模型加载进度"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(engine.progress)}
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-500"
                  style={{ width: `${Math.max(3, Math.min(100, engine.progress))}%` }}
                />
              </div>
              <p className="mt-2 font-mono text-[11px] text-slate-400">
                {Math.round(engine.progress)}% · 真实模型加载，不使用模拟结果
              </p>
            </div>
          </div>
        )}

        {showEngineError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950/[0.88] px-5 backdrop-blur-sm">
            <div className="w-full max-w-md text-center" role="alert">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
                <AlertTriangleIcon className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-white">推理引擎加载失败</h3>
              <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-slate-200">
                {engine.message ??
                  '无法加载 YOLOv8 检测模型。请确认 public/models/ 下的 ONNX 模型存在，并运行 npm run download:model。'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <OverlayButton
                  onClick={onRetryEngine}
                  ariaLabel="重新加载 YOLOv8 推理引擎"
                  variant="primary"
                  icon={<RefreshIcon className="h-4 w-4" />}
                >
                  重新加载模型
                </OverlayButton>
                <OverlayButton
                  onClick={onLoadDemo}
                  ariaLabel="加载内置街景演示视频"
                  icon={<FilmIcon className="h-4 w-4" />}
                >
                  使用演示视频
                </OverlayButton>
              </div>
            </div>
          </div>
        )}

        {showMediaError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950/[0.84] px-5 backdrop-blur-[2px]">
            <div className="w-full max-w-md text-center" role="alert">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning">
                <CameraIcon className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-white">无法获取画面</h3>
              <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-slate-200">
                {mediaError}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <OverlayButton
                  onClick={onRetryMedia}
                  ariaLabel="重试当前视频信号源"
                  variant="primary"
                  icon={<RefreshIcon className="h-4 w-4" />}
                >
                  重试
                </OverlayButton>
                <OverlayButton
                  onClick={onLoadDemo}
                  ariaLabel="加载内置街景演示视频，无需摄像头"
                  icon={<FilmIcon className="h-4 w-4" />}
                >
                  内置街景演示
                </OverlayButton>
              </div>
              <p className="mt-3 text-[11px] text-slate-400">
                也可以使用下方“上传视频”，选择本地 MP4 / WebM 街景录像
              </p>
            </div>
          </div>
        )}

        {showMediaLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950/[0.68] px-5 backdrop-blur-[2px]">
            <div className="text-center" role="status" aria-live="polite">
              <LoadingSpinner className="mx-auto h-8 w-8 text-accent" />
              <p className="mt-3 text-sm font-medium text-white">
                {mediaKind === 'camera' ? '正在打开摄像头…' : '正在载入视频…'}
              </p>
              <p className="mt-1.5 text-xs text-slate-300">
                {mediaKind === 'camera'
                  ? '首次使用请在浏览器中允许摄像头权限'
                  : '正在读取视频元数据与首帧'}
              </p>
            </div>
          </div>
        )}

        {showIdle && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950/[0.76] px-5">
            <div className="max-w-sm text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-slate-300">
                <CameraIcon className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-white">
                {mediaKind === 'camera' ? '摄像头已释放' : '语音导航已暂停'}
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-300">
                暂停导航会关闭摄像头与推理，保护隐私并释放内存。点击下方大按钮可重新开启。
              </p>
            </div>
          </div>
        )}

      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-3.5 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-300 sm:text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm border border-danger bg-danger/20" aria-hidden="true" />
            高危 &lt;1.2m / 逼近
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm border border-warning bg-warning/20" aria-hidden="true" />
            中危 1.2–3m
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm border border-lowrisk bg-lowrisk/20" aria-hidden="true" />
            低危 &gt;3m
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <LockIcon className="h-3.5 w-3.5" />
          {monitorActive ? '画面仅在局域网同步' : '画面不离开设备'}
        </span>
      </div>
      <p className="sr-only">{sourceHelp}</p>
    </section>
  );
}
