import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Mic, Radio, Square, Users, VolumeX } from 'lucide-react';
import { createLocalAudioTrack, Track, type LocalAudioTrack, type Room } from 'livekit-client';

type StudentOption = { identity: string; name: string };

async function sendMicCommand(room: Room, identity: string, enabled: boolean) {
  const payload = new TextEncoder().encode(JSON.stringify({ type: enabled ? 'MIC_ON' : 'MIC_OFF' }));
  await room.localParticipant.publishData(payload, {
    reliable: true,
    destinationIdentities: [identity],
    topic: 'examguard-control',
  });
}

/** Lecturer-to-student voice broadcast using one LiveKit audio track with
 * track-level subscription permissions. The lecturer's camera (if present)
 * is not exposed to the selected students by this permission update. */
export default function LecturerControls({
  room,
  students,
  initialSelectedIdentity,
}: {
  room: Room;
  students: StudentOption[];
  initialSelectedIdentity?: string;
}) {
  const [selectedIdentities, setSelectedIdentities] = useState<string[]>(() => initialSelectedIdentity ? [initialSelectedIdentity] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [speakingTo, setSpeakingTo] = useState('');
  const [muteBusy, setMuteBusy] = useState(false);
  const speakerTrackRef = useRef<LocalAudioTrack | null>(null);
  const speakerTrackSidRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialSelectedIdentity) {
      setSelectedIdentities((current) => current.includes(initialSelectedIdentity) ? current : [initialSelectedIdentity]);
    }
  }, [initialSelectedIdentity]);

  async function broadcastTo(targetIdentities: string[], label: string) {
    const connectedTargets = [...new Set(targetIdentities)].filter((identity) => room.remoteParticipants.has(identity));
    if (!connectedTargets.length) {
      setError('No selected students are currently connected to this examination room.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      let track = speakerTrackRef.current;
      if (!track) {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Microphone access is unavailable. Use localhost or HTTPS and allow microphone access in your browser.');
        }

        // Close subscription to this new track for everyone until its SID and
        // the intended recipients are known.
        room.localParticipant.setTrackSubscriptionPermissions(false, []);
        track = await createLocalAudioTrack({
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });
        speakerTrackRef.current = track;
        const publication = await room.localParticipant.publishTrack(track, {
          source: Track.Source.Microphone,
          name: 'lecturer-voice-announcement',
        });
        speakerTrackSidRef.current = publication.trackSid;
      }

      const trackSid = speakerTrackSidRef.current;
      if (!trackSid) throw new Error('The lecturer microphone track was not published correctly. Stop the broadcast and try again.');

      // Restrict this publisher's lecturer microphone track to the chosen
      // student identities. Existing camera/student-mic permissions are not
      // changed because this list is track-SID-specific.
      room.localParticipant.setTrackSubscriptionPermissions(
        false,
        connectedTargets.map((participantIdentity) => ({ participantIdentity, allowedTrackSids: [trackSid] })),
      );
      setSpeakingTo(label);
    } catch (broadcastError) {
      const message = broadcastError instanceof Error ? broadcastError.message : 'Unable to start lecturer audio.';
      setError(message);
      const track = speakerTrackRef.current;
      if (track) {
        try { await room.localParticipant.unpublishTrack(track, false); } catch { /* best-effort cleanup */ }
        track.stop();
      }
      speakerTrackRef.current = null;
      speakerTrackSidRef.current = null;
      room.localParticipant.setTrackSubscriptionPermissions(false, []);
      setSpeakingTo('');
    } finally {
      setBusy(false);
    }
  }

  async function stopSpeaking() {
    setBusy(true);
    setError('');
    try {
      // Revoke subscription to the lecturer's voice track before unpublishing.
      room.localParticipant.setTrackSubscriptionPermissions(false, []);
      const track = speakerTrackRef.current;
      if (track) {
        await room.localParticipant.unpublishTrack(track, false);
        track.stop();
      }
      speakerTrackRef.current = null;
      speakerTrackSidRef.current = null;
      setSpeakingTo('');
    } catch (stopError) {
      setError(stopError instanceof Error ? stopError.message : 'Unable to stop the lecturer microphone.');
    } finally {
      setBusy(false);
    }
  }

  async function muteAllStudents() {
    setMuteBusy(true);
    setError('');
    try {
      await Promise.all(students.map((student) => sendMicCommand(room, student.identity, false)));
    } catch (muteError) {
      setError(muteError instanceof Error ? muteError.message : 'Unable to mute student microphones.');
    } finally {
      setMuteBusy(false);
    }
  }

  useEffect(() => () => {
    const track = speakerTrackRef.current;
    if (track) {
      room.localParticipant.setTrackSubscriptionPermissions(false, []);
      void room.localParticipant.unpublishTrack(track, false).catch(() => undefined);
      track.stop();
      speakerTrackRef.current = null;
    }
  }, [room]);

  function toggleStudent(identity: string) {
    setSelectedIdentities((current) => current.includes(identity)
      ? current.filter((item) => item !== identity)
      : [...current, identity]);
  }

  return <section className="control-panel lecturer-voice-panel">
    <div className="lecturer-voice-heading">
      <div>
        <strong>Lecturer voice broadcast</strong>
        <small>Speak directly to selected students or make an announcement to everyone in this examination room.</small>
      </div>
      <span className={`voice-state ${speakingTo ? 'voice-state-live' : ''}`}>
        <span className="voice-state-dot" />{speakingTo ? `Live · ${speakingTo}` : 'Microphone idle'}
      </span>
    </div>

    <div className="voice-student-picker">
      <div className="voice-picker-title">
        <span><Users size={15} /> Select students</span>
        <button type="button" className="text-button" disabled={!students.length} onClick={() => setSelectedIdentities(students.map((student) => student.identity))}>Select all</button>
        <button type="button" className="text-button" disabled={!selectedIdentities.length} onClick={() => setSelectedIdentities([])}>Clear</button>
      </div>
      {students.length ? <div className="voice-student-list">
        {students.map((student) => <label className="voice-student-option" key={student.identity}>
          <input type="checkbox" checked={selectedIdentities.includes(student.identity)} onChange={() => toggleStudent(student.identity)} />
          <span>{student.name || student.identity}</span>
        </label>)}
      </div> : <p className="voice-empty">Students will appear here when they join the live room.</p>}
    </div>

    <div className="voice-actions">
      <button type="button" className="primary-button voice-action-selected" disabled={busy || students.length === 0 || selectedIdentities.length === 0} onClick={() => void broadcastTo(selectedIdentities, `${selectedIdentities.length} selected student(s)`)}>
        <Mic size={16} />{speakingTo ? 'Update selected recipients' : 'Speak to selected'}
      </button>
      <button type="button" className="secondary-button" disabled={busy || students.length === 0} onClick={() => void broadcastTo(students.map((student) => student.identity), 'Entire room')}>
        <Radio size={16} />Speak to whole room
      </button>
      <button type="button" className="danger-button" disabled={busy || !speakingTo} onClick={() => void stopSpeaking()}>
        <Square size={14} />Stop speaking
      </button>
    </div>

    <div className="voice-footer">
      <span><Mic size={13} /> Your browser will ask for microphone permission the first time.</span>
      <button type="button" className="secondary-button voice-mute-students" disabled={muteBusy || !students.length} onClick={() => void muteAllStudents()}>
        <VolumeX size={14} />{muteBusy ? 'Muting…' : 'Mute all student microphones'}
      </button>
    </div>
    {error && <p className="form-error voice-error" role="alert"><AlertCircle size={14} />{error}</p>}
  </section>;
}
