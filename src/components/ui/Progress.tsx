/**
 * Progress — a determinate progress bar. Exposes role="progressbar"
 * with aria-valuemin/max/now and a visible text label; the bar itself
 * is decorative (aria-hidden) so screen readers announce the value
 * once, from the role. Values are clamped to 0–100.
 */

export function Progress({
  value,
  label,
  showValue = true,
}: {
  value: number;
  label: string;
  showValue?: boolean;
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-sm">
        <span id="progress-label" className="font-medium text-ink">
          {label}
        </span>
        {showValue && (
          <span className="text-ink-muted" aria-hidden="true">
            {clamped}%
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        aria-labelledby="progress-label"
        className="h-2.5 w-full overflow-hidden rounded-full bg-surface-raised"
      >
        <div
          aria-hidden="true"
          className="h-full rounded-full bg-brand transition-[width]"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
