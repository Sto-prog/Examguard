import { useState } from 'react';
import { MicOff, VolumeX } from 'lucide-react';
import type { Room } from 'livekit-client';

async function sendMicCommand(room: Room, identity: string, enabled: boolean) {
  const payload = new TextEncoder().encode(JSON.stringify({ type: enabled ? 'MIC_ON' : 'MIC_OFF' }));
  await room.localParticipant.publishData(payload, { reliable: true, destinationIdentities: [identity], topic: 'examguard-control' });
}

export default function LecturerControls({ room, studentIdentities }: { room: Room; studentIdentities: string[] }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function muteAll() {
    setBusy(true); setError('');
    try { await Promise.all(studentIdentities.map((identity) => sendMicCommand(room, identity, false))); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="control-panel"><div><strong>Student microphone control</strong><small>Student microphones are disabled by default. Enable individual students from their inspection panel.</small></div><div className="control-actions"><button className="secondary-button" disabled={busy || !studentIdentities.length} onClick={() => void muteAll()}><VolumeX size={16} />Mute all students</button></div>{error && <p className="form-error">{error}</p>}<span className="control-note"><MicOff size={14} /> Only the lecturer and the selected student receive the individual student microphone stream.</span></div>;
}
