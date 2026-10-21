import { ATTACHMENT_EXTENSIONS, ATTACHMENT_TYPES } from '@go-ship/schemas';

export const MAX_EXTRACTED_CHARS = 30_000;

export type FileKind = (typeof ATTACHMENT_TYPES)[keyof typeof ATTACHMENT_TYPES];

/** Resolves the file kind from MIME type, falling back to the extension (browsers often send md/txt oddly). */
export function fileKind(name: string, mime: string): FileKind | null {
  const byMime = (ATTACHMENT_TYPES as Record<string, FileKind>)[mime];
  if (byMime) return byMime;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (!(ATTACHMENT_EXTENSIONS as readonly string[]).includes(ext)) return null;
  return ext === 'pdf'
    ? 'pdf'
    : ext === 'docx'
      ? 'docx'
      : ext === 'txt' || ext === 'md'
        ? 'text'
        : 'image';
}

/** Checks magic bytes so a renamed file cannot pretend to be another type. */
export function looksLike(kind: FileKind, bytes: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (kind === 'pdf') return starts(0x25, 0x50, 0x44, 0x46);
  if (kind === 'docx') return starts(0x50, 0x4b, 0x03, 0x04);
  if (kind === 'image') {
    return (
      starts(0x89, 0x50, 0x4e, 0x47) ||
      starts(0xff, 0xd8, 0xff) ||
      (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57)
    );
  }
  return !bytes.slice(0, 1024).includes(0); // text: no NUL bytes
}

/** Readable text from documents; images return null (they are sent to the AI as images). */
export async function extractText(kind: FileKind, bytes: Uint8Array): Promise<string | null> {
  if (kind === 'image') return null;
  if (kind === 'text') return new TextDecoder().decode(bytes).slice(0, MAX_EXTRACTED_CHARS);
  if (kind === 'pdf') {
    const { extractText: pdfText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(bytes);
    const { text } = await pdfText(pdf, { mergePages: true });
    return text.slice(0, MAX_EXTRACTED_CHARS);
  }
  const mammoth = await import('mammoth');
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return value.slice(0, MAX_EXTRACTED_CHARS);
}
