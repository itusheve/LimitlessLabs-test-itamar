import { randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { logger } from '../logger'
import { subscribe, unsubscribe, getEventsSince } from './channels'

type ClientMessage =
  | { type: 'subscribe'; channel: string; sinceSeq?: number }
  | { type: 'unsubscribe'; channel: string }

export function attachWebSocketServer(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws' })

  wss.on('error', (err) => {
    logger.error('ws.server_error', { error: err.message })
  })

  wss.on('connection', (socket: WebSocket) => {
    const connectionId = randomUUID()
    const subscribedChannels = new Set<string>()
    const sub = {
      send: (data: string) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(data)
      },
    }

    logger.info('ws.connected', { connectionId })

    socket.on('error', (err) => {
      logger.warn('ws.socket_error', { connectionId, error: err.message })
    })

    socket.on('message', (raw) => {
      let msg: ClientMessage
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        logger.warn('ws.malformed_message', { connectionId })
        return
      }

      if (msg.type === 'subscribe') {
        subscribedChannels.add(msg.channel)
        subscribe(msg.channel, sub)
        const events = getEventsSince(msg.channel, msg.sinceSeq ?? 0)
        logger.info('ws.subscribed', {
          connectionId,
          channel: msg.channel,
          sinceSeq: msg.sinceSeq ?? 0,
          replayed: events.length,
        })
        sub.send(JSON.stringify({ type: 'sync', channel: msg.channel, events }))
      } else if (msg.type === 'unsubscribe') {
        subscribedChannels.delete(msg.channel)
        unsubscribe(msg.channel, sub)
        logger.info('ws.unsubscribed', { connectionId, channel: msg.channel })
      }
    })

    socket.on('close', () => {
      for (const channel of subscribedChannels) unsubscribe(channel, sub)
      logger.info('ws.disconnected', { connectionId })
    })
  })

  return wss
}
