import { useEffect, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { useProctoring } from '../../hooks/useProctoring';
import FaceOverlay from './FaceOverlay';

export default function CameraFeed({
  attemptId,
  compact = false,
  onStreamReady,
}: {
  attemptId: string;
  compact?: boolean;
  onStreamReady?: (stream: MediaStream | null) => void;
}) {
  const { videoRef, cameraStream, cameraStatus, modelStatus, faces, message } = useProctoring(attemptId);
  const [dimensions, setDimensions] = useState({ width: 640, height: 480 });
  const ready = cameraStatus === 'ready';
  const modelLabel = modelStatus === 'ready' ? 'AI monitoring active' : modelStatus === 'partial' ? 'Partial AI monitoring' : modelStatus === 'error' ? 'AI unavailable' : 'Loading AI models';

  useEffect(() => {
    onStreamReady?.(cameraStream);
    return () => { onStreamReady?.(null); };
  }, [cameraStream, onStreamReady]);

  return <div className={`camera-card ${compact ? 'camera-compact' : ''}`}>
    <div className="camera-heading">
      <span><Camera size={16} /> Examination camera</span>
      <span className={`camera-state ${ready ? 'camera-state-on' : ''}`}><i />{ready ? 'Live' : cameraStatus}</span>
    </div>
    <div className="camera-viewport">
      <video ref={videoRef} autoPlay muted playsInline onLoadedMetadata={(event) => setDimensions({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} />
      {ready && <FaceOverlay faces={faces} videoWidth={dimensions.width} videoHeight={dimensions.height} />}
      {!ready && <div className="camera-placeholder"><CameraOff size={26} /><span>{message}</span></div>}
    </div>
    <div className="camera-footer">
      <span>{message}</span>
      <span>{modelLabel} · {faces.length} face(s)</span>
    </div>
  </div>;
}
