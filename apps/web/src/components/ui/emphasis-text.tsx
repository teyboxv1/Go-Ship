/**
 * Text that may carry `*emphasis*` (Go Ship's generated sentences, written for the pack's
 * Markdown): the marked parts render in italics instead of showing literal asterisks.
 */
export function EmphasisText({ text }: { text: string }) {
  const parts = text.split(/\*([^*\n]+)\*/g);
  return (
    <span dir="auto">{parts.map((part, i) => (i % 2 === 1 ? <em key={i}>{part}</em> : part))}</span>
  );
}
