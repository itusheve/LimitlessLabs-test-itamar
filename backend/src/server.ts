import { randomUUID } from 'node:crypto'
import http from 'node:http'
import express, { type NextFunction, type Request, type Response } from 'express'
import { HttpError } from './errors'
import { logger } from './logger'
import { documentsRouter } from './routes/documents'
import { operationsRouter } from './routes/operations'
import { devRouter } from './routes/dev'
import { attachWebSocketServer } from './ws/hub'

const app = express()
const PORT = process.env.PORT || 4000

app.use(express.json())

app.use((req: Request, res: Response, next: NextFunction) => {
  const requestId = randomUUID()
  const start = Date.now()
  res.setHeader('x-request-id', requestId)
  res.on('finish', () => {
    logger.info('http.request', {
      requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    })
  })
  next()
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/documents', documentsRouter)
app.use('/api', operationsRouter)
app.use('/api/dev', devRouter)

function statusOf(err: unknown): number | undefined {
  if (err instanceof HttpError) return err.status
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status: unknown }).status
    if (typeof status === 'number') return status
  }
  return undefined
}

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const status = statusOf(err)
  const details = err instanceof HttpError ? err.details : undefined
  const message = err instanceof Error ? err.message : 'Unexpected error'

  if (status && status < 500) {
    logger.warn('http.request_error', { method: req.method, path: req.originalUrl, status, reason: message })
    res.status(status).json({ message, ...details })
    return
  }

  logger.error('http.unhandled_error', {
    method: req.method,
    path: req.originalUrl,
    error: message,
    stack: err instanceof Error ? err.stack : undefined,
  })
  res.status(status ?? 500).json({ message: 'Unexpected error' })
})

const server = http.createServer(app)
attachWebSocketServer(server)

server.listen(PORT, () => {
  logger.info('server.listening', { port: PORT })
})
