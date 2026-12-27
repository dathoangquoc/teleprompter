import { DurableObject } from 'cloudflare:workers'
import {
  MAX_ROOM_SOCKETS, isRoomRole, parseClientFrame,
  type ClientMessage, type RoomPeers, type RoomRole, type RoomSnapshot, type ServerMessage,
} from '../shared/protocol'
import { DEFAULT_SETTINGS, normalizeSettings } from '../shared/types'

const IDLE_TIMEOUT_MS = 30 * 60 * 1000
const initialState = (): RoomSnapshot => ({
  title: '', content: '', revision: 0, settings: { ...DEFAULT_SETTINGS }, isPlaying: false,
  progress: 0, activeBlockIndex: -1, remainingSeconds: 0, updatedAt: Date.now(),
})

export class PrompterRoom extends DurableObject<Env> {
  private snapshot?: RoomSnapshot
  private readonly sql = this.ctx.storage.sql

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Rehydrate from SQLite and per-socket attachments after hibernation.
    // https://developers.cloudflare.com/durable-objects/best-practices/websockets/
    ctx.blockConcurrencyWhile(async () => {
      // A probe of an unreserved code must not allocate or write a room table.
      if (!this.sql.exec("SELECT 1 FROM sqlite_schema WHERE name = 'room_state'").toArray().length) return
      const row = this.sql.exec<{
        title: string; content: string; revision: number; settingsJson: string; isPlaying: number;
        progress: number; activeBlockIndex: number; remainingSeconds: number; updatedAt: number;
      }>('SELECT title, content, revision, settingsJson, isPlaying, progress, activeBlockIndex, remainingSeconds, updatedAt FROM room_state WHERE id = 1').toArray()[0]
      if (row) {
        const { settingsJson, isPlaying, ...state } = row
        this.snapshot = { ...state, isPlaying: isPlaying === 1, settings: normalizeSettings(JSON.parse(settingsJson)) }
      }
    })
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  private ensureTable() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS room_state (
      id INTEGER PRIMARY KEY CHECK (id = 1), title TEXT NOT NULL, content TEXT NOT NULL,
      revision INTEGER NOT NULL, settingsJson TEXT NOT NULL, isPlaying INTEGER NOT NULL,
      progress REAL NOT NULL, activeBlockIndex INTEGER NOT NULL, remainingSeconds REAL NOT NULL,
      updatedAt INTEGER NOT NULL
    )`)
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/reserve' && request.method === 'POST') {
      if (this.snapshot) return new Response(null, { status: 409 })
      // deleteAll() drops the table; re-create it if the same code is reused.
      this.ensureTable()
      const state = initialState()
      const insert = this.sql.exec(`INSERT INTO room_state VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING`, state.title, state.content, state.revision, JSON.stringify(state.settings),
      Number(state.isPlaying), state.progress, state.activeBlockIndex, state.remainingSeconds, state.updatedAt)
      if (!insert.rowsWritten) return new Response(null, { status: 409 })
      this.snapshot = state
      await this.ctx.storage.setAlarm(Date.now() + IDLE_TIMEOUT_MS)
      return new Response(null, { status: 201 })
    }
    const role = url.searchParams.get('role')
    if (!isRoomRole(role) || request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response(null, { status: 400 })
    }
    if (!this.snapshot) return new Response(null, { status: 404 })

    const sockets = this.activeSockets()
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket]
    if (sockets.length >= MAX_ROOM_SOCKETS) {
      server.accept()
      server.close(4003, 'Room is full.')
    } else {
      this.ctx.acceptWebSocket(server, [role])
      server.serializeAttachment({ role, clientId: crypto.randomUUID() })
      const cancelAlarm = sockets.length === 0 ? this.ctx.storage.deleteAlarm() : undefined
      this.sendState(server)
      this.broadcast({ type: 'room:peers', peers: this.peers() }, server)
      await cancelAlarm
    }
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(ws: WebSocket, frame: string | ArrayBuffer): void {
    const state = this.snapshot
    if (!state || ws.readyState !== WebSocket.OPEN) return
    const parsed = parseClientFrame(frame)
    if (!parsed.ok) {
      this.send(ws, { type: 'error', code: parsed.code,
        message: parsed.code === 'frame-too-large' ? 'Room messages are limited to 128 KiB.' : 'Invalid room message.' })
      return
    }
    const { message } = parsed
    if (message.type === 'display:telemetry' && ws.deserializeAttachment()?.role !== 'display') {
      this.send(ws, { type: 'error', code: 'role-forbidden', message: 'Only displays send telemetry.' })
      return
    }
    if (message.type === 'script:sync' && message.revision <= state.revision) {
      if (message.revision === state.revision && message.title === state.title && message.content === state.content) {
        this.send(ws, { type: 'event', message })
      } else {
        this.send(ws, { type: 'error', code: 'stale-revision', message: 'A newer or conflicting script revision is already in the room.' })
        this.sendState(ws)
      }
      return
    }

    const changed = this.persist(state, message)
    if (!changed && message.type === 'display:telemetry') return
    // Storage output gates keep dependent WebSocket sends behind the durable write.
    // https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
    this.broadcast({ type: 'event', message }, message.type === 'script:sync' ? undefined : ws)
  }

  private persist(state: RoomSnapshot, message: ClientMessage): boolean {
    const updatedAt = Date.now()
    switch (message.type) {
      case 'script:sync': {
        const { title, content, revision } = message
        this.sql.exec('UPDATE room_state SET title = ?, content = ?, revision = ?, updatedAt = ? WHERE id = 1',
          title, content, revision, updatedAt)
        this.snapshot = { ...state, title, content, revision, updatedAt }
        return true
      }
      case 'settings:patch': {
        const settings = { ...state.settings, ...message.patch }
        if (JSON.stringify(settings) === JSON.stringify(state.settings)) return false
        this.sql.exec('UPDATE room_state SET settingsJson = ?, updatedAt = ? WHERE id = 1', JSON.stringify(settings), updatedAt)
        this.snapshot = { ...state, settings, updatedAt }
        return true
      }
    }
    let { isPlaying, progress, activeBlockIndex, remainingSeconds } = state
    switch (message.type) {
      case 'playback:set': isPlaying = message.isPlaying; break
      case 'playback:seek': progress = message.progress; break
      case 'playback:jumpSection': activeBlockIndex = message.blockIndex; break
      case 'playback:restart': isPlaying = false; progress = 0; activeBlockIndex = -1; remainingSeconds = 0; break
      case 'display:telemetry': ({ isPlaying, progress, activeBlockIndex, remainingSeconds } = message); break
      case 'playback:nudge': return false // The display resolves line geometry and reports the resulting progress.
    }
    if (isPlaying === state.isPlaying && progress === state.progress &&
        activeBlockIndex === state.activeBlockIndex && remainingSeconds === state.remainingSeconds) return false
    this.sql.exec(`UPDATE room_state SET isPlaying = ?, progress = ?, activeBlockIndex = ?, remainingSeconds = ?, updatedAt = ? WHERE id = 1`,
      Number(isPlaying), progress, activeBlockIndex, remainingSeconds, updatedAt)
    this.snapshot = { ...state, isPlaying, progress, activeBlockIndex, remainingSeconds, updatedAt }
    return true
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    if (ws.readyState !== WebSocket.CLOSED) ws.close()
    await this.peerLeft(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    if (ws.readyState !== WebSocket.CLOSED) ws.close(1011, 'Room connection lost.')
    await this.peerLeft(ws)
  }

  async alarm(): Promise<void> {
    if (this.activeSockets().length === 0) {
      this.snapshot = undefined
      await this.ctx.storage.deleteAll()
    }
  }

  private async peerLeft(ws: WebSocket) {
    if (!this.snapshot) return
    const peers = this.peers(ws)
    if (peers.displays + peers.controllers === 0) {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_TIMEOUT_MS)
    } else {
      this.broadcast({ type: 'room:peers', peers }, ws)
    }
  }

  private activeSockets(exclude?: WebSocket) {
    return this.ctx.getWebSockets().filter((socket) => socket !== exclude && socket.readyState === WebSocket.OPEN)
  }

  private peers(exclude?: WebSocket): RoomPeers {
    const peers = { displays: 0, controllers: 0 }
    for (const socket of this.activeSockets(exclude)) {
      const role = socket.deserializeAttachment()?.role as RoomRole | undefined
      if (role === 'display') peers.displays++
      if (role === 'controller') peers.controllers++
    }
    return peers
  }

  private sendState(socket: WebSocket) {
    if (this.snapshot) this.send(socket, { type: 'room:state', state: this.snapshot, peers: this.peers() })
  }

  private send(socket: WebSocket, message: ServerMessage) {
    this.sendFrame(socket, JSON.stringify(message))
  }

  private sendFrame(socket: WebSocket, frame: string) {
    // Disconnects can race with sends; a departing peer must not block the others.
    try { socket.send(frame) } catch { /* The close/error handler owns cleanup. */ }
  }

  private broadcast(message: ServerMessage, except?: WebSocket) {
    const frame = JSON.stringify(message)
    for (const socket of this.activeSockets(except)) this.sendFrame(socket, frame)
  }
}
