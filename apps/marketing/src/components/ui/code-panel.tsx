/**
 * A short code excerpt on a dark panel with the file name on top. Always left-to-right (code);
 * long lines wrap instead of scrolling, so the whole excerpt is visible on any screen.
 */
export function CodePanel({ lines, file }: { lines: string[]; file: string }) {
  return (
    <figure dir="ltr" className="m-0 overflow-hidden rounded-xl bg-deep text-start">
      <figcaption className="flex items-center gap-2 border-b border-white/10 px-4 py-2 font-mono text-[11.5px] text-[#a69c8f]">
        <span aria-hidden="true" className="size-2 rounded-full bg-[#e9a283]" />
        {file}
      </figcaption>
      <pre className="m-0 px-4 py-3.5 font-mono text-[12.5px]/[1.7] whitespace-pre-wrap text-[#efe6da] [overflow-wrap:anywhere]">
        <code>
          {lines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}
