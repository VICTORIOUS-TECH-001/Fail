import type {
  AuditLogEntry,
  AuthStatus,
  ChatMessage,
  DocumentItem,
  PublicUser,
  UserRole,
  UserStatus,
} from '../types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`Unexpected response from server (${response.status}).`);
    }
  }

  if (!response.ok) {
    const errorMsg =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export const api = {
  health: () => request<{ ok: boolean; geminiConfigured: boolean; timestamp: string }>('/api/health'),

  authStatus: () => request<AuthStatus>('/api/auth/status'),

  bootstrapAdmin: (payload: {
    fullName: string;
    email: string;
    password: string;
    bootstrapSecret?: string;
  }) =>
    request<{ token: string; user: PublicUser }>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: PublicUser }>('/api/auth/me'),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listDocuments: () => request<{ documents: DocumentItem[] }>('/api/documents'),

  getDocument: (id: string) =>
    request<{ document: DocumentItem; messages: ChatMessage[] }>(`/api/documents/${encodeURIComponent(id)}`),

  createDocument: (payload: {
    title: string;
    filename: string;
    mimeType: string;
    docType: string;
    contentText: string;
    rawBase64?: string | null;
  }) =>
    request<{ document: DocumentItem }>('/api/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteDocument: (id: string) =>
    request<{ ok: boolean }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  analyzeDocument: (id: string) =>
    request<{ document: DocumentItem }>(`/api/documents/${encodeURIComponent(id)}/analyze`, {
      method: 'POST',
    }),

  askCounsel: (id: string, question: string) =>
    request<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(
      `/api/documents/${encodeURIComponent(id)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    ),

  listUsers: () => request<{ users: PublicUser[] }>('/api/users'),

  createUser: (payload: { fullName: string; email: string; password: string; role: UserRole }) =>
    request<{ user: PublicUser }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id: string, payload: { role?: UserRole; status?: UserStatus }) =>
    request<{ user: PublicUser }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listAuditLogs: () => request<{ logs: AuditLogEntry[] }>('/api/audit-logs'),
};
