import type { Document, OperationEvent, PublishContext } from '../../api/types'

export type Conflict = { versionSeen: number; currentVersion: number }

export function deriveContextFromDocument(document: Document): PublishContext {
  return {
    version: document.version,
    dependents: document.dependents,
    subscribers: document.subscribers,
    remainingApprovers: document.remainingApprovers,
  }
}

const FAILURE_REASON_MESSAGES: Record<string, string> = {
  document_deleted: 'This document was deleted while the operation was in progress.',
}

export type OperationOutcome =
  | { kind: 'started' }
  | { kind: 'context_ready'; context: PublishContext }
  | { kind: 'version_conflict'; conflict: Conflict }
  | { kind: 'submitted' }
  | { kind: 'succeeded' }
  | { kind: 'failed'; message: string }
  | { kind: 'ignored' }

export function interpretOperationEvent(event: OperationEvent): OperationOutcome {
  switch (event.type) {
    case 'started':
      return { kind: 'started' }
    case 'context_ready':
      return { kind: 'context_ready', context: event.payload as PublishContext }
    case 'version_conflict':
      return { kind: 'version_conflict', conflict: event.payload as Conflict }
    case 'submitted':
      return { kind: 'submitted' }
    case 'succeeded':
      return { kind: 'succeeded' }
    case 'failed': {
      const reason = (event.payload as { reason?: string } | undefined)?.reason
      const message = (reason && FAILURE_REASON_MESSAGES[reason]) ?? reason ?? 'Operation failed'
      return { kind: 'failed', message }
    }
    default:
      return { kind: 'ignored' }
  }
}

export type DocumentOutcome =
  | { kind: 'document_changed'; document: Document }
  | { kind: 'document_deleted' }
  | { kind: 'ignored' }

export function interpretDocumentEvent(event: OperationEvent): DocumentOutcome {
  switch (event.type) {
    case 'document_changed':
      return { kind: 'document_changed', document: event.payload as Document }
    case 'document_deleted':
      return { kind: 'document_deleted' }
    default:
      return { kind: 'ignored' }
  }
}
