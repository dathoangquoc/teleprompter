import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env, exports as worker } from 'cloudflare:workers'
import { describe, expect, it, vi } from 'vitest'
import type { ClientMessage, ServerMessage } from '../shared/protocol'

const origin = 'https://app.example'
const upgrade = { Origin: origin, Upgrade: 'websocket' }
const request = (path: string, init?: RequestInit) => worker.default.fetch(`${origin}${path}`, init)
const create = async () => {
  const response = await request('/api/rooms', { method: 'POST', headers: { Origin: origin } })
  expect(response.status).toBe(201)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  return (await response.json<{ roomCode: string; controlUrl: string }>()).roomCode
}
const websocket = (room: string, role: 'display' | 'controller') =>
  request(`/ws/room/${room}?role=${role}`, { headers: upgrade })

async function join(room: string, role: 'display' | 'controller') {
  const response = await websocket(room, role)
  expect(response.status).toBe(101)
  const socket = response.webSocket!
  const queued: string[] = []
  const pending: ((data: string) => void)[] = []
  socket.addEventListener('message', (event) => {
    const resolve = pending.shift()
    if (resolve) resolve(event.data)
    else queued.push(event.data)
  })
  const read = () => queued.length ? Promise.resolve(queued.shift()!) : new Promise<string>((resolve) => pending.push(resolve))
  socket.accept()
  return {
    socket,
    read,
    next: async () => JSON.parse(await read()) as ServerMessage,
    send: (message: ClientMessage) => socket.send(JSON.stringify(message)),
  }
}

describe('room Worker and SQLite Durable Object', () => {
  it('rejects cross-origin requests, invalid rooms and invalid roles before upgrading', async () => {
    expect((await request('/api/rooms', { method: 'POST', headers: { Origin: 'https://other.example' } })).status).toBe(403)
    expect((await request('/api/rooms')).status).toBe(405)
    expect((await request('/ws/room/abcde?role=display', { headers: upgrade })).status).toBe(400)
    expect((await request('/ws/room/ABCDE?role=unknown', { headers: upgrade })).status).toBe(400)
    expect((await request('/ws/room/ABCDE?role=display', { headers: { Upgrade: 'websocket' } })).status).toBe(403)
    expect((await websocket('ABCDE', 'display')).status).toBe(404)
    const unknown = env.PROMPTER_ROOM.getByName('ABCDE')
    expect(await runInDurableObject(unknown, (_instance, ctx) =>
      ctx.storage.sql.exec("SELECT 1 FROM sqlite_schema WHERE name = 'room_state'").toArray(),
    )).toEqual([])
  })

  it('atomically reserves a code and cleans up an unused reservation', async () => {
    const stub = env.PROMPTER_ROOM.getByName('BBBBB')
    const reserve = () => stub.fetch(`${origin}/reserve`, { method: 'POST' })
    const responses = await Promise.all([reserve(), reserve()])
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(await runDurableObjectAlarm(stub)).toBe(true)
    expect((await websocket('BBBBB', 'display')).status).toBe(404)
    expect((await reserve()).status).toBe(201)
  })

  it('relays commands, auto-responds to ping, and gives new peers the persisted snapshot', async () => {
    const room = await create()
    expect(room).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{5}$/)
    const display = await join(room, 'display')
    const controller = await join(room, 'controller')
    try {
      expect(await display.next()).toMatchObject({ type: 'room:state', state: { title: '', content: '', revision: 0 } })
      expect(await controller.next()).toMatchObject({ type: 'room:state', peers: { displays: 1, controllers: 1 } })
      expect(await display.next()).toEqual({ type: 'room:peers', peers: { displays: 1, controllers: 1 } })
      display.socket.send('ping')
      expect(await display.read()).toBe('pong')
      const script = { type: 'script:sync', title: 'A title', content: '# Intro\nHello', revision: 1 } as const
      controller.send(script)
      expect(await display.next()).toEqual({ type: 'event', message: script })
      expect(await controller.next()).toEqual({ type: 'event', message: script })
      controller.send({ type: 'settings:patch', patch: { mirrorX: true } })
      expect(await display.next()).toEqual({ type: 'event', message: { type: 'settings:patch', patch: { mirrorX: true } } })
      const telemetry = { type: 'display:telemetry', progress: 0.5, activeBlockIndex: 0, remainingSeconds: 20, isPlaying: true } as const
      display.send(telemetry)
      expect(await controller.next()).toEqual({ type: 'event', message: telemetry })
      const stub = env.PROMPTER_ROOM.getByName(room)
      const saved = await runInDurableObject(stub, (_instance, ctx) => ctx.storage.sql.exec(
        'SELECT revision, isPlaying, progress, activeBlockIndex, remainingSeconds FROM room_state',
      ).one())
      expect(saved).toEqual({ revision: 1, isPlaying: 1, progress: 0.5, activeBlockIndex: 0, remainingSeconds: 20 })
      const reconnect = await join(room, 'controller')
      try {
        expect(await reconnect.next()).toMatchObject({
          type: 'room:state', state: { title: script.title, content: script.content, revision: 1,
            settings: { mirrorX: true }, isPlaying: true, progress: 0.5, activeBlockIndex: 0, remainingSeconds: 20 },
        })
      } finally { reconnect.socket.close() }
    } finally { display.socket.close(); controller.socket.close() }
  })

  it('rejects bad frames, non-display telemetry, and conflicting script revisions', async () => {
    const room = await create()
    const controller = await join(room, 'controller')
    try {
      expect((await controller.next()).type).toBe('room:state')
      controller.socket.send('{')
      expect(await controller.next()).toMatchObject({ type: 'error', code: 'invalid-message' })
      controller.socket.send('é'.repeat(70_000))
      expect(await controller.next()).toMatchObject({ type: 'error', code: 'frame-too-large' })
      controller.send({ type: 'display:telemetry', progress: 0, activeBlockIndex: -1, remainingSeconds: 0, isPlaying: false })
      expect(await controller.next()).toMatchObject({ type: 'error', code: 'role-forbidden' })
      controller.send({ type: 'script:sync', title: 'Stale', content: 'Conflict', revision: 0 })
      expect(await controller.next()).toMatchObject({ type: 'error', code: 'stale-revision' })
      expect(await controller.next()).toMatchObject({ type: 'room:state', state: { revision: 0, title: '', content: '' } })
    } finally { controller.socket.close() }
  })

  it('closes the fifth socket with 4003 and removes state 30 minutes after the last socket closes', async () => {
    const room = await create()
    const stub = env.PROMPTER_ROOM.getByName(room)
    const peers = []
    try {
      for (let i = 0; i < 4; i++) peers.push((await join(room, 'display')).socket)
      expect(await runDurableObjectAlarm(stub)).toBe(false)
      const extra = (await websocket(room, 'controller')).webSocket!
      const closed = new Promise<number>((resolve) => extra.addEventListener('close', (event) => resolve(event.code), { once: true }))
      extra.accept()
      expect(await closed).toBe(4003)
    } finally { peers.forEach((peer) => peer.close()) }
    await vi.waitFor(async () => {
      const alarm = await runInDurableObject(stub, (_instance, ctx) => ctx.storage.getAlarm())
      expect(alarm).not.toBeNull()
      expect(alarm!).toBeGreaterThan(Date.now() + 29 * 60 * 1000)
    })
    expect(await runDurableObjectAlarm(stub)).toBe(true)
    expect((await websocket(room, 'display')).status).toBe(404)
  })
})
