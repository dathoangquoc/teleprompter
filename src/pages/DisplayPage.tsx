import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { exceedsFrameSize, type ClientMessage, type ServerMessage } from '../../shared/protocol';
import { parseScript } from '../../shared/scriptParser';
import { normalizeSettings, type PrompterSettings, type ScriptDocument } from '../../shared/types';
import CountdownOverlay from '../components/CountdownOverlay';
import IosInstallTip from '../components/IosInstallTip';
import PairModal from '../components/PairModal';
import PrompterCanvas from '../components/PrompterCanvas';
import PrompterHud from '../components/PrompterHud';
import '../components/display.css';
import { useKeyboardControls } from '../hooks/useKeyboardControls';
import { usePrompterEngine, type PrompterTelemetry } from '../hooks/usePrompterEngine';
import { useRoomSync } from '../hooks/useRoomSync';
import { createRoom } from '../lib/roomClient';
import { getScript, loadSettings, saveSettings } from '../lib/storage';
import { useScreenWakeLock } from '../lib/wakeLock';

type Room = Awaited<ReturnType<typeof createRoom>>;

export default function DisplayPage({ scriptId }: { scriptId: string }) {
  return <DisplaySession key={scriptId} scriptId={scriptId} />;
}

function DisplaySession({ scriptId }: { scriptId: string }) {
  const [local] = useState<ScriptDocument | undefined>(() => getScript(scriptId));
  if (!local) return <main className="prompter-display prompter-missing"><h1>Script not found</h1><p>This script isn’t saved on this device.</p><a href="/">Back to the library</a></main>;
  return <Display initial={local} />;
}

function Display({ initial }: { initial: ScriptDocument }) {
  const [script, setScript] = useState({ title: initial.title, content: initial.content, revision: 0 });
  const scriptRef = useRef(script);
  const [settings, setSettings] = useState(loadSettings);
  const settingsRef = useRef(settings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [controllers, setControllers] = useState(0);
  const [pairError, setPairError] = useState('');
  const creating = useRef(false);
  const roomCanSend = useRef(false);
  const roomHasScript = useRef(false);
  const pending = useRef<Array<() => void>>([]);
  const [, updateCommands] = useState(0);
  const receive = useRef<(message: ServerMessage) => void>(() => {});
  const receiveMessage = useCallback((message: ServerMessage) => receive.current(message), []);
  const { send, status } = useRoomSync(room?.roomCode ?? null, 'display', receiveMessage);

  const report = useCallback((telemetry: PrompterTelemetry) => {
    if (roomCanSend.current && !pending.current.length) send({ type: 'display:telemetry', ...telemetry });
  }, [send]);
  const parsed = useMemo(() => parseScript(script.content), [script.content]);
  const { engine, playback, viewportRef, scrollRef, textRef } = usePrompterEngine(parsed, settings, report);
  useScreenWakeLock();

  useLayoutEffect(() => {
    if (status !== 'connected') roomCanSend.current = false;
  }, [status]);

  const updateSettings = (patch: Partial<PrompterSettings>) => {
    const next = normalizeSettings({ ...settingsRef.current, ...patch });
    settingsRef.current = next;
    setSettings(next);
    saveSettings(next);
    return next;
  };
  const updateScript = (next: typeof script) => {
    scriptRef.current = next;
    setScript(next);
  };
  const enqueue = (action: () => void) => {
    pending.current.push(action);
    updateCommands((version) => version + 1);
  };

  useLayoutEffect(() => {
    receive.current = (incoming) => {
      switch (incoming.type) {
        case 'room:state': {
          const { state, peers } = incoming;
          setControllers(peers.controllers);
          roomCanSend.current = false;
          // A fresh snapshot supersedes commands queued against the old connection/geometry.
          pending.current = [];
          if (!roomHasScript.current && state.revision === 0 && !state.title && !state.content) {
            enqueue(() => {
              const seed = { type: 'script:sync', ...scriptRef.current, revision: 1 } as const;
              if (exceedsFrameSize(JSON.stringify(seed))) {
                setPairError('This script is too large to share. Split it into smaller scripts before pairing.');
                return;
              }
              if (!send(seed)) return;
              send({ type: 'settings:patch', patch: settingsRef.current });
              roomCanSend.current = true;
              if (engine.wantsPlayback()) send({ type: 'playback:set', isPlaying: true });
              const progress = engine.telemetry().progress;
              if (progress > 0) send({ type: 'playback:seek', progress });
              engine.report();
            });
            break;
          }
          roomHasScript.current = true;
          updateScript({ title: state.title, content: state.content, revision: state.revision });
          updateSettings(state.settings);
          enqueue(() => {
            engine.setPlaying(false, false, true);
            engine.seek(state.progress);
            // The protocol stores intent, not a running countdown clock.
            if (state.isPlaying && state.progress < 1) engine.setPlaying(true);
            roomCanSend.current = true;
            engine.report();
          });
          break;
        }
        case 'room:peers': setControllers(incoming.peers.controllers); break;
        case 'error':
          if (incoming.code !== 'stale-revision') setPairError(incoming.message);
          break;
        case 'event': {
          const message = incoming.message;
          switch (message.type) {
            case 'script:sync':
              roomHasScript.current = true;
              if (message.revision > scriptRef.current.revision) {
                updateScript({ title: message.title, content: message.content, revision: message.revision });
              }
              break;
            case 'settings:patch': updateSettings(message.patch); break;
            case 'playback:set': enqueue(() => engine.setPlaying(message.isPlaying, message.countdown ?? false)); break;
            case 'playback:seek': enqueue(() => engine.seek(message.progress)); break;
            case 'playback:nudge': enqueue(() => engine.nudge(message.deltaLines)); break;
            case 'playback:jumpSection': enqueue(() => engine.jump(message.blockIndex)); break;
            case 'playback:restart': enqueue(engine.restart); break;
            case 'display:telemetry': break;
          }
          break;
        }
      }
    };
  });

  useLayoutEffect(() => {
    // Engine measurement runs first so snapshot seeks and section jumps use the new script/settings.
    const commands = pending.current.splice(0);
    for (const run of commands) run();
  });

  const sendLocal = (message: ClientMessage) => {
    if (roomCanSend.current) send(message);
  };
  const patch = (value: Partial<PrompterSettings>) => {
    const next = updateSettings(value);
    // Send only the fields this control changed, with local clamping applied.
    const normalized = Object.fromEntries(Object.keys(value).map((key) => [key, next[key as keyof PrompterSettings]]));
    sendLocal({ type: 'settings:patch', patch: normalized });
  };
  const toggle = () => {
    if (!parsed.blocks.length) return;
    const isPlaying = !engine.wantsPlayback();
    sendLocal({ type: 'playback:set', isPlaying, countdown: isPlaying });
    engine.setPlaying(isPlaying, true);
  };
  const retake = () => {
    engine.nudge(-1);
  };
  const restart = () => {
    sendLocal({ type: 'playback:restart' });
    engine.restart();
  };
  useKeyboardControls({ toggle, retake, restart,
    changeSpeed: (delta) => patch({ speedWpm: settingsRef.current.speedWpm + delta }),
    mirror: () => patch({ mirrorX: !settingsRef.current.mirrorX }),
  }, !settingsOpen && !pairOpen);

  const openPair = async () => {
    setPairOpen(true);
    if (room || creating.current) return;
    creating.current = true;
    setPairError('');
    try {
      setRoom(await createRoom());
    } catch {
      setPairError('Could not create a room. Check your connection and try again.');
    } finally {
      creating.current = false;
    }
  };
  const disconnect = () => {
    roomCanSend.current = false;
    roomHasScript.current = false;
    pending.current = [];
    updateScript({ ...scriptRef.current, revision: 0 });
    setControllers(0);
    setPairError('');
    setRoom(null);
    setPairOpen(false);
  };
  const connectionStatus = status === 'connected' ? (controllers === 0 ? 'Waiting for a remote' : `${controllers} remote${controllers === 1 ? '' : 's'} connected`)
    : status === 'disconnected' ? 'Disconnected' : status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…';

  return (
    <main className="prompter-display" data-theme={settings.theme}>
      <PrompterCanvas script={parsed} settings={settings} engine={engine} viewportRef={viewportRef} scrollRef={scrollRef} textRef={textRef} onToggle={toggle} />
      <CountdownOverlay seconds={playback.countdown} />
      <div className="prompter-install-tip" hidden={playback.isPlaying || playback.countdown > 0}><IosInstallTip /></div>
      <PrompterHud title={script.title || 'Untitled script'} settings={settings} isPlaying={playback.isPlaying}
        wantsPlayback={playback.isPlaying || playback.countdown > 0} hasScriptText={parsed.blocks.length > 0}
        connectionLabel={room ? (status === 'connected' && controllers > 0 ? 'Remote paired' : 'Pairing') : ''}
        settingsOpen={settingsOpen} onSettingsOpen={setSettingsOpen} onToggle={toggle} onRetake={retake}
        onRestart={restart} onPair={openPair} onPatch={patch} />
      {pairOpen && <PairModal room={room} connectionStatus={connectionStatus} error={pairError} onClose={() => setPairOpen(false)} onRetry={openPair} onDisconnect={disconnect} />}
    </main>
  );
}
