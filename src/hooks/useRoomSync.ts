import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ClientMessage, RoomRole, ServerMessage } from '../../shared/protocol'
import { connectRoom, type RoomStatus } from '../lib/roomClient'

export function useRoomSync(
  roomCode: string | null,
  role: RoomRole,
  onMessage: (message: ServerMessage) => void,
): { send(message: ClientMessage): boolean; status: RoomStatus } {
  const [connectionState, setConnectionState] = useState<{
    roomCode: string; role: RoomRole; status: RoomStatus
  } | null>(null)
  const connection = useRef<ReturnType<typeof connectRoom> | null>(null)
  // Read the latest committed listener without reconnecting when it changes.
  // https://react.dev/reference/react/useEffectEvent
  const receive = useEffectEvent((message: ServerMessage) => onMessage(message))

  useEffect(() => {
    if (roomCode === null) return
    const client = connectRoom(roomCode, role, (message) => receive(message), (status) => {
      setConnectionState({ roomCode, role, status })
    })
    connection.current = client
    return () => {
      connection.current = null
      client.close()
    }
  }, [roomCode, role])

  const send = useCallback((message: ClientMessage) => connection.current?.send(message) ?? false, [])
  const status = roomCode === null ? 'idle' : connectionState?.roomCode === roomCode && connectionState.role === role
    ? connectionState.status : 'connecting'
  return { send, status }
}
