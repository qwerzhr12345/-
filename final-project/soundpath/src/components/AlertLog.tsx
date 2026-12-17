import { useState } from 'react';
import type { AlertLogEntry } from '../types';
import { formatDistance } from '../vision/distanceEstimator';
import { formatLogTime } from '../utils/presentation';
import { ChevronDownIcon, TrashIcon } from './Icons';

interface AlertLogProps {
  logs: AlertLogEntry[];
  onClear: () => void;
  /** 电脑端只读镜像不显示清空按钮。 */
  readOnly?: boolean;
}

/**
 * 可折叠的实时播报日志：最近 10 条中/高危触发，包含时间、方位、类别、距离和原因。
 */
export function AlertLog({ logs, onClear, readOnly = false }: AlertLogProps) {
  const [expanded, setExpanded] = useState(true);
  const highCount = logs.filter((entry) => entry.priority === 'high').length;
  const mediumCount = logs.length - highCount;
  const latest = logs[0];

  return (
    <section
      className="overflow-hidden rounded-2xl border border-white/[0.09] bg-ink-900/[0.78] shadow-panel"
      aria-labelledby="alert-log-title"
    >
      <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls="alert-log-region"
          aria-label={expanded ? '折叠实时播报日志' : '展开实时播报日志'}
          className="flex min-h-11 flex-1 items-center justify-between gap-3 rounded-lg px-1.5 py-1 text-left transition hover:bg-white/[0.035] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
              <span
                className={`absolute h-1.5 w-1.5 rounded-full ${logs.length > 0 ? 'bg-accent' : 'bg-slate-600'}`}
                aria-hidden="true"
              />
              <span
                className={`absolute h-3 w-3 rounded-full border ${logs.length > 0 ? 'border-accent/30' : 'border-white/10'}`}
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <h2 id="alert-log-title" className="text-[15px] font-semibold text-white">
                  实时播报日志
                </h2>
                <span className="rounded-full bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                  {logs.length}/10
                </span>
              </span>
              <span className="mt-1 block truncate text-[11px] text-slate-400">
                {latest
                  ? `${formatLogTime(latest.timestamp)} · ${latest.zoneLabel}${latest.label} ${formatDistance(latest.distanceM)}`
                  : '播报触发后会记录在这里'}
              </span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {logs.length > 0 && (
              <span className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                {highCount > 0 && (
                  <span className="rounded-full border border-danger/30 bg-danger/10 px-1.5 py-0.5 text-[11px] font-semibold text-danger">
                    紧急 {highCount}
                  </span>
                )}
                {mediumCount > 0 && (
                  <span className="rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[11px] font-semibold text-warning">
                    预警 {mediumCount}
                  </span>
                )}
              </span>
            )}
            <ChevronDownIcon
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
        {logs.length > 0 && !readOnly && (
          <button
            type="button"
            onClick={onClear}
            aria-label="清空实时播报日志"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <TrashIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <div id="alert-log-region" hidden={!expanded}>
        {logs.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-white/[0.15]">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[13px] font-medium text-slate-300">还没有触发播报</p>
            <p className="mx-auto mt-1.5 max-w-[260px] text-xs leading-relaxed text-slate-400">
              开启语音导航后，进入 3 米内的目标会按距离排队播报，并实时记录在这里。
            </p>
          </div>
        ) : (
          <>
            <ol
              className="max-h-[390px] space-y-1.5 overflow-y-auto p-2.5"
              aria-label="最近的语音播报触发记录，从新到旧"
            >
              {logs.map((entry) => {
                const isHigh = entry.priority === 'high';
                return (
                  <li
                    key={entry.id}
                    className={`rounded-xl border px-3 py-2.5 ${
                      isHigh
                        ? 'border-danger/20 bg-danger/[0.055]'
                        : 'border-warning/[0.16] bg-warning/[0.045]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${isHigh ? 'bg-danger shadow-[0_0_8px_rgba(255,77,94,0.65)]' : 'bg-warning'}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${isHigh ? 'bg-danger text-ink-950' : 'bg-warning text-ink-950'}`}
                          >
                            {isHigh ? '紧急' : '预警'}
                          </span>
                          <span className="text-[13px] font-semibold text-white">
                            {entry.zoneLabel} · {entry.label}
                          </span>
                          <span className="font-mono text-[13px] font-bold text-slate-100">
                            {formatDistance(entry.distanceM)}
                          </span>
                          <time
                            dateTime={new Date(entry.timestamp).toISOString()}
                            className="ml-auto font-mono text-[11px] text-slate-400"
                          >
                            {formatLogTime(entry.timestamp)}
                          </time>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                          触发原因：{entry.reason}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="border-t border-white/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
              仅记录中/高危触发 · 低危目标只画框不播报 · 最多保留 10 条
            </p>
          </>
        )}
      </div>
    </section>
  );
}
