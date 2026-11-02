import { useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { useProctoring } from '../../hooks/useProctoring';
import FaceOverlay from './FaceOverlay';

export default function CameraFeed({ attemptId, compact = false }: { attemptId: string; compact?: boolean }) {
  const { videoRef, cameraStatus, modelStatus, faces, message } = useProctoring(attemptId);
  const [dimensions, setDimensions] = useState({ width: 640, height: 480 });
  const ready = cameraStatus === 'ready';
  return <div className={`camera-card ${compact ? 'camera-compact' : ''}`}>
    <div className="camera-heading"><span><Camera size={16} /> Examination camera</span><span className={`camera-state ${ready ? 'camera-state-on' : ''}`}><i />{ready ? 'Live' : cameraStatus}</span></div>
    <div className="camera-viewport">
      <video ref={videoRef} autoPlay muted playsInline onLoadedMetadata={(event) => setDimensions({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} />
      {ready && <FaceOverlay faces={faces} videoWidth={dimensions.width} videoHeight={dimensions.height} />}
      {!ready && <div className="camera-placeholder"><CameraOff size={26} /><span>{message}</span></div>}
    </div>
    <div className="camera-footer"><span>{message}</span><span>{modelStatus === 'ready' ? `${faces.length} face(s)` : 'AI model loading'}</span></div>
  </div>;
}
