import type { ReactNode } from 'react';
import type { EngineState, HighestRisk } from '../types';
import { RISK_PRESENTATION } from '../utils/presentation';
import { CaneLogo, CpuIcon, GaugeIcon, ShieldAlertIcon } from './Icons';

interface StatusBarProps {
  engine: EngineState;
  fps: number;
  highestRisk: HighestRisk;
  navActive: boolean;
}

interface MetricProps {
  icon: ReactNode;
  label: string;
  value: string;
  valueClassName?: string;
  ariaLabel: string;
  live?: boolean;
  dotClassName?: string;
}

function Metric({
  icon,
  label,
  value,
  valueClassName = 'text-white',
  ariaLabel,
  live = false,
  dotClassName,
}: MetricProps) {
  return (
    <div
      className="flex min-w-0 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2"
      title={ariaLabel}
    >
      <span className="hidden text-slate-400 sm:inline-flex" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-300">
          {label}
        </p>
        <p
          className={`mt-1 flex items-center gap-1.5 whitespace-nowrap font-mono text-[14px] font-semibold leading-none sm:text-[15px] ${valueClassName}`}
          aria-label={ariaLabel}
          aria-live={live ? 'polite' : undefined}
        >
          {dotClassName && (
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClassName}`} aria-hidden="true" />
          )}
          {value}
        </p>
      </div>
    </div>
  );
}

/**
 * 顶部状态栏：运行状态、推理后端、实时 FPS 与当前最高风险指示灯。
 * 在窄屏上拆成两行，在桌面端保持紧凑的一行指标。
 */
export function StatusBar({ engine, fps, highestRisk, navActive }: StatusBarProps) {
  const risk = navActive ? RISK_PRESENTATION[highestRisk] : null;
  const riskLabel = risk?.label ?? '待机';
  const engineLabel =
    engine.status === 'loading'
      ? '载入中'
      : engine.status === 'error'
        ? '不可用'
        : engine.backend === 'webgpu'
          ? 'WebGPU'
          : engine.backend === 'wasm'
            ? 'WASM'
            : '准备中';
  const engineFallback = engine.fallbackReason
    ? `WebGPU 不可用，已自动回退至 WASM：${engine.fallbackReason}`
    : engine.backend === 'webgpu'
      ? '正在使用 WebGPU 硬件加速'
      : engine.backend === 'wasm'
        ? '正在使用 WASM CPU 推理'
        : undefined;

  const metrics = (
    <>
      <Metric
        icon={<CpuIcon className="h-4 w-4" />}
        label="推理后端"
        value={engineLabel}
        valueClassName={
          engine.status === 'error'
            ? 'text-danger'
            : engine.backend === 'webgpu'
              ? 'text-accent'
              : 'text-white'
        }
        ariaLabel={`推理后端：${engineLabel}`}
        live
        dotClassName={
          engine.status === 'loading'
            ? 'animate-soft-pulse bg-warning'
            : engine.status === 'error'
              ? 'bg-danger'
              : 'bg-safe'
        }
      />
      <Metric
        icon={<GaugeIcon className="h-4 w-4" />}
        label="实时 FPS"
        value={navActive ? fps.toFixed(1) : '—'}
        valueClassName="text-white"
        ariaLabel={navActive ? `实时推理帧率 ${fps.toFixed(1)} FPS` : '语音导航未开启，帧率为零'}
      />
      <Metric
        icon={<ShieldAlertIcon className="h-4 w-4" />}
        label="最高风险"
        value={riskLabel}
        valueClassName={risk ? risk.textClass : 'text-slate-300'}
        ariaLabel={`当前最高风险等级：${riskLabel}`}
        live
        dotClassName={risk?.dotClass ?? 'bg-slate-500'}
      />
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-ink-950/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto max-w-[1440px] px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 sm:flex-nowrap sm:py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-accent/25 bg-accent/[0.08] text-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <span className="absolute inset-0 rounded-2xl bg-accent/10 blur-md" aria-hidden="true" />
              <CaneLogo className="relative h-7 w-7" />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h1 className="truncate text-[20px] font-bold tracking-tight text-white sm:text-[22px]">
                  声径
                </h1>
                <span className="hidden text-[11px] font-semibold tracking-[0.22em] text-slate-400 sm:inline">
                  SOUNDPATH
                </span>
              </div>
              <p className="mt-0.5 truncate text-[13px] text-slate-300">
                <span className="sm:hidden">实时避障 · 语音播报</span>
                <span className="hidden sm:inline">端侧 AI 出行辅助 · 实时避障 · 语音播报</span>
              </p>
            </div>
          </div>

          <div className="hidden flex-1 justify-center px-4 lg:flex">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold ${
                navActive
                  ? 'border-safe/30 bg-safe/10 text-safe'
                  : 'border-white/10 bg-white/[0.04] text-slate-300'
              }`}
              aria-live="polite"
            >
              <span
                className={`h-2 w-2 rounded-full ${navActive ? 'bg-safe shadow-[0_0_10px_rgba(74,222,128,0.8)]' : 'bg-slate-500'}`}
                aria-hidden="true"
              />
              {navActive ? '语音导航运行中' : engine.status === 'loading' ? '模型加载中' : '语音导航待机'}
            </div>
          </div>

          <div className="hidden items-center gap-2 lg:flex" title={engineFallback}>
            {metrics}
          </div>

          <div
            className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-semibold lg:hidden ${
              navActive
                ? 'border-safe/30 bg-safe/10 text-safe'
                : 'border-white/10 bg-white/[0.04] text-slate-300'
            }`}
            aria-live="polite"
          >
            <span
              className={`h-2 w-2 rounded-full ${navActive ? 'animate-soft-pulse bg-safe' : 'bg-slate-500'}`}
              aria-hidden="true"
            />
            {navActive ? '导航中' : engine.status === 'loading' ? '加载中' : '待机'}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pb-3 lg:hidden" title={engineFallback}>
          {metrics}
        </div>
      </div>
    </header>
  );
}
