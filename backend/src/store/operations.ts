import { randomUUID } from 'node:crypto'
import { appendEvent as appendChannelEvent, channelName } from '../ws/channels'
import type { Operation, OperationEvent, OperationStatus } from '../types'

const operations = new Map<string, Operation>()

const STATUS_BY_EVENT: Partial<Record<string, OperationStatus>> = {
  started: 'pending',
  context_ready: 'awaiting_confirmation',
  version_conflict: 'awaiting_confirmation',
  submitted: 'submitted',
  succeeded: 'succeeded',
  failed: 'failed',
  cancelled: 'cancelled',
}

export function isTerminal(status: OperationStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled'
}

export function createOperation(documentId: string, type: Operation['type']): Operation {
  const operation: Operation = {
    id: randomUUID(),
    type,
    documentId,
    status: 'pending',
    events: [],
    createdAt: Date.now(),
  }
  operations.set(operation.id, operation)
  return operation
}

export function getOperation(id: string): Operation | undefined {
  return operations.get(id)
}

export function getActiveOperationForDocument(documentId: string): Operation | undefined {
  for (const operation of operations.values()) {
    if (operation.documentId === documentId && !isTerminal(operation.status)) return operation
  }
  return undefined
}

export function appendOperationEvent(operationId: string, type: string, payload: unknown): OperationEvent {
  const operation = operations.get(operationId)
  if (!operation) throw new Error(`Unknown operation ${operationId}`)

  const event = appendChannelEvent(channelName('operation', operationId), type, payload)
  operation.events.push(event)
  const nextStatus = STATUS_BY_EVENT[type]
  if (nextStatus) operation.status = nextStatus

  return event
}
