import { isRoomRole, ROOM_CODE_PATTERN } from '../shared/protocol'
export { PrompterRoom } from './prompterRoom'

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function newRoomCode(): string {
  // 32 symbols divide 256 evenly, so selecting by remainder introduces no bias.
  return Array.from(crypto.getRandomValues(new Uint8Array(5)),
    (byte) => ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length]).join('')
}

const privateHeaders = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

function error(status: number, message: string, headers = {}) {
  return Response.json({ error: message }, { status, headers: { ...privateHeaders, ...headers } })
}

async function fetchRoom(request: Request, url: URL, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin')
  const crossOrigin = (origin !== null && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site'
  if (url.pathname === '/api/rooms') {
    if (request.method !== 'POST') return error(405, 'Use POST to create a room.', { Allow: 'POST' })
    if (crossOrigin) return error(403, 'Room requests must be same-origin.')

    for (let attempt = 0; attempt < 6; attempt++) {
      const roomCode = newRoomCode()
      // Each code is a short, shared bearer; it is not a per-device credential.
      const response = await env.PROMPTER_ROOM.getByName(roomCode).fetch(new URL('/reserve', url), { method: 'POST' })
      if (response.status === 409) continue
      if (response.status === 201) {
        return Response.json({ roomCode, controlUrl: new URL(`/control/${roomCode}`, url).href },
          { status: 201, headers: privateHeaders })
      }
      break
    }
    return error(503, 'Could not create a room. Try again.')
  }

  const match = /^\/ws\/room\/([^/]+)$/.exec(url.pathname)
  if (!match) return error(404, 'Route not found.')
  if (request.method !== 'GET') return error(405, 'Use GET to connect to a room.', { Allow: 'GET' })
  const code = match[1]!
  const roles = url.searchParams.getAll('role')
  if (!ROOM_CODE_PATTERN.test(code) || roles.length !== 1 || !isRoomRole(roles[0])) {
    return error(400, 'Invalid room code or role.')
  }
  if (origin === null || crossOrigin) return error(403, 'Room connections must be same-origin.')
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return error(426, 'WebSocket upgrade required.')

  const response = await env.PROMPTER_ROOM.getByName(code).fetch(request)
  // A 101 carries the WebSocket; never wrap or clone it as an ordinary response.
  return response.status === 101 ? response : error(response.status, response.status === 404 ? 'Room not found or expired.' : 'Could not join the room.')
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (/^\/(api|ws)(\/|$)/.test(url.pathname)) {
      try { return await fetchRoom(request, url, env) }
      catch { return error(503, 'Room service unavailable. Try again.') }
    }
    const response = await env.ASSETS.fetch(request)
    if (/^\/(control|prompter)(\/|$)/.test(url.pathname)) {
      const result = new Response(response.body, response)
      for (const [key, value] of Object.entries(privateHeaders)) result.headers.set(key, value)
      return result
    }
    // Revalidate HTML app shells; preserve the asset service's hashed-file caching.
    if (response.headers.get('Content-Type')?.startsWith('text/html')) {
      const result = new Response(response.body, response)
      result.headers.set('Cache-Control', 'no-cache')
      return result
    }
    return response
  },
} satisfies ExportedHandler<Env>
