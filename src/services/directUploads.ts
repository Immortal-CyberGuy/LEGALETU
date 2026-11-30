import { API_BASE_URL } from './api';

type Purpose = 'document' | 'form' | 'registration';
type UploadGrant = { receipt: string; files: { url: string; contentType: string }[] };
const directThreshold = 3 * 1024 * 1024;

export async function uploadRequest(purpose: Purpose, form: FormData): Promise<RequestInit> {
  const uploads: { field: string; file: File }[] = [];
  const fields: Record<string, string> = {};
  form.forEach((value, field) => {
    if (typeof value === 'string') fields[field] = value;
    else uploads.push({ field, file: value });
  });
  const multipart: RequestInit = { method: 'POST', body: form };
  if (uploads.reduce((sum, { file }) => sum + file.size, 0) <= directThreshold) return multipart;
  const health = await fetch(API_BASE_URL + '/health', { cache: 'no-store' });
  if (!health.ok) throw new Error('The upload service is unavailable. Please try again.');
  if (!(await health.json()).services?.directUploads) return multipart;

  const response = await fetch(API_BASE_URL + '/api/direct-uploads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ purpose, files: uploads.map(({ field, file }) => ({ field, name: file.name, size: file.size })) })
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'Could not prepare the upload. Please try again.');
  }
  const grant: UploadGrant = await response.json();
  await Promise.all(uploads.map(async ({ file }, index) => {
    const { url, contentType } = grant.files[index];
    const stored = await fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': contentType },
      credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!stored.ok) throw new Error('The file upload did not complete. Please try again.');
  }));
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ directUpload: grant.receipt, fields }) };
}
