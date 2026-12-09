import { env } from '@/config/env';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const readError = async (response: Response) => {
  const body = await response.json().catch(() => null);
  const message = body?.message;
  return Array.isArray(message) ? message.join(', ') : (message ?? response.statusText);
};

const request = async (path: string, init: RequestInit = {}): Promise<unknown> => {
  const response = await fetch(`${env.VITE_API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  if (!response.ok) throw new ApiError(response.status, await readError(response));
  return response.status === 204 ? undefined : response.json();
};

export const api = {
  get: (path: string) => request(path),
  post: (path: string, body: unknown) =>
    request(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: (path: string, body: unknown) =>
    request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path: string) => request(path, { method: 'DELETE' }),
};
