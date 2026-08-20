import { createLogger } from './logger'
import type { ClientMessage, OperationEvent, ServerMessage } from './types'

const logger = createLogger('ws')

type Listener = (event: OperationEvent) => void

class SocketClient {
  private ws: WebSocket | null = null
  private connectPromise: Promise<void> | null = null
  private listeners = new Map<string, Set<Listener>>()
  private lastSeq = new Map<string, number>()
  private sentSubscriptions = new Set<string>()

  private connect(): Promise<void> {
    if (this.connectPromise) return this.connectPromise

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws`)
    this.ws = ws

    this.connectPromise = new Promise((resolve) => {
      ws.addEventListener('open', () => {
        logger.info('connected', { resubscribing: this.listeners.size })
        this.sentSubscriptions.clear()
        for (const channel of this.listeners.keys()) this.sendSubscribe(channel)
        resolve()
      })
    })

    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data as string) as ServerMessage
      if (msg.type === 'sync') {
        for (const event of msg.events) this.dispatch(msg.channel, event)
      } else if (msg.type === 'event') {
        this.dispatch(msg.channel, msg.event)
      }
    })

    ws.addEventListener('close', () => {
      this.ws = null
      this.connectPromise = null
      this.sentSubscriptions.clear()
      if (this.listeners.size > 0) {
        logger.warn('disconnected, reconnecting in 1s', { watchedChannels: this.listeners.size })
        setTimeout(() => this.connect(), 1000)
      } else {
        logger.info('disconnected')
      }
    })

    return this.connectPromise
  }

  private dispatch(channel: string, event: OperationEvent) {
    const seen = this.lastSeq.get(channel) ?? 0
    if (event.seq <= seen) return
    this.lastSeq.set(channel, event.seq)
    for (const listener of this.listeners.get(channel) ?? []) listener(event)
  }

  private sendSubscribe(channel: string) {
    if (this.sentSubscriptions.has(channel)) return
    this.sentSubscriptions.add(channel)
    const sinceSeq = this.lastSeq.get(channel) ?? 0
    logger.info('subscribing', { channel, sinceSeq })
    this.send({ type: 'subscribe', channel, sinceSeq })
  }

  private send(message: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message))
    }
  }

  subscribe(channel: string, listener: Listener): () => void {
    if (!this.listeners.has(channel)) this.listeners.set(channel, new Set())
    this.listeners.get(channel)!.add(listener)

    void this.connect().then(() => this.sendSubscribe(channel))

    return () => {
      const set = this.listeners.get(channel)
      set?.delete(listener)
      if (set && set.size === 0) {
        this.listeners.delete(channel)
        this.lastSeq.delete(channel)
        this.sentSubscriptions.delete(channel)
        this.send({ type: 'unsubscribe', channel })
      }
    }
  }
}

export const socketClient = new SocketClient()
