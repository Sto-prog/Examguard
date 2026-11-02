import type { FaceBox } from '../../hooks/useProctoring';
export default function FaceOverlay({ faces, videoWidth, videoHeight }: { faces: FaceBox[]; videoWidth: number; videoHeight: number }) {
  if (!videoWidth || !videoHeight) return null;
  return <div className="face-overlay">{faces.map((face, index) => <div key={index} className="face-box" style={{ left: `${face.x / videoWidth * 100}%`, top: `${face.y / videoHeight * 100}%`, width: `${face.width / videoWidth * 100}%`, height: `${face.height / videoHeight * 100}%` }}><span>Face {index + 1}</span></div>)}</div>;
}
