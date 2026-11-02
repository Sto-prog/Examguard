import { useEffect, useRef } from 'react';
import { Track, type Participant } from 'livekit-client';

function ParticipantTile({ participant, selected, onSelect }: { participant: Participant; selected: boolean; onSelect?: () => void }) {
  const videoContainer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const publication = participant.getTrackPublication(Track.Source.Camera);
    const track = publication?.track;
    if (!track || !videoContainer.current) return;
    const element = track.attach() as HTMLVideoElement;
    element.autoplay = true; element.playsInline = true;
    element.className = 'participant-video';
    videoContainer.current.appendChild(element);
    return () => { track.detach(element); element.remove(); };
  }, [participant]);
  return <button type="button" className={`participant-tile ${selected ? 'participant-selected' : ''}`} onClick={onSelect}>
    <div className="participant-video-wrap" ref={videoContainer}><div className="video-empty">Camera not publishing</div></div>
    <div className="participant-label"><span>{participant.name || participant.identity}</span><small>{participant.isSpeaking ? 'Speaking' : participant.identity.slice(0, 12)}</small></div>
  </button>;
}

export default function StudentVideoGrid({ participants, selectedIdentity, onSelect }: { participants: Participant[]; selectedIdentity?: string; onSelect?: (identity: string) => void }) {
  return <div className="student-video-grid">{participants.map((participant) => <ParticipantTile key={participant.identity} participant={participant} selected={participant.identity === selectedIdentity} onSelect={() => onSelect?.(participant.identity)} />)}</div>;
}
