export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs text-ink-faint">
        <span>{label}</span>
        <span className="tabular-nums">{value}%</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-hover"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className="bar-fill h-full rounded-full bg-brand"
          style={{ transform: `scaleX(${value / 100})` }}
        />
      </div>
    </div>
  );
}
