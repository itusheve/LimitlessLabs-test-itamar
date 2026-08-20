import { appendEvent as appendChannelEvent, channelName } from '../ws/channels'
import { appendOperationEvent, getActiveOperationForDocument } from './operations'
import type { Document } from '../types'

const documents = new Map<string, Document>()

function seed() {
  documents.set('doc-1', {
    id: 'doc-1',
    title: 'Q3 Roadmap',
    body: 'Draft roadmap covering the next quarter of engineering work.',
    version: 1,
    status: 'draft',
    approvers: ['alice', 'bob'],
    remainingApprovers: ['bob'],
    dependents: [{ id: 'doc-2', title: 'Q3 Budget' }],
    subscribers: ['alice@example.com', 'carol@example.com'],
    activeOperationId: null,
  })
  documents.set('doc-2', {
    id: 'doc-2',
    title: 'Q3 Budget',
    body: 'Budget allocations tied to the Q3 roadmap.',
    version: 1,
    status: 'draft',
    approvers: ['alice'],
    remainingApprovers: [],
    dependents: [],
    subscribers: ['dave@example.com'],
    activeOperationId: null,
  })
  documents.set('doc-3', {
    id: 'doc-3',
    title: 'Onboarding Guide',
    body: 'Checklist for new-hire onboarding.',
    version: 1,
    status: 'draft',
    approvers: ['carol'],
    remainingApprovers: ['carol'],
    dependents: [],
    subscribers: [],
    activeOperationId: null,
  })
}
seed()

export function listDocuments(): Document[] {
  return [...documents.values()]
}

export function getDocument(id: string): Document | undefined {
  return documents.get(id)
}

export function updateDocument(id: string, patch: Partial<Document>): Document {
  const doc = documents.get(id)
  if (!doc) throw new Error(`Unknown document ${id}`)
  const updated: Document = { ...doc, ...patch }
  documents.set(id, updated)
  appendChannelEvent(channelName('document', id), 'document_changed', updated)
  return updated
}

export function deleteDocument(id: string): void {
  if (!documents.has(id)) return
  documents.delete(id)
  appendChannelEvent(channelName('document', id), 'document_deleted', { id })

  const activeOperation = getActiveOperationForDocument(id)
  if (activeOperation && activeOperation.status === 'awaiting_confirmation') {
    appendOperationEvent(activeOperation.id, 'failed', { reason: 'document_deleted' })
  }
}
