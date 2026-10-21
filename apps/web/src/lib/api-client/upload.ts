import type { Attachment } from '@go-ship/schemas';
import { ApiError } from './http';

/** Uploads one file with progress (fetch has no upload progress, so XHR is used). */
export function uploadFile(file: File, onProgress: (pct: number) => void): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/attachments');
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let body: { attachment?: Attachment; error?: { code: string; message: string } } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.attachment) resolve(body.attachment);
      else
        reject(new ApiError(body.error?.code ?? 'NETWORK', body.error?.message ?? 'Upload failed'));
    };
    xhr.onerror = () => reject(new ApiError('NETWORK', 'Upload failed — check your connection'));
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}
