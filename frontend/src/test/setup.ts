import '@testing-library/jest-dom/vitest'
import { WebSocket } from 'ws'

// Node's built-in global WebSocket (undici) dispatches events using its own
// Event class, which jsdom's EventTarget rejects as "not an instance of
// Event" in this environment. The `ws` package implements the same API on
// top of plain EventEmitter and doesn't hit that mismatch, so use it
// unconditionally rather than only filling a gap.
globalThis.WebSocket = WebSocket as unknown as typeof globalThis.WebSocket

const originalFetch = globalThis.fetch
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  if (typeof input === 'string' && input.startsWith('/')) {
    return originalFetch(new URL(input, window.location.href).toString(), init)
  }
  return originalFetch(input, init)
}) as typeof fetch
