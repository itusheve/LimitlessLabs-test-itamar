type Meta = Record<string, unknown>

function emit(target: (...args: unknown[]) => void, scope: string, message: string, meta?: Meta) {
  target(`[${scope}] ${message}`, meta ?? '')
}

export function createLogger(scope: string) {
  return {
    info: (message: string, meta?: Meta) => emit(console.info, scope, message, meta),
    warn: (message: string, meta?: Meta) => emit(console.warn, scope, message, meta),
  }
}
