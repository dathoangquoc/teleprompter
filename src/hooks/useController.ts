import { useEffect, useState } from 'react';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../../shared/protocol';
import { normalizeSettings } from '../../shared/types';
import { sameScript, type ScriptText, type VersionedScript } from '../lib/controllerDraft';
import { useRoomSync } from './useRoomSync';

export function useController(code: string) {
  const [room, setRoom] = useState<RoomSnapshot>();
  const [displays, setDisplays] = useState(0);
  const [draft, setDraft] = useState<ScriptText | null>(null);
  const [pending, setPending] = useState<VersionedScript | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');

  function receive(message: ServerMessage) {
    switch (message.type) {
      case 'room:state':
        setRoom(message.state);
        setDisplays(message.peers.displays);
        setDraft(local => local && !sameScript(local, message.state) ? local : null);
        setPending(null);
        break;
      case 'room:peers':
        setDisplays(message.peers.displays);
        break;
      case 'error':
        setError(message.message);
        if (pending) { setPending(null); setBlocked(true); }
        break;
      case 'event': {
        const event = message.message;
        setRoom(current => {
          if (!current) return current;
          switch (event.type) {
            case 'script:sync': return { ...current, title: event.title, content: event.content, revision: event.revision };
            case 'settings:patch': return { ...current, settings: normalizeSettings({ ...current.settings, ...event.patch }) };
            case 'display:telemetry': return {
              ...current, progress: event.progress, isPlaying: event.isPlaying,
              activeBlockIndex: event.activeBlockIndex, remainingSeconds: event.remainingSeconds,
            };
            case 'playback:set': return { ...current, isPlaying: event.isPlaying };
            case 'playback:restart': return { ...current, isPlaying: false, progress: 0, activeBlockIndex: 0 };
            case 'playback:seek': return { ...current, progress: event.progress };
            case 'playback:jumpSection': return { ...current, activeBlockIndex: event.blockIndex };
            default: return current;
          }
        });
        if (event.type === 'script:sync') {
          setDraft(local => local && !sameScript(local, event) ? local : null);
          setPending(sent => sent && sent.revision > event.revision ? sent : null);
        }
      }
    }
  }
  const { send, status } = useRoomSync(code, 'controller', receive);
  const ready = status === 'connected' && !!room;
  const revision = room?.revision;
  useEffect(() => {
    if (!ready || !draft || pending || blocked || revision === undefined) return;
    const timer = window.setTimeout(() => {
      const update = { ...draft, revision: revision + 1 };
      if (new TextEncoder().encode(JSON.stringify({ type: 'script:sync', ...update })).byteLength > 128 * 1024) {
        setError('This script is too large to send. Shorten it and try again.');
        setBlocked(true);
      } else if (send({ type: 'script:sync', ...update })) {
        setPending(update);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [ready, draft, pending, blocked, revision, send]);

  function command(message: ClientMessage) {
    if (!ready || !send(message)) return;
    setError('');
    setRoom(current => {
      if (!current) return current;
      if (message.type === 'settings:patch') return { ...current, settings: normalizeSettings({ ...current.settings, ...message.patch }) };
      if (message.type === 'playback:set') return { ...current, isPlaying: message.isPlaying };
      if (message.type === 'playback:restart') return { ...current, isPlaying: false, progress: 0, activeBlockIndex: 0 };
      if (message.type === 'playback:jumpSection') return { ...current, activeBlockIndex: message.blockIndex };
      return current;
    });
  }
  return {
    room, displays, ready, status, draft, pending: !!pending, blocked, error, command,
    edit(next: ScriptText) { setDraft(next); setBlocked(false); setError(''); },
    retry() { setBlocked(false); setError(''); },
    discard() { setDraft(null); setBlocked(false); setError(''); },
  };
}
