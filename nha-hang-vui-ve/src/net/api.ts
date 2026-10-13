import type {
  AuthResponse,
  ConflictResponse,
  Credentials,
  PutSaveRequest,
  PutSaveResponse,
  SaveResponse,
} from '../shared/api';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function request<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', keepalive };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    throw new ApiError(0, 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.', error);
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const message = isRecord(data) && typeof data.error === 'string' ? data.error : 'Máy chủ gặp lỗi, vui lòng thử lại.';
    throw new ApiError(response.status, message, data);
  }
  return data as T;
}

export const api = {
  me: () => request<AuthResponse>('GET', '/api/auth/me'),
  login: (credentials: Credentials) => request<AuthResponse>('POST', '/api/auth/login', credentials),
  register: (credentials: Credentials) => request<AuthResponse>('POST', '/api/auth/register', credentials),
  logout: () => request<null>('POST', '/api/auth/logout'),
  getSave: () => request<SaveResponse>('GET', '/api/save'),
  putSave: (body: PutSaveRequest, keepalive = false) => request<PutSaveResponse>('PUT', '/api/save', body, keepalive),
};

export function conflictOf(error: unknown): ConflictResponse | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !isRecord(error.body)) return null;
  const { save } = error.body;
  if (!isRecord(save) || typeof save.revision !== 'number' || typeof save.updatedAt !== 'number') return null;
  return { error: error.message, save: { state: save.state, revision: save.revision, updatedAt: save.updatedAt } };
}
