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

export type PublishContext = {
  version: number
  dependents: { id: string; title: string }[]
  subscribers: string[]
  remainingApprovers: string[]
}

export type ServerMessage =
  | { type: 'sync'; channel: string; events: OperationEvent[] }
  | { type: 'event'; channel: string; event: OperationEvent }

export type ClientMessage =
  | { type: 'subscribe'; channel: string; sinceSeq?: number }
  | { type: 'unsubscribe'; channel: string }
