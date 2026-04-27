import { useEffect, useRef, useCallback } from 'react'

const MAX_RETRIES = 5
const RETRY_DELAY = 3000

/**
 * useSSE - connects to an SSE endpoint, calls onMessage for each event.
 * Handles auto-reconnect with exponential-ish back-off up to MAX_RETRIES.
 *
 * @param {string}   url         - SSE endpoint
 * @param {function} onMessage   - called with parsed JSON for each event
 * @param {function} onConnect   - called when connected
 * @param {function} onDisconnect- called when disconnected
 * @param {boolean}  enabled     - pause/resume the connection
 */
export function useSSE({
  url,
  onMessage,
  onConnect,
  onDisconnect,
  enabled = true,
}) {
  const esRef       = useRef(null)
  const retriesRef  = useRef(0)
  const timerRef    = useRef(null)
  const mountedRef  = useRef(true)

  const connect = useCallback(() => {
    if (!mountedRef.current || !enabled) return

    const es = new EventSource(url)
    esRef.current = es

    es.onopen = () => {
      retriesRef.current = 0
      onConnect?.()
    }

    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data)
        onMessage?.(data)
      } catch {
        // ignore parse errors
      }
    }

    es.onerror = () => {
      es.close()
      onDisconnect?.()
      if (!mountedRef.current) return
      if (retriesRef.current < MAX_RETRIES) {
        retriesRef.current += 1
        timerRef.current = setTimeout(connect, RETRY_DELAY)
      }
    }
  }, [url, onMessage, onConnect, onDisconnect, enabled])

  useEffect(() => {
    mountedRef.current = true
    if (enabled) connect()
    return () => {
      mountedRef.current = false
      clearTimeout(timerRef.current)
      esRef.current?.close()
    }
  }, [connect, enabled])

  const disconnect = useCallback(() => {
    clearTimeout(timerRef.current)
    esRef.current?.close()
    onDisconnect?.()
  }, [onDisconnect])

  return { disconnect }
}
