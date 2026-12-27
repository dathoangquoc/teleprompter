import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connectRoom, createRoom } from '../src/lib/roomClient'
import { DEFAULT_SETTINGS } from '../shared/types'

class Socket extends EventTarget {
  static instances: Socket[] = []
  static OPEN = 1
  static CLOSING = 2
  readyState = 0
  bufferedAmount = 0
  sent: string[] = []

  constructor(readonly url: URL) {
    super()
    Socket.instances.push(this)
  }
  open() { this.readyState = 1; this.dispatchEvent(new Event('open')) }
  send(frame: string) { this.sent.push(frame) }
  receive(data: string) { this.dispatchEvent(new MessageEvent('message', { data })) }
  close(code = 1006) {
    this.readyState = 3
    this.dispatchEvent(Object.assign(new Event('close'), { code }))
  }
}

const snapshot = JSON.stringify({ type: 'room:state', state: {
  title: '', content: '', revision: 0, settings: DEFAULT_SETTINGS, isPlaying: false,
  progress: 0, activeBlockIndex: -1, remainingSeconds: 0, updatedAt: 1,
}, peers: { displays: 1, controllers: 0 } })

beforeEach(() => {
  vi.useFakeTimers()
  Socket.instances = []
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: new URL('https://app.example/prompter/local') }))
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
})

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('validates the room allocation URL before returning the shared bearer', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ roomCode: 'ABCDE', controlUrl: 'https://app.example/control/ABCDE' }))
    .mockResolvedValueOnce(Response.json({ roomCode: 'ABCDE', controlUrl: 'https://other.example/control/ABCDE' }))
  vi.stubGlobal('fetch', fetch)
  await expect(createRoom()).resolves.toEqual({ roomCode: 'ABCDE', controlUrl: 'https://app.example/control/ABCDE' })
  expect(fetch).toHaveBeenCalledWith('/api/rooms', { method: 'POST' })
  await expect(createRoom()).rejects.toThrow()
})

it('waits for the authoritative snapshot and does not replay commands when reconnecting', () => {
  const status = vi.fn()
  const receive = vi.fn()
  const room = connectRoom('ABCDE', 'display', receive, status)
  const first = Socket.instances[0]!
  expect(first.url.href).toBe('wss://app.example/ws/room/ABCDE?role=display')
  first.open()
  expect(room.send({ type: 'playback:restart' })).toBe(false)
  first.receive('malformed')
  expect(receive).not.toHaveBeenCalled()
  first.receive(snapshot)
  expect(status).toHaveBeenLastCalledWith('connected')
  expect(room.send({ type: 'playback:restart' })).toBe(true)
  expect(first.sent).toEqual(['{"type":"playback:restart"}'])
  first.close()
  expect(status).toHaveBeenLastCalledWith('reconnecting')
  expect(room.send({ type: 'playback:restart' })).toBe(false)
  vi.advanceTimersByTime(500)
  const second = Socket.instances[1]!
  second.open()
  second.receive(snapshot)
  expect(second.sent).toEqual([])
  room.close()
  expect(second.readyState).toBe(3)
  vi.runOnlyPendingTimers()
  expect(Socket.instances).toHaveLength(2)
})

it('reconnects a socket that stops answering its heartbeat', () => {
  const room = connectRoom('ABCDE', 'display', vi.fn(), vi.fn())
  const first = Socket.instances[0]!
  first.open()
  first.receive(snapshot)
  vi.advanceTimersByTime(25_000)
  expect(first.sent).toEqual(['ping'])
  first.receive('pong')
  vi.advanceTimersByTime(25_000)
  expect(first.sent).toEqual(['ping', 'ping'])
  vi.advanceTimersByTime(10_500)
  expect(Socket.instances).toHaveLength(2)
  room.close()
})

it('waits while offline and attempts a connection immediately when back online', () => {
  Object.assign(navigator, { onLine: false })
  const status = vi.fn()
  const room = connectRoom('ABCDE', 'controller', vi.fn(), status)
  expect(status).toHaveBeenLastCalledWith('disconnected')
  expect(Socket.instances).toHaveLength(0)
  Object.assign(navigator, { onLine: true })
  window.dispatchEvent(new Event('online'))
  expect(Socket.instances).toHaveLength(1)
  room.close()
})
