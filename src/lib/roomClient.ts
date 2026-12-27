import {
  MAX_FRAME_BYTES, ROOM_CODE_PATTERN, exceedsFrameSize, parseServerMessage,
  type ClientMessage, type RoomRole, type ServerMessage,
} from '../../shared/protocol'

export type RoomStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

export async function createRoom(): Promise<{ roomCode: string; controlUrl: string }> {
  const response = await fetch('/api/rooms', { method: 'POST' })
  if (!response.ok) throw new Error('Could not create a pairing room. Try again.')
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || !('roomCode' in value) || !('controlUrl' in value) ||
      typeof value.roomCode !== 'string' || !ROOM_CODE_PATTERN.test(value.roomCode) ||
      typeof value.controlUrl !== 'string') {
    throw new Error('Invalid pairing room response.')
  }
  const { roomCode, controlUrl } = value
  if (controlUrl !== new URL(`/control/${roomCode}`, window.location.origin).href) {
    throw new Error('Invalid pairing room link.')
  }
  return { roomCode, controlUrl }
}

const RETRY_MS = [500, 1000, 2000, 5000] as const
const MAX_CONSECUTIVE_RETRIES = 8
const JOIN_TIMEOUT_MS = 12_000
const PING_INTERVAL_MS = 25_000
const PONG_TIMEOUT_MS = 10_000

type RoomConnection = { send(message: ClientMessage): boolean; close(): void }

export function connectRoom(
  roomCode: string,
  role: RoomRole,
  onMessage: (message: ServerMessage) => void,
  onStatus: (status: RoomStatus) => void,
): RoomConnection {
  if (!ROOM_CODE_PATTERN.test(roomCode)) {
    onStatus('disconnected')
    return { send: () => false, close: () => {} }
  }
  const url = new URL(`/ws/room/${roomCode}`, window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('role', role)

  let socket: WebSocket | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let retries = 0
  let ready = false
  let closed = false

  function release() {
    const previous = socket
    socket = undefined
    ready = false
    clearTimeout(deadline)
    clearInterval(heartbeat)
    if (previous && previous.readyState < WebSocket.CLOSING) previous.close()
  }

  function cancelRetry() {
    clearTimeout(retryTimer)
    retryTimer = undefined
  }

  function retry(code?: number) {
    release()
    if (closed) return
    // Browsers hide the failed-upgrade HTTP status. Cap retries on persistent failure;
    // a network or visibility change can start a fresh attempt.
    if (!navigator.onLine || code === 4003 || retries >= MAX_CONSECUTIVE_RETRIES) {
      onStatus('disconnected')
      return
    }
    onStatus('reconnecting')
    const delay = RETRY_MS[Math.min(retries++, RETRY_MS.length - 1)]!
    retryTimer = setTimeout(() => { retryTimer = undefined; connect(true) }, delay)
  }

  function connect(reconnecting: boolean) {
    if (closed || socket) return
    if (!navigator.onLine) { onStatus('disconnected'); return }
    onStatus(reconnecting ? 'reconnecting' : 'connecting')
    let current: WebSocket
    try { current = new WebSocket(url) } catch { retry(); return }
    socket = current
    deadline = setTimeout(() => { if (socket === current) retry() }, JOIN_TIMEOUT_MS)
    current.addEventListener('message', (event) => {
      if (socket !== current) return
      if (event.data === 'pong') {
        if (ready) clearTimeout(deadline)
        return
      }
      const message = parseServerMessage(event.data)
      if (!message) return
      if (!ready && message.type === 'room:state') {
        ready = true
        retries = 0
        clearTimeout(deadline)
        heartbeat = setInterval(() => {
          if (socket !== current || current.readyState !== WebSocket.OPEN) return
          // Tell a half-open socket from an idle one without waking the room DO.
          try { current.send('ping') } catch { retry(); return }
          deadline = setTimeout(() => { if (socket === current) retry() }, PONG_TIMEOUT_MS)
        }, PING_INTERVAL_MS)
        onStatus('connected')
      }
      onMessage(message)
    })
    current.addEventListener('close', (event) => { if (socket === current) retry(event.code) })
  }

  function onOnline() {
    if (socket) return
    cancelRetry()
    retries = 0
    connect(true)
  }
  function onOffline() {
    cancelRetry()
    release()
    onStatus('disconnected')
  }
  function onVisible() {
    if (document.visibilityState === 'visible' && navigator.onLine) onOnline()
  }

  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  connect(false)
  return {
    send(message) {
      if (!ready || socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > MAX_FRAME_BYTES) return false
      const frame = JSON.stringify(message)
      if (exceedsFrameSize(frame)) return false
      try { socket.send(frame); return true } catch { retry(); return false }
    },
    close() {
      closed = true
      cancelRetry()
      release()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
    },
  }
}
