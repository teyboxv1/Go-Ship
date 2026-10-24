import type { DesignOption } from '@go-ship/schemas';

export interface DesignPreviewProps {
  option: Pick<DesignOption, 'palette' | 'fonts'>;
  sample: string;
  rtl: boolean;
}

/** A mini screen drawn in the option's own palette and fonts. */
export function DesignPreview({ option, sample, rtl }: DesignPreviewProps) {
  const { palette: p, fonts: f } = option;
  const stack = (latin: string, arabic: string | null, fallback: string) =>
    [`'${latin}'`, ...(rtl && arabic ? [`'${arabic}'`] : []), fallback].join(', ');
  const fontsUrl =
    rtl && f.arabicBody
      ? `${f.googleFontsUrl.replace('&display=swap', '')}&family=${f.arabicBody.replace(/\s+/g, '+')}:wght@400;700&display=swap`
      : f.googleFontsUrl;
  return (
    <div
      className="rounded-xl p-3"
      style={{ background: p.background, color: p.foreground, border: `1px solid ${p.border}` }}
      aria-hidden="true"
    >
      <link rel="stylesheet" href={fontsUrl} precedence="default" />
      <div className="rounded-lg p-3" style={{ background: p.card, color: p.cardForeground }}>
        <p
          className="text-base font-bold"
          style={{ fontFamily: stack(f.heading, f.arabicHeading, 'serif') }}
        >
          {sample}
        </p>
        <p
          className="mt-1 text-xs"
          style={{
            color: p.mutedForeground,
            fontFamily: stack(f.body, f.arabicBody, 'sans-serif'),
          }}
        >
          {f.heading} · {f.body}
          {rtl && f.arabicBody ? ` · ${f.arabicBody}` : ''}
        </p>
        <div className="mt-3 flex gap-2">
          <span
            className="rounded-lg px-3 py-1.5 text-xs font-semibold"
            style={{ background: p.primary, color: p.onPrimary }}
          >
            ✓ Order
          </span>
          <span
            className="rounded-lg px-3 py-1.5 text-xs font-semibold"
            style={{ background: p.accent, color: p.onAccent }}
          >
            ★ 4.9
          </span>
        </div>
      </div>
      <div className="mt-2 flex gap-1">
        {[p.primary, p.secondary, p.accent, p.background, p.foreground].map((c, i) => (
          <span
            key={`${c}-${i}`}
            className="h-4 flex-1 rounded"
            style={{ background: c, border: `1px solid ${p.border}` }}
            title={c}
          />
        ))}
      </div>
    </div>
  );
}
