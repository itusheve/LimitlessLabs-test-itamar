import { HttpError } from '../errors'
import { logger } from '../logger'
import { getDocument, updateDocument } from '../store/documents'
import {
  appendOperationEvent,
  createOperation,
  getActiveOperationForDocument,
  getOperation,
  isTerminal,
} from '../store/operations'
import type { Operation, PublishContext } from '../types'

const forceConflictFlags = new Set<string>()

export function forceNextConflict(documentId: string): void {
  forceConflictFlags.add(documentId)
}

function deriveContext(doc: { version: number } & Omit<PublishContext, 'version'>): PublishContext {
  return {
    version: doc.version,
    dependents: doc.dependents,
    subscribers: doc.subscribers,
    remainingApprovers: doc.remainingApprovers,
  }
}

// Runs on a timer, well after the request that scheduled it has returned —
// the document or the operation itself may have been deleted/resolved by
// something else in the meantime, so this must never throw: doing so would
// be an unhandled exception on the event loop and crash the whole process.
function sendContext(operationId: string, documentId: string): void {
  const operation = getOperation(operationId)
  if (!operation || isTerminal(operation.status)) return

  const doc = getDocument(documentId)
  if (!doc) {
    logger.warn('operation.context_fetch_failed', { operationId, documentId, reason: 'document_deleted' })
    appendOperationEvent(operationId, 'failed', { reason: 'document_deleted' })
    return
  }

  appendOperationEvent(operationId, 'context_ready', deriveContext(doc))
}

export function startApprovePublish(documentId: string): Operation {
  const doc = getDocument(documentId)
  if (!doc) throw new HttpError(404, 'Document not found')
  if (doc.status === 'published') throw new HttpError(409, 'Document is already published')

  const existing = getActiveOperationForDocument(documentId)
  if (existing) {
    throw new HttpError(409, 'An operation is already in progress for this document', {
      operationId: existing.id,
    })
  }

  const operation = createOperation(documentId, 'approve_publish')
  updateDocument(documentId, { activeOperationId: operation.id })
  appendOperationEvent(operation.id, 'started', { documentId })

  setTimeout(() => sendContext(operation.id, documentId), 600)

  return operation
}

export function confirmApprovePublish(operationId: string, versionSeen: number): Operation {
  if (typeof versionSeen !== 'number') throw new HttpError(400, 'versionSeen must be a number')

  const operation = getOperation(operationId)
  if (!operation) throw new HttpError(404, 'Operation not found')
  if (operation.status !== 'awaiting_confirmation') {
    throw new HttpError(409, `Operation is not awaiting confirmation (status: ${operation.status})`)
  }

  const doc = getDocument(operation.documentId)
  if (!doc) throw new HttpError(404, 'Document not found')

  const forced = forceConflictFlags.has(operation.documentId)
  if (forced) forceConflictFlags.delete(operation.documentId)

  if (forced || versionSeen !== doc.version) {
    appendOperationEvent(operationId, 'version_conflict', { versionSeen, currentVersion: doc.version })
    setTimeout(() => sendContext(operationId, operation.documentId), 400)
    return operation
  }

  appendOperationEvent(operationId, 'submitted', { versionSeen })
  const published = updateDocument(operation.documentId, {
    status: 'published',
    version: doc.version + 1,
    activeOperationId: null,
  })
  appendOperationEvent(operationId, 'succeeded', { document: published })

  return operation
}
