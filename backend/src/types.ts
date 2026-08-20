export type Document = {
  id: string
  title: string
  body: string
  version: number
  status: 'draft' | 'published'
  approvers: string[]
  remainingApprovers: string[]
  dependents: { id: string; title: string }[]
  subscribers: string[]
  activeOperationId: string | null
}

export type OperationEvent = {
  seq: number
  type: string
  payload: unknown
  ts: number
}

export type OperationStatus =
  | 'pending'
  | 'awaiting_confirmation'
  | 'submitted'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export type Operation = {
  id: string
  type: 'approve_publish'
  documentId: string
  status: OperationStatus
  events: OperationEvent[]
  createdAt: number
}

export type PublishContext = {
  version: number
  dependents: { id: string; title: string }[]
  subscribers: string[]
  remainingApprovers: string[]
}
