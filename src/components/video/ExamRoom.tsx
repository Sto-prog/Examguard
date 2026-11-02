import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, LoaderCircle, Mic, MicOff } from 'lucide-react';
import { Room, RoomEvent, Track, createLocalAudioTrack, createLocalVideoTrack, type Participant } from 'livekit-client';
import StudentVideoGrid from './StudentVideoGrid';
import LecturerControls from './LecturerControls';

function participantRole(participant: Participant): string | undefined {
  try { return JSON.parse(participant.metadata || '{}').role as string | undefined; } catch { return undefined; }
}

export default function ExamRoom({ url, token, publishCamera, publishMicrophone, showGrid = false, participantRole: localRole = 'student', selectedIdentity, onSelectParticipant, onRoomReady }: {
  url: string; token: string; examId?: string; publishCamera: boolean; publishMicrophone: boolean; showGrid?: boolean;
  participantRole?: 'lecturer' | 'student'; selectedIdentity?: string; onSelectParticipant?: (identity: string) => void; onRoomReady?: (room: Room) => void;
}) {
  const [room, setRoom] = useState<Room | null>(null); const [participants, setParticipants] = useState<Participant[]>([]);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting'); const [error, setError] = useState('');
  const studentAudioRef = useRef<Awaited<ReturnType<typeof createLocalAudioTrack>> | null>(null);
  const onRoomReadyRef = useRef(onRoomReady);
  onRoomReadyRef.current = onRoomReady;
  useEffect(() => {
    let active = true;
    const client = new Room({ adaptiveStream: true, dynacast: true });
    const audioElements = new Map<string, HTMLAudioElement>();
    const updateStudentSubscriptionPermissions = () => {
      if (localRole !== 'student') return;
      const lecturerPermissions = Array.from(client.remoteParticipants.values())
        .filter((participant) => participantRole(participant) === 'lecturer')
        .map((participant) => ({ participantIdentity: participant.identity, allowAll: true }));
      client.localParticipant.setTrackSubscriptionPermissions(false, lecturerPermissions);
    };
    const refreshParticipants = () => {
      if (active) setParticipants([client.localParticipant, ...Array.from(client.remoteParticipants.values())]);
      updateStudentSubscriptionPermissions();
    };
    client.on(RoomEvent.ParticipantConnected, refreshParticipants);
    client.on(RoomEvent.ParticipantDisconnected, refreshParticipants);
    client.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      refreshParticipants();
      if (track.kind === Track.Kind.Audio) {
        const element = track.attach() as HTMLAudioElement;
        element.autoplay = true;
        element.style.display = 'none';
        document.body.appendChild(element);
        audioElements.set(`${participant.identity}:${publication.trackSid}`, element);
      }
    });
    client.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
      refreshParticipants();
      if (track.kind === Track.Kind.Audio) {
        const key = `${participant.identity}:${publication.trackSid}`;
        const element = audioElements.get(key);
        if (element) { track.detach(element); element.remove(); audioElements.delete(key); }
      }
    });
    client.on(RoomEvent.DataReceived, async (payload, sender) => {
      if (localRole !== 'student' || !sender || participantRole(sender) !== 'lecturer') return;
      try {
        const command = JSON.parse(new TextDecoder().decode(payload)) as { type?: string };
        if (command.type === 'MIC_ON') {
          if (!studentAudioRef.current) {
            studentAudioRef.current = await createLocalAudioTrack();
            await client.localParticipant.publishTrack(studentAudioRef.current);
          }
          await studentAudioRef.current.unmute();
        } else if (command.type === 'MIC_OFF' && studentAudioRef.current) {
          await client.localParticipant.unpublishTrack(studentAudioRef.current);
          studentAudioRef.current.stop();
          studentAudioRef.current = null;
        }
      } catch (commandError) { console.error('Unable to apply invigilator audio command:', commandError); }
    });
    client.connect(url, token).then(async () => {
      if (!active) { await client.disconnect(); return; }
      if (publishCamera) await client.localParticipant.publishTrack(await createLocalVideoTrack());
      if (publishMicrophone) await client.localParticipant.publishTrack(await createLocalAudioTrack());
      setRoom(client); setStatus('connected'); refreshParticipants(); onRoomReadyRef.current?.(client);
    }).catch((e: Error) => { if (active) { setError(e.message); setStatus('error'); } });
    return () => {
      active = false;
      if (studentAudioRef.current) { studentAudioRef.current.stop(); studentAudioRef.current = null; }
      for (const [key, element] of audioElements) { element.remove(); audioElements.delete(key); }
      void client.disconnect();
    };
  }, [url, token, publishCamera, publishMicrophone, localRole]);
  const students = participants.filter((participant) => participant.identity !== room?.localParticipant.identity && participantRole(participant) !== 'lecturer');
  const studentIds = students.map((participant) => participant.identity);
  return <section className="live-room-card"><div className="live-room-heading"><div><span className={`live-dot ${status === 'connected' ? '' : 'live-dot-muted'}`} /><strong>{status === 'connected' ? 'Virtual room connected' : status === 'error' ? 'Virtual room unavailable' : 'Connecting to virtual room'}</strong></div><span>{participants.length} participant(s)</span></div>
    {status === 'connecting' && <div className="room-status"><LoaderCircle className="spin" size={20} />Connecting to the examination room…</div>}
    {status === 'error' && <div className="room-status room-error"><CameraOff size={20} />{error || 'Unable to connect to the live room.'}</div>}
    {status === 'connected' && showGrid && room && <><StudentVideoGrid participants={students} selectedIdentity={selectedIdentity} onSelect={onSelectParticipant} /><LecturerControls room={room} studentIdentities={studentIds} /></>}
    {status === 'connected' && !showGrid && <div className="room-status"><Camera size={18} />Live video room connected. Your webcam is available to the invigilator. {publishMicrophone ? <Mic size={15} /> : <MicOff size={15} />}</div>}
  </section>;
}
