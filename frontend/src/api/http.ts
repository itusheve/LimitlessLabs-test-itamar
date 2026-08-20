import type { Document } from './types'

async function request<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  })
  const body = (await res.json().catch(() => ({}))) as T
  return { status: res.status, body }
}

export const api = {
  listDocuments: () => request<Document[]>('/api/documents'),
  getDocument: (id: string) => request<Document>(`/api/documents/${id}`),

  startApprovePublish: (documentId: string) =>
    request<{ operationId: string; message?: string }>(
      `/api/documents/${documentId}/operations/approve-publish`,
      { method: 'POST' },
    ),
  confirmApprovePublish: (operationId: string, versionSeen: number) =>
    request<{ operationId: string; status: string; message?: string }>(
      `/api/operations/${operationId}/confirm`,
      { method: 'POST', body: JSON.stringify({ versionSeen }) },
    ),

  simulateEdit: (documentId: string) =>
    request<Document>(`/api/dev/documents/${documentId}/simulate-edit`, { method: 'POST' }),
  simulateDelete: (documentId: string) =>
    request<void>(`/api/dev/documents/${documentId}/simulate-delete`, { method: 'POST' }),
  forceNextConflict: (documentId: string) =>
    request<void>(`/api/dev/documents/${documentId}/force-next-conflict`, { method: 'POST' }),
}
