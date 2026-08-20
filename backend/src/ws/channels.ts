import { logger } from '../logger'
import type { OperationEvent } from '../types'

export type ChannelSubscriber = { send: (data: string) => void }
export type ChannelKind = 'operation' | 'document'

export function channelName(kind: ChannelKind, id: string): string {
  return `${kind}:${id}`
}

const logs = new Map<string, OperationEvent[]>()
const subscribers = new Map<string, Set<ChannelSubscriber>>()

export function appendEvent(channel: string, type: string, payload: unknown): OperationEvent {
  const log = logs.get(channel) ?? []
  const event: OperationEvent = { seq: log.length + 1, type, payload, ts: Date.now() }
  log.push(event)
  logs.set(channel, log)

  logger.info('event.appended', { channel, seq: event.seq, type: event.type })

  const subs = subscribers.get(channel)
  if (subs?.size) {
    const message = JSON.stringify({ type: 'event', channel, event })
    for (const sub of subs) sub.send(message)
  }

  return event
}

export function getEventsSince(channel: string, sinceSeq: number): OperationEvent[] {
  const log = logs.get(channel) ?? []
  return log.filter((event) => event.seq > sinceSeq)
}

export function subscribe(channel: string, sub: ChannelSubscriber) {
  if (!subscribers.has(channel)) subscribers.set(channel, new Set())
  subscribers.get(channel)!.add(sub)
}

export function unsubscribe(channel: string, sub: ChannelSubscriber) {
  subscribers.get(channel)?.delete(sub)
}
