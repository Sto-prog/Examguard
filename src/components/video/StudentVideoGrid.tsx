import { useEffect, useRef, useState } from 'react';
import { Track, type Participant } from 'livekit-client';

function ParticipantTile({
  participant,
  selected,
  onSelect,
  trackRevision,
}: {
  participant: Participant;
  selected: boolean;
  onSelect?: () => void;
  trackRevision: number;
}) {
  const videoContainer = useRef<HTMLDivElement>(null);
  const [hasCamera, setHasCamera] = useState(false);
  const publication = participant.getTrackPublication(Track.Source.Camera)
    ?? Array.from(participant.trackPublications.values()).find((entry) => entry.kind === Track.Kind.Video && entry.source === Track.Source.Camera);
  const track = publication?.track;
  const cameraPublished = Boolean(publication && !publication.isMuted && publication.kind === Track.Kind.Video);

  useEffect(() => {
    setHasCamera(Boolean(track && cameraPublished));
    if (!track || !videoContainer.current || publication?.isMuted) return;

    const video = track.attach() as HTMLVideoElement;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    video.className = 'participant-video';
    videoContainer.current.appendChild(video);
    void video.play().catch((error) => console.warn(`Unable to play ${participant.identity}'s camera:`, error));

    return () => {
      track.detach(video);
      video.remove();
    };
  }, [participant, trackRevision]);

  return <button type="button" className={`participant-tile ${selected ? 'participant-selected' : ''}`} onClick={onSelect}>
    <div className="participant-video-wrap" ref={videoContainer}>
      {!hasCamera && <div className="video-empty">{cameraPublished ? 'Camera published · waiting for media' : 'Camera not published yet'}</div>}
    </div>
    <div className="participant-label">
      <span>{participant.name || participant.identity}</span>
      <small>{hasCamera ? 'Camera live' : cameraPublished ? 'Waiting for media' : participant.isSpeaking ? 'Speaking' : 'Camera not shared'}</small>
    </div>
  </button>;
}

export default function StudentVideoGrid({
  participants,
  selectedIdentity,
  onSelect,
  trackRevision,
}: {
  participants: Participant[];
  selectedIdentity?: string;
  onSelect?: (identity: string) => void;
  trackRevision: number;
}) {
  return <div className="student-video-grid">
    {!participants.length && <div className="video-grid-empty">Waiting for students to join and publish their examination cameras. Each student must allow camera access.</div>}
    {participants.map((participant) => <ParticipantTile
      key={participant.identity}
      participant={participant}
      selected={participant.identity === selectedIdentity}
      onSelect={() => onSelect?.(participant.identity)}
      trackRevision={trackRevision}
    />)}
  </div>;
}
