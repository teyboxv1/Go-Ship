import { DomainError, uploadAttachment } from '@go-ship/services';
import { handle } from '@/server/http';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** multipart/form-data with one `file` field. */
export const POST = async (req: Request) =>
  handle(async () => {
    const ctx = await userContext();
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) throw new DomainError('VALIDATION', 'No file received');
    return uploadAttachment(ctx, {
      name: file.name,
      mime: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
  }, 201);
