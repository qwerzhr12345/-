import { AlertTriangleIcon, LockIcon, ShieldAlertIcon } from './Icons';

export function SafetyCard() {
  return (
    <section
      className="rounded-2xl border border-white/[0.08] bg-ink-900/[0.72] p-4"
      aria-labelledby="safety-title"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-warning/25 bg-warning/[0.08] text-warning">
          <ShieldAlertIcon className="h-4 w-4" />
        </span>
        <div>
          <h2 id="safety-title" className="text-[15px] font-semibold text-white">
            安全使用提示
          </h2>
          <p className="text-xs text-slate-400">辅助工具，不替代盲杖或导盲犬</p>
        </div>
      </div>
      <ol className="mt-3.5 space-y-3">
        {[
          '将手机竖持在胸前，后置摄像头朝向前方；首次使用请做 1.5 米基准校准。',
          '中危目标按距离从近到远排队播报；超过 3 米的目标只画框，避免听觉过载。',
          '遇到闸机、台阶、悬空物或强逆光，算法可能漏检。请保持盲杖与听觉判断。',
        ].map((text, index) => (
          <li key={text} className="flex gap-2.5 text-[13px] leading-relaxed text-slate-300">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.07] font-mono text-[10px] text-slate-400">
              {index + 1}
            </span>
            {text}
          </li>
        ))}
      </ol>
      <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/[0.055] px-3 py-3">
        <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
        <p className="text-xs leading-relaxed text-rose-100/90">
          本应用不能替代盲杖、导盲犬或人工引导。请始终对真实路况保持警觉。
        </p>
      </div>
    </section>
  );
}

export function PrivacyNote() {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-3">
      <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
      <div>
        <p className="text-xs font-medium text-slate-300">画面不经过互联网</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          YOLOv8 模型在本机浏览器内推理。开启电脑监看后，检测画面与页面状态只会
          通过同一局域网发送到同一个服务下的电脑监看页，停止后立即清空。
        </p>
      </div>
    </div>
  );
}
