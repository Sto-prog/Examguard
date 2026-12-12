import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Loader2, Mic, MicOff, Volume2 } from 'lucide-react';
import { Room, RoomEvent, Track, createLocalAudioTrack, createLocalVideoTrack, type Participant } from 'livekit-client';
import StudentVideoGrid from './StudentVideoGrid';
import LecturerControls from './LecturerControls';

function participantRole(participant: Participant): string | undefined {
  try {
    const metadata = JSON.parse(participant.metadata || '{}') as { role?: string };
    return metadata.role?.toLowerCase();
  } catch { return undefined; }
}

interface ExamRoomProps {
  url: string;
  token: string;
  examId?: string;
  publishCamera: boolean;
  publishMicrophone: boolean;
  showGrid?: boolean;
  participantRole?: 'lecturer' | 'student';
  selectedIdentity?: string;
  onSelectParticipant?: (identity: string) => void;
  onRoomReady?: (room: Room) => void;
  videoStream?: MediaStream | null;
}

export default function ExamRoom({
  url,
  token,
  publishCamera,
  publishMicrophone,
  videoStream,
  showGrid = false,
  participantRole: localRole = 'student',
  selectedIdentity,
  onSelectParticipant,
  onRoomReady,
}: ExamRoomProps) {
  const [room, setRoom] = useState<Room | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [error, setError] = useState('');
  const [mediaWarning, setMediaWarning] = useState('');
  const [audioNeedsGesture, setAudioNeedsGesture] = useState(false);
  const [trackRevision, setTrackRevision] = useState(0);
  const studentAudioRef = useRef<Awaited<ReturnType<typeof createLocalAudioTrack>> | null>(null);
  // Keep remote audio elements in a component ref so the user-gesture button
  // can resume playback outside the room-connection effect.
  const audioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const onRoomReadyRef = useRef(onRoomReady);
  onRoomReadyRef.current = onRoomReady;

  useEffect(() => {
    let active = true;
    let roomConnected = false;
    let sharedStudentVideoTrack: MediaStreamTrack | null = null;
    const client = new Room({ adaptiveStream: true, dynacast: true });
    const audioElements = audioElementsRef.current;

    const updateStudentSubscriptionPermissions = () => {
      // Students publish their camera only to lecturer participants in this exam.
      // The lecturer subscribes to student tracks on its own client connection.
      if (localRole !== 'student') return;
      const lecturerPermissions = Array.from(client.remoteParticipants.values())
        .filter((participant) => participantRole(participant) === 'lecturer')
        .map((participant) => ({ participantIdentity: participant.identity, allowAll: true }));
      client.localParticipant.setTrackSubscriptionPermissions(false, lecturerPermissions);
    };

    const subscribeToParticipantCameras = (participant: Participant) => {
      if (localRole !== 'lecturer') return;
      for (const publication of participant.trackPublications.values()) {
        if (publication.kind !== Track.Kind.Video || publication.source !== Track.Source.Camera || publication.isSubscribed) continue;
        if (!('setSubscribed' in publication) || typeof publication.setSubscribed !== 'function') continue;
        // RemoteTrackPublication.setSubscribed() is synchronous (void) in
        // livekit-client v2. Calling .catch() here prevents subscriptions.
        try {
          publication.setSubscribed(true);
          console.info(`ExamGuard: requested student camera subscription for ${participant.identity} (${publication.trackSid}).`);
        } catch (subscriptionError) {
          console.warn(`Unable to subscribe to ${participant.identity}'s camera:`, subscriptionError);
          setMediaWarning(`Could not request ${participant.name || participant.identity}'s camera. Check the LiveKit room permissions.`);
        }
      }
    };

    const refreshParticipants = () => {
      if (active) {
        setParticipants([client.localParticipant, ...Array.from(client.remoteParticipants.values())]);
        setTrackRevision((revision) => revision + 1);
      }
      updateStudentSubscriptionPermissions();
    };

    client.on(RoomEvent.ParticipantConnected, (participant) => {
      subscribeToParticipantCameras(participant);
      refreshParticipants();
    });
    client.on(RoomEvent.ConnectionStateChanged, (connectionState) => {
      if (!active) return;
      if (String(connectionState) === 'disconnected') {
        setStatus('error');
        setError('The live room connection was interrupted. Check the network and LiveKit server address.');
      }
    });
    client.on(RoomEvent.TrackSubscriptionFailed, (trackSid, participant) => {
      if (!active || localRole !== 'lecturer') return;
      const participantName = participant?.name || participant?.identity || 'a student';
      setMediaWarning(`LiveKit could not receive ${participantName}'s camera (track ${trackSid}). Confirm the student camera is published, both devices trust the HTTPS certificate, and TCP 7881 / UDP 50000–50100 are reachable.`);
    });
    client.on(RoomEvent.ParticipantMetadataChanged, refreshParticipants);
    client.on(RoomEvent.ParticipantDisconnected, refreshParticipants);
    client.on(RoomEvent.TrackPublished, (_publication, participant) => {
      subscribeToParticipantCameras(participant);
      refreshParticipants();
    });
    client.on(RoomEvent.TrackUnpublished, refreshParticipants);
    client.on(RoomEvent.TrackMuted, refreshParticipants);
    client.on(RoomEvent.TrackUnmuted, refreshParticipants);
    client.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      refreshParticipants();
      if (track.kind === Track.Kind.Video && localRole === 'lecturer') {
        console.info(`ExamGuard: receiving camera from ${participant.name || participant.identity} (${publication.trackSid}).`);
        setMediaWarning('');
      }
      if (track.kind === Track.Kind.Audio) {
        const element = track.attach() as HTMLAudioElement;
        element.autoplay = true;
        element.setAttribute('playsinline', 'true');
        element.volume = 1;
        element.style.position = 'fixed';
        element.style.width = '1px';
        element.style.height = '1px';
        element.style.opacity = '0';
        element.style.pointerEvents = 'none';
        document.body.appendChild(element);
        audioElements.set(`${participant.identity}:${publication.trackSid}`, element);
        void element.play().then(() => setAudioNeedsGesture(false)).catch((playError: unknown) => {
          console.info('ExamGuard: browser requires a user gesture before playing room audio.', playError);
          setAudioNeedsGesture(true);
        });
      }
    });
    client.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
      refreshParticipants();
      if (track.kind === Track.Kind.Audio) {
        const key = `${participant.identity}:${publication.trackSid}`;
        const element = audioElements.get(key);
        if (element) {
          track.detach(element);
          element.remove();
          audioElements.delete(key);
        }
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
      } catch (commandError) {
        console.error('Unable to apply invigilator audio command:', commandError);
      }
    });

    const connectAndPublish = async () => {
      try {
        await client.connect(url, token, { autoSubscribe: true, maxRetries: 3, peerConnectionTimeout: 30000, websocketTimeout: 30000 });
        roomConnected = true;
        if (!active) {
          await client.disconnect();
          return;
        }

        setRoom(client);
        setStatus('connected');
        refreshParticipants();
        if (localRole === 'lecturer') {
          for (const participant of client.remoteParticipants.values()) subscribeToParticipantCameras(participant);
        }
        onRoomReadyRef.current?.(client);

        if ((publishCamera || publishMicrophone) && (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)) {
          setMediaWarning('Camera and microphone access requires HTTPS or localhost. The room is connected, but media cannot be published from this address.');
          return;
        }

        if (publishCamera) {
          if (localRole === 'student') {
            sharedStudentVideoTrack = videoStream?.getVideoTracks().find(
              (track) => track.readyState === 'live' && track.enabled,
            ) ?? null;
            if (!sharedStudentVideoTrack) {
              throw new Error('The student examination camera stream is unavailable. Check camera permission and keep the examination camera active.');
            }
            await client.localParticipant.publishTrack(sharedStudentVideoTrack, {
              source: Track.Source.Camera,
              name: 'exam-camera',
              simulcast: true,
            });
            console.info('ExamGuard: student examination camera published to LiveKit.', client.name, client.localParticipant.identity);
          } else {
            const videoTrack = await createLocalVideoTrack({
              resolution: { width: 640, height: 480, frameRate: 24 },
            });
            if (!active) {
              videoTrack.stop();
              return;
            }
            await client.localParticipant.publishTrack(videoTrack, { source: Track.Source.Camera });
          }
          setMediaWarning('');
          refreshParticipants();
        }

        if (publishMicrophone) {
          const audioTrack = await createLocalAudioTrack();
          if (!active) {
            audioTrack.stop();
            return;
          }
          await client.localParticipant.publishTrack(audioTrack, { source: Track.Source.Microphone });
        }
      } catch (connectError) {
        if (!active) return;
        const message = connectError instanceof Error ? connectError.message : 'Unable to connect to the live examination room.';
        if (roomConnected) {
          setMediaWarning(message);
          setStatus('connected');
        } else {
          setError(message);
          setStatus('error');
        }
      }
    };

    void connectAndPublish();

    return () => {
      active = false;
      if (studentAudioRef.current) {
        studentAudioRef.current.stop();
        studentAudioRef.current = null;
      }
      for (const element of audioElements.values()) element.remove();
      audioElements.clear();

      // This track belongs to useProctoring/CameraFeed. Unpublish without
      // stopping it so TensorFlow can continue reading the same camera stream.
      const disconnect = async () => {
        if (sharedStudentVideoTrack) {
          try { await client.localParticipant.unpublishTrack(sharedStudentVideoTrack, false); }
          catch (unpublishError) { console.warn('Unable to unpublish shared student camera track:', unpublishError); }
        }
        await client.disconnect();
      };
      void disconnect();
    };
  }, [url, token, publishCamera, publishMicrophone, localRole, videoStream]);

  const students = participants.filter(
    (participant) => participant.identity !== room?.localParticipant.identity && participantRole(participant) !== 'lecturer',
  );
  const studentOptions = students.map((participant) => ({ identity: participant.identity, name: participant.name || participant.identity }));
  const camerasPublished = students.filter((participant) => Array.from(participant.trackPublications.values()).some((publication) => publication.kind === Track.Kind.Video && !publication.isMuted)).length;
  const camerasReceiving = students.filter((participant) => Array.from(participant.trackPublications.values()).some((publication) => publication.kind === Track.Kind.Video && publication.isSubscribed && Boolean(publication.track))).length;

  return <section className="live-room-card">
    <div className="live-room-heading">
      <div>
        <span className={`live-dot ${status === 'connected' ? '' : 'live-dot-muted'}`} />
        <strong>{status === 'connected' ? 'Virtual room connected' : status === 'error' ? 'Virtual room unavailable' : 'Connecting to virtual room'}</strong>
      </div>
      <span>{participants.length} participant(s)</span>
    </div>
    {status === 'connecting' && <div className="room-status"><Loader2 className="spin" size={20} />Connecting to the examination room…</div>}
    {status === 'error' && <div className="room-status room-error"><CameraOff size={20} />{error || 'Unable to connect to the live room.'}</div>}
    {status === 'connected' && mediaWarning && <div className="room-status room-error"><CameraOff size={18} />{mediaWarning}</div>}
    {status === 'connected' && showGrid && room && <>
      <div className="live-media-summary" role="status">
        <span><i className="live-media-indicator" /> {camerasReceiving} camera(s) streaming</span>
        <span>{camerasPublished} camera(s) published by {students.length} student(s)</span>
      </div>
      <StudentVideoGrid participants={students} selectedIdentity={selectedIdentity} onSelect={onSelectParticipant} trackRevision={trackRevision} />
      <LecturerControls room={room} students={studentOptions} initialSelectedIdentity={selectedIdentity} />
    </>}
    {status === 'connected' && !showGrid && <div className="room-status student-live-room-status"><Camera size={18} />Live examination room connected. Your camera is shared with the invigilator. {publishMicrophone ? <Mic size={15} /> : <MicOff size={15} />}{audioNeedsGesture && <button type="button" className="secondary-button enable-room-audio" onClick={() => { void Promise.all(Array.from(audioElementsRef.current.values()).map((element) => element.play().catch(() => undefined))).then(() => setAudioNeedsGesture(false)); }}><Volume2 size={15} />Enable lecturer audio</button>}</div>}
  </section>;
}
