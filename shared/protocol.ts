import { DEFAULT_SETTINGS, normalizeSettings, type PrompterSettings } from './types'

export type RoomRole = 'display' | 'controller'
export const ROOM_CODE_PATTERN = /^[A-Z2-9]{5}$/
export const MAX_ROOM_SOCKETS = 4
export const MAX_FRAME_BYTES = 128 * 1024

export interface RoomSnapshot {
  title: string
  content: string
  revision: number
  settings: PrompterSettings
  isPlaying: boolean
  progress: number
  activeBlockIndex: number
  remainingSeconds: number
  updatedAt: number
}

export interface RoomPeers {
  displays: number
  controllers: number
}

export type ClientMessage =
  | { type: 'script:sync'; title: string; content: string; revision: number }
  | { type: 'settings:patch'; patch: Partial<PrompterSettings> }
  | { type: 'playback:set'; isPlaying: boolean; countdown?: boolean }
  | { type: 'playback:seek'; progress: number }
  | { type: 'playback:nudge'; deltaLines: number }
  | { type: 'playback:jumpSection'; blockIndex: number }
  | { type: 'playback:restart' }
  | { type: 'display:telemetry'; progress: number; activeBlockIndex: number; remainingSeconds: number; isPlaying: boolean }

export type ServerMessage =
  | { type: 'room:state'; state: RoomSnapshot; peers: RoomPeers }
  | { type: 'room:peers'; peers: RoomPeers }
  | { type: 'event'; message: ClientMessage }
  | { type: 'error'; code: string; message: string }

export function isRoomRole(value: unknown): value is RoomRole {
  return value === 'display' || value === 'controller'
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const integer = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min
const progress = (value: unknown): value is number => finite(value) && value >= 0 && value <= 1

function validSettingsPatch(value: unknown): value is Partial<PrompterSettings> {
  if (!record(value)) return false
  const normalized = normalizeSettings(value)
  return Object.entries(value).every(([key, field]) =>
    Object.hasOwn(DEFAULT_SETTINGS, key) && normalized[key as keyof PrompterSettings] === field,
  )
}

// In Unicode mode valid surrogate pairs are a single code point and do not match.
// Reject lone surrogates so text round-trips unchanged through UTF-8 SQLite storage.
const loneSurrogate = /[\uD800-\uDFFF]/u
function validScript(value: Record<string, unknown>) {
  return typeof value.title === 'string' && !loneSurrogate.test(value.title) &&
    typeof value.content === 'string' && !loneSurrogate.test(value.content) && integer(value.revision, 0)
}

function validTelemetry(value: Record<string, unknown>) {
  return progress(value.progress) && integer(value.activeBlockIndex, -1) &&
    finite(value.remainingSeconds) && value.remainingSeconds >= 0 && typeof value.isPlaying === 'boolean'
}

export function isClientMessage(value: unknown): value is ClientMessage {
  if (!record(value)) return false
  // Reject unrecognized fields rather than forwarding arbitrary JSON to peers.
  const fields = (...keys: string[]) => Object.keys(value).every((key) => key === 'type' || keys.includes(key))
  switch (value.type) {
    case 'script:sync':
      return fields('title', 'content', 'revision') && validScript(value)
    case 'settings:patch':
      return fields('patch') && validSettingsPatch(value.patch)
    case 'playback:set':
      return fields('isPlaying', 'countdown') && typeof value.isPlaying === 'boolean' &&
        (value.countdown === undefined || typeof value.countdown === 'boolean')
    case 'playback:seek':
      return fields('progress') && progress(value.progress)
    case 'playback:nudge':
      return fields('deltaLines') && integer(value.deltaLines, -Number.MAX_SAFE_INTEGER)
    case 'playback:jumpSection':
      return fields('blockIndex') && integer(value.blockIndex, 0)
    case 'playback:restart':
      return fields()
    case 'display:telemetry':
      return fields('progress', 'activeBlockIndex', 'remainingSeconds', 'isPlaying') && validTelemetry(value)
    default:
      return false
  }
}

const encoder = new TextEncoder()
export function exceedsFrameSize(frame: string, byteLimit = MAX_FRAME_BYTES): boolean {
  return frame.length > byteLimit || encoder.encode(frame).byteLength > byteLimit
}

function parseJson(frame: string): unknown {
  try { return JSON.parse(frame) as unknown } catch { return null }
}

export function parseClientFrame(frame: string | ArrayBuffer):
  | { ok: true; message: ClientMessage }
  | { ok: false; code: 'invalid-message' | 'frame-too-large' } {
  if (typeof frame !== 'string') {
    return { ok: false, code: frame.byteLength > MAX_FRAME_BYTES ? 'frame-too-large' : 'invalid-message' }
  }
  if (exceedsFrameSize(frame)) return { ok: false, code: 'frame-too-large' }
  const message = parseJson(frame)
  return isClientMessage(message) ? { ok: true, message } : { ok: false, code: 'invalid-message' }
}

function validPeers(value: unknown): value is RoomPeers {
  return record(value) && integer(value.displays, 0) && integer(value.controllers, 0) &&
    value.displays + value.controllers <= MAX_ROOM_SOCKETS
}

export function parseServerMessage(frame: unknown): ServerMessage | null {
  // State/event frames wrap a potentially max-size client script in a small envelope.
  if (typeof frame !== 'string' || exceedsFrameSize(frame, MAX_FRAME_BYTES + 1024)) return null
  const message = parseJson(frame)
  if (!record(message)) return null
  switch (message.type) {
    case 'room:state': {
      const { state, peers } = message
      if (!record(state) || !validScript(state) || !validTelemetry(state) ||
          !integer(state.updatedAt, 0) || !validSettingsPatch(state.settings) ||
          Object.keys(state.settings).length !== Object.keys(DEFAULT_SETTINGS).length || !validPeers(peers)) return null
      return message as unknown as ServerMessage
    }
    case 'room:peers':
      return validPeers(message.peers) ? { type: 'room:peers', peers: message.peers } : null
    case 'event':
      return isClientMessage(message.message) ? { type: 'event', message: message.message } : null
    case 'error':
      return typeof message.code === 'string' && typeof message.message === 'string'
        ? { type: 'error', code: message.code, message: message.message } : null
    default:
      return null
  }
}
