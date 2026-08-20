type Level = 'info' | 'warn' | 'error'

type Meta = Record<string, unknown>

function emit(level: Level, message: string, meta?: Meta) {
  const line = { ...meta, ts: new Date().toISOString(), level, message }
  const target = level === 'error' ? console.error : console.log
  target(JSON.stringify(line))
}

export const logger = {
  info: (message: string, meta?: Meta) => emit('info', message, meta),
  warn: (message: string, meta?: Meta) => emit('warn', message, meta),
  error: (message: string, meta?: Meta) => emit('error', message, meta),
}
