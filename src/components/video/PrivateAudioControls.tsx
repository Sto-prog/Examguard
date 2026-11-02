import { useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import type { Room } from 'livekit-client';

export default function PrivateAudioControls({ room, identity }: { room: Room | null; identity: string }) {
  const [enabled, setEnabled] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function change(value: boolean) {
    if (!room) { setError('The live room is not connected.'); return; }
    setBusy(true); setError('');
    try {
      const payload = new TextEncoder().encode(JSON.stringify({ type: value ? 'MIC_ON' : 'MIC_OFF' }));
      await room.localParticipant.publishData(payload, { reliable: true, destinationIdentities: [identity], topic: 'examguard-control' });
      setEnabled(value);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="individual-audio"><span>Student microphone · {enabled ? 'enabled for lecturer monitoring' : 'disabled'}</span><button className="small-button" disabled={busy || !room} onClick={() => void change(!enabled)}>{enabled ? <><MicOff size={14} />Disable microphone</> : <><Mic size={14} />Allow microphone</>}</button>{error && <small className="form-error">{error}</small>}</div>;
}
