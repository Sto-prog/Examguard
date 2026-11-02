import { useCallback, useEffect, useRef, useState } from 'react';
import * as blazeface from '@tensorflow-models/blazeface';
import * as faceLandmarksDetection from '@tensorflow-models/face-landmarks-detection';
import * as tf from '@tensorflow/tfjs';
import { proctoringService } from '../services/proctoring';

export interface FaceBox { x: number; y: number; width: number; height: number; confidence: number }
interface ProctoringState {
  cameraStatus: 'starting' | 'ready' | 'denied' | 'error';
  modelStatus: 'loading' | 'ready' | 'partial' | 'error';
  faces: FaceBox[];
  message: string;
}
interface FaceMeshDetector {
  estimateFaces(input: HTMLVideoElement, config?: { flipHorizontal?: boolean }): Promise<Array<{ keypoints: Array<{ x: number; y: number; z?: number }> }>>;
  dispose(): void;
}

const FACE_MISSING_MS = 2500;
const MULTIPLE_FACES_MS = 2500;
const HEAD_TURN_MS = 1800;
const LOOKING_AWAY_MS = 2200;
const EVENT_COOLDOWN_MS = 30_000;

function averageX(points: Array<{ x: number }>, indices: number[]): number {
  return indices.reduce((sum, index) => sum + (points[index]?.x ?? 0), 0) / indices.length;
}

function horizontalEyePosition(irisX: number, cornerA: number, cornerB: number): number {
  const left = Math.min(cornerA, cornerB);
  const width = Math.abs(cornerB - cornerA);
  return width > 1 ? (irisX - left) / width : 0.5;
}

function analyseFaceMesh(points: Array<{ x: number; y: number; z?: number }>) {
  if (points.length < 478) return { headTurned: false, lookingAway: false };

  // MediaPipe Face Mesh landmark 1 is the nose tip. The eye-centre ratio
  // estimates horizontal head rotation relative to the two eye centres.
  const eyeCentreA = (points[33].x + points[133].x) / 2;
  const eyeCentreB = (points[362].x + points[263].x) / 2;
  const eyeSpan = Math.abs(eyeCentreB - eyeCentreA);
  const noseRatio = eyeSpan > 1 ? (points[1].x - Math.min(eyeCentreA, eyeCentreB)) / eyeSpan : 0.5;
  const headTurned = Math.abs(noseRatio - 0.5) > 0.18;

  // Refined Face Mesh includes five iris landmarks per eye (468-472 and 473-477).
  // The iris centre is compared with the horizontal eye corners to estimate gaze.
  const irisA = averageX(points, [468, 469, 470, 471, 472]);
  const irisB = averageX(points, [473, 474, 475, 476, 477]);
  const eyeRatioA = horizontalEyePosition(irisA, points[33].x, points[133].x);
  const eyeRatioB = horizontalEyePosition(irisB, points[362].x, points[263].x);
  const gazeRatio = (eyeRatioA + eyeRatioB) / 2;
  const lookingAway = !headTurned && (gazeRatio < 0.25 || gazeRatio > 0.75);
  return { headTurned, lookingAway };
}

export function useProctoring(attemptId: string) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const faceModelRef = useRef<blazeface.BlazeFaceModel | null>(null);
  const meshModelRef = useRef<FaceMeshDetector | null>(null);
  const lastFrameRef = useRef(0);
  const missingSinceRef = useRef<number | null>(null);
  const multipleSinceRef = useRef<number | null>(null);
  const headTurnSinceRef = useRef<number | null>(null);
  const lookingAwaySinceRef = useRef<number | null>(null);
  const lastEventRef = useRef<Record<string, number>>({});
  const [state, setState] = useState<ProctoringState>({ cameraStatus: 'starting', modelStatus: 'loading', faces: [], message: 'Starting camera and loading face detection.' });

  const report = useCallback(async (eventType: string, message: string, severity: 'WARNING' | 'HIGH' = 'WARNING', confidence?: number) => {
    const now = Date.now();
    if (now - (lastEventRef.current[eventType] ?? 0) < EVENT_COOLDOWN_MS) return;
    lastEventRef.current[eventType] = now;
    try {
      await proctoringService.createEvent({ attemptId, eventType, severity, confidence, message });
    } catch (error) {
      console.error(`Unable to save ${eventType} proctoring event:`, error);
    }
  }, [attemptId]);

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setState((current) => ({ ...current, cameraStatus: 'ready', message: 'Camera is active.' }));

        await tf.ready();
        const faceModel = await blazeface.load();
        if (cancelled) { faceModel.dispose?.(); return; }
        faceModelRef.current = faceModel;

        let meshAvailable = false;
        try {
          const meshModel = await faceLandmarksDetection.createDetector(
            faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,
            { runtime: 'tfjs', refineLandmarks: true, maxFaces: 2 },
          );
          if (cancelled) { meshModel.dispose(); return; }
          meshModelRef.current = meshModel as unknown as FaceMeshDetector;
          meshAvailable = true;
        } catch (error) {
          console.warn('Face landmark model unavailable; face presence monitoring will continue:', error);
        }
        setState((current) => ({ ...current, modelStatus: meshAvailable ? 'ready' : 'partial', message: meshAvailable ? 'Face, head-pose and gaze monitoring is active.' : 'Face detection is active; face-landmark monitoring is unavailable.' }));

        const detect = async (timestamp: number) => {
          if (cancelled || !videoRef.current || !faceModelRef.current) return;
          if (timestamp - lastFrameRef.current >= 800 && videoRef.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            lastFrameRef.current = timestamp;
            try {
              const predictions = await faceModelRef.current.estimateFaces(videoRef.current, false);
              const now = Date.now();
              const faces = predictions.map((prediction) => {
                const raw = prediction as unknown as { topLeft: number[]; bottomRight: number[]; probability: number[] | { dataSync(): Float32Array } };
                const [x1, y1] = raw.topLeft;
                const [x2, y2] = raw.bottomRight;
                const confidence = Array.isArray(raw.probability) ? Number(raw.probability[0] ?? 0) : Number(raw.probability?.dataSync?.()[0] ?? 0);
                return { x: x1, y: y1, width: x2 - x1, height: y2 - y1, confidence };
              });
              setState((current) => ({ ...current, faces, message: faces.length ? `${faces.length} face(s) detected.` : 'No face is visible.' }));

              if (faces.length === 0) {
                missingSinceRef.current ??= now;
                if (now - missingSinceRef.current >= FACE_MISSING_MS) await report('FACE_MISSING', 'No face has been detected by the examination camera for more than 2.5 seconds.');
              } else missingSinceRef.current = null;

              if (faces.length > 1) {
                multipleSinceRef.current ??= now;
                if (now - multipleSinceRef.current >= MULTIPLE_FACES_MS) await report('MULTIPLE_FACES', `${faces.length} faces were detected in the examination camera.`, 'HIGH', Math.max(...faces.map((face) => face.confidence)));
              } else multipleSinceRef.current = null;

              if (faces.length === 1 && meshModelRef.current) {
                const meshFaces = await meshModelRef.current.estimateFaces(videoRef.current, { flipHorizontal: false });
                const mesh = meshFaces[0]?.keypoints;
                if (mesh?.length) {
                  const analysis = analyseFaceMesh(mesh);
                  if (analysis.headTurned) {
                    headTurnSinceRef.current ??= now;
                    if (now - headTurnSinceRef.current >= HEAD_TURN_MS) await report('HEAD_TURN', 'Face landmarks indicate sustained horizontal head rotation away from the camera.');
                  } else headTurnSinceRef.current = null;
                  if (analysis.lookingAway) {
                    lookingAwaySinceRef.current ??= now;
                    if (now - lookingAwaySinceRef.current >= LOOKING_AWAY_MS) await report('LOOKING_AWAY', 'Iris landmarks indicate sustained gaze away from the screen.');
                  } else lookingAwaySinceRef.current = null;
                }
              } else {
                headTurnSinceRef.current = null;
                lookingAwaySinceRef.current = null;
              }
            } catch (error) {
              console.error('Face detection failed:', error);
            }
          }
          if (!cancelled) frameRef.current = requestAnimationFrame(detect);
        };
        frameRef.current = requestAnimationFrame(detect);
      } catch (error) {
        const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError');
        setState((current) => ({ ...current, cameraStatus: denied ? 'denied' : 'error', modelStatus: 'error', message: denied ? 'Camera permission was denied.' : 'Unable to start the camera or load the face detector.' }));
      }
    };
    void start();
    return () => {
      cancelled = true;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      faceModelRef.current?.dispose?.();
      meshModelRef.current?.dispose();
      faceModelRef.current = null;
      meshModelRef.current = null;
    };
  }, [report]);

  return { videoRef, ...state };
}
