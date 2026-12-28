import { useEffect, useRef, useState } from 'react';

interface Props {
  room: { roomCode: string; controlUrl: string } | null;
  connectionStatus: string;
  error: string;
  onClose: () => void;
  onRetry: () => void;
  onDisconnect: () => void;
}

export default function PairModal({ room, connectionStatus, error, onClose, onRetry, onDisconnect }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [qrState, setQrState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [copyStatus, setCopyStatus] = useState('');
  const url = room?.controlUrl;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (!url) return;
    let active = true;
    setQrState('loading');
    void import('qrcode')
      .then(async ({ toCanvas }) => {
        if (!active || !canvasRef.current) return;
        await toCanvas(canvasRef.current, url, { width: 200, margin: 4 });
        if (active) setQrState('ready');
      })
      .catch(() => { if (active) setQrState('unavailable'); });
    return () => { active = false; };
  }, [url]);

  const close = () => {
    dialogRef.current?.close();
    onClose();
  };

  return (
    <dialog ref={dialogRef} className="prompter-dialog prompter-pair" aria-labelledby="prompter-pair-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <header>
        <div>
          <span className="prompter-kicker" aria-hidden="true">Remote setup</span>
          <h2 id="prompter-pair-title">Pair a remote</h2>
        </div>
        <button type="button" autoFocus onClick={close}>Close</button>
      </header>
      {room && url && <>
        <p>On your second device, scan the QR code or enter the room code in Remote Control.</p>
        <div className="prompter-pair-panel">
          <div className="prompter-room-code">
            <span className="prompter-kicker">Room code</span>
            <code>{room.roomCode}</code>
            <a href="/control">Remote Control</a>
          </div>
          <canvas ref={canvasRef} width={200} height={200} hidden={qrState !== 'ready'} role="img" aria-label="QR code to open this room’s remote control" />
        </div>
        {qrState === 'unavailable' && <p>QR code unavailable. Use the room code or link instead.</p>}
        <div className="prompter-pair-actions">
          <a href={url} className="prompter-primary" target="_blank" rel="noopener noreferrer">Open remote</a>
          <button type="button" onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopyStatus('Link copied.');
            } catch {
              setCopyStatus('Could not copy the link. Use Open remote or the room code.');
            }
          }}>Copy link</button>
          <button type="button" onClick={() => { dialogRef.current?.close(); onDisconnect(); }}>Disconnect display</button>
        </div>
        <p className="prompter-pair-note">Anyone with this code or link can view and edit this paired script.</p>
        <p className="prompter-pair-status" role="status">{connectionStatus}{copyStatus && ` · ${copyStatus}`}</p>
      </>}
      {!room && !error && <p role="status">Creating a room…</p>}
      {error && <p role="alert">{error}</p>}
      {!room && error && <button type="button" onClick={onRetry}>Try again</button>}
    </dialog>
  );
}
