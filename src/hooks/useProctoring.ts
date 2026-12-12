import { useCallback, useEffect, useRef, useState } from 'react';
import * as blazeface from '@tensorflow-models/blazeface';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import * as faceLandmarksDetection from '@tensorflow-models/face-landmarks-detection';
import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-backend-cpu';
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

const FACE_SCAN_INTERVAL_MS = 600;
const MESH_SCAN_INTERVAL_MS = 650;
const PHONE_SCAN_INTERVAL_MS = 2000;
const FACE_MISSING_MS = 2200;
const MULTIPLE_FACES_MS = 1800;
const HEAD_TURN_MS = 800;
const LOOKING_AWAY_MS = 1800;
const EVENT_COOLDOWN_MS = 25_000;
const PHONE_SCORE_THRESHOLD = 0.30;
const PHONE_SCANS_TO_CONFIRM = 2;

function averageX(points: Array<{ x: number }>, indices: number[]): number {
  return indices.reduce((sum, index) => sum + (points[index]?.x ?? 0), 0) / indices.length;
}

function horizontalEyePosition(irisX: number, cornerA: number, cornerB: number): number {
  const left = Math.min(cornerA, cornerB);
  const width = Math.abs(cornerB - cornerA);
  return width > 1 ? (irisX - left) / width : 0.5;
}

function analyseFaceMesh(points: Array<{ x: number; y: number; z?: number }>, baseline: number | null) {
  // Face Mesh's core 468 landmarks are enough for head-yaw detection. Iris
  // landmarks are optional, so a model without refineLandmarks still works.
  if (points.length < 468) return null;
  const eyeCentreA = (points[33].x + points[133].x) / 2;
  const eyeCentreB = (points[362].x + points[263].x) / 2;
  const eyeSpan = Math.abs(eyeCentreB - eyeCentreA);
  if (eyeSpan < 1) return null;
  const noseRatio = (points[1].x - Math.min(eyeCentreA, eyeCentreB)) / eyeSpan;
  const headTurned = baseline !== null && Math.abs(noseRatio - baseline) > 0.105;

  let lookingAway = false;
  if (points.length >= 478) {
    const irisA = averageX(points, [468, 469, 470, 471, 472]);
    const irisB = averageX(points, [473, 474, 475, 476, 477]);
    const eyeRatioA = horizontalEyePosition(irisA, points[33].x, points[133].x);
    const eyeRatioB = horizontalEyePosition(irisB, points[362].x, points[263].x);
    const gazeRatio = (eyeRatioA + eyeRatioB) / 2;
    lookingAway = !headTurned && (gazeRatio < 0.23 || gazeRatio > 0.77);
  }
  return { noseRatio, headTurned, lookingAway };
}

function predictionConfidence(probability: number[] | { dataSync?: () => Float32Array } | undefined): number {
  if (Array.isArray(probability)) return Number(probability[0] ?? 0);
  return Number(probability?.dataSync?.()[0] ?? 0);
}

export function useProctoring(attemptId: string) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const phoneTimerRef = useRef<number | null>(null);
  const faceModelRef = useRef<blazeface.BlazeFaceModel | null>(null);
  const meshModelRef = useRef<FaceMeshDetector | null>(null);
  const objectModelRef = useRef<cocoSsd.ObjectDetection | null>(null);
  const missingSinceRef = useRef<number | null>(null);
  const multipleSinceRef = useRef<number | null>(null);
  const headTurnSinceRef = useRef<number | null>(null);
  const lookingAwaySinceRef = useRef<number | null>(null);
  const lastEventRef = useRef<Record<string, number>>({});
  const yawCalibrationRef = useRef<number[]>([]);
  const yawBaselineRef = useRef<number | null>(null);
  const phoneDetectionStreakRef = useRef(0);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<ProctoringState>({
    cameraStatus: 'starting',
    modelStatus: 'loading',
    faces: [],
    message: 'Starting AI proctoring. Face position will calibrate automatically when you look toward the camera.',
  });

  const report = useCallback(async (
    eventType: string,
    message: string,
    severity: 'WARNING' | 'HIGH' = 'WARNING',
    confidence?: number,
  ) => {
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
    let lastFaceScan = 0;
    let lastMeshScan = 0;
    let currentFaces: FaceBox[] = [];

    const scheduleNext = () => {
      if (!cancelled) timerRef.current = window.setTimeout(() => { void detect(); }, 180);
    };

    // Run phone inference on its own slower timer. Previously it was awaited
    // inside the face/head-pose loop, which caused a costly object scan to stall
    // face tracking on modest laptops.
    const scanForPhone = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      const model = objectModelRef.current;
      if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !model) {
        phoneTimerRef.current = window.setTimeout(() => { void scanForPhone(); }, PHONE_SCAN_INTERVAL_MS);
        return;
      }
      try {
        const objects = await model.detect(video, 12, PHONE_SCORE_THRESHOLD);
        if (cancelled) return;
        const phones = objects.filter((object) => object.class.toLowerCase() === 'cell phone' && object.score >= PHONE_SCORE_THRESHOLD);
        phoneDetectionStreakRef.current = phones.length ? phoneDetectionStreakRef.current + 1 : 0;
        const detected = phoneDetectionStreakRef.current >= PHONE_SCANS_TO_CONFIRM;
        if (detected) {
          const confidence = Math.max(...phones.map((phone) => phone.score));
          void report('PHONE_DETECTED', 'The camera model detected a possible mobile phone in the examination view. Lecturer review is recommended.', 'HIGH', confidence);
        }
        setState((current) => {
          const faceMessage = current.faces.length ? `${current.faces.length} face(s) detected.` : 'No face is visible.';
          const message = detected ? `${faceMessage} Possible phone detected; event sent for review.` : faceMessage;
          return current.message === message ? current : { ...current, message };
        });
      } catch (error) {
        console.warn('Phone detection scan failed:', error);
      }
      if (!cancelled) phoneTimerRef.current = window.setTimeout(() => { void scanForPhone(); }, PHONE_SCAN_INTERVAL_MS);
    };

    const detect = async () => {
      const video = videoRef.current;
      if (cancelled || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !faceModelRef.current) {
        scheduleNext();
        return;
      }
      const now = Date.now();
      try {
        if (now - lastFaceScan >= FACE_SCAN_INTERVAL_MS) {
          lastFaceScan = now;
          const predictions = await faceModelRef.current.estimateFaces(video, false);
          currentFaces = predictions.map((prediction) => {
            const raw = prediction as unknown as {
              topLeft: number[];
              bottomRight: number[];
              probability: number[] | { dataSync?: () => Float32Array };
            };
            const [x1, y1] = raw.topLeft;
            const [x2, y2] = raw.bottomRight;
            return {
              x: x1, y: y1, width: x2 - x1, height: y2 - y1,
              confidence: predictionConfidence(raw.probability),
            };
          });
          setState((current) => ({ ...current, faces: currentFaces }));

          if (currentFaces.length === 0) {
            missingSinceRef.current ??= now;
            if (now - missingSinceRef.current >= FACE_MISSING_MS) {
              void report('FACE_MISSING', 'No face has been detected by the examination camera for more than two seconds.');
            }
          } else missingSinceRef.current = null;

          if (currentFaces.length > 1) {
            multipleSinceRef.current ??= now;
            if (now - multipleSinceRef.current >= MULTIPLE_FACES_MS) {
              void report('MULTIPLE_FACES', `${currentFaces.length} faces were detected in the examination camera.`, 'HIGH', Math.max(...currentFaces.map((face) => face.confidence)));
            }
          } else multipleSinceRef.current = null;
        }

        if (currentFaces.length === 1 && meshModelRef.current && now - lastMeshScan >= MESH_SCAN_INTERVAL_MS) {
          lastMeshScan = now;
          const meshFaces = await meshModelRef.current.estimateFaces(video, { flipHorizontal: false });
          const metrics = meshFaces[0]?.keypoints ? analyseFaceMesh(meshFaces[0].keypoints, yawBaselineRef.current) : null;
          if (metrics) {
            if (yawBaselineRef.current === null) {
              // Calibrate the centred face over the first clean frames rather
              // than assuming the camera is mounted exactly in front of the user.
              if (Math.abs(metrics.noseRatio - 0.5) < 0.28) yawCalibrationRef.current.push(metrics.noseRatio);
              if (yawCalibrationRef.current.length >= 5) {
                yawBaselineRef.current = yawCalibrationRef.current.reduce((sum, value) => sum + value, 0) / yawCalibrationRef.current.length;
              }
              headTurnSinceRef.current = null;
            } else if (metrics.headTurned) {
              headTurnSinceRef.current ??= now;
              if (now - headTurnSinceRef.current >= HEAD_TURN_MS) {
                void report('HEAD_TURN', 'Face landmarks indicate sustained horizontal head rotation away from the calibrated forward-facing position.');
              }
            } else {
              headTurnSinceRef.current = null;
              // Slowly adapt to small natural posture changes while the face is
              // centred, but never adapt while a turn is being detected.
              yawBaselineRef.current = yawBaselineRef.current * 0.995 + metrics.noseRatio * 0.005;
            }

            if (metrics.lookingAway) {
              lookingAwaySinceRef.current ??= now;
              if (now - lookingAwaySinceRef.current >= LOOKING_AWAY_MS) {
                void report('LOOKING_AWAY', 'Iris landmarks indicate sustained gaze away from the screen.');
              }
            } else lookingAwaySinceRef.current = null;
          }
        } else if (currentFaces.length !== 1) {
          headTurnSinceRef.current = null;
          lookingAwaySinceRef.current = null;
        }

        const detectedPhone = phoneDetectionStreakRef.current >= PHONE_SCANS_TO_CONFIRM;
        const faceMessage = currentFaces.length ? `${currentFaces.length} face(s) detected.` : 'No face is visible.';
        const nextMessage = detectedPhone ? `${faceMessage} Possible phone detected; event sent for review.` : faceMessage;
        setState((current) => current.message === nextMessage ? current : { ...current, message: nextMessage });
      } catch (error) {
        console.error('ExamGuard AI detection cycle failed:', error);
      }
      scheduleNext();
    };

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 }, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        setCameraStream(stream);
        if (!videoRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          setCameraStream(null);
          return;
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setState((current) => ({ ...current, cameraStatus: 'ready', message: 'Camera active. Keep your face centered briefly while head-pose calibration completes.' }));

        // Prefer WebGL for inference, then fall back to CPU on devices whose
        // graphics drivers do not support the TensorFlow WebGL backend.
        try {
          const webglReady = await tf.setBackend('webgl');
          if (!webglReady) await tf.setBackend('cpu');
        } catch {
          await tf.setBackend('cpu').catch(() => false);
        }
        await tf.ready();

        const faceModel = await blazeface.load();
        if (cancelled) { faceModel.dispose?.(); return; }
        faceModelRef.current = faceModel;

        try {
          const meshModel = await faceLandmarksDetection.createDetector(
            faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,
            // Iris refinement is omitted to reduce GPU/CPU work. The 468 core
            // landmarks are sufficient for reliable head-turn estimation.
            { runtime: 'tfjs', refineLandmarks: false, maxFaces: 1 },
          );
          if (cancelled) { meshModel.dispose(); return; }
          meshModelRef.current = meshModel as unknown as FaceMeshDetector;
          setState((current) => ({ ...current, modelStatus: 'partial', message: 'Face and head-pose monitoring active. Loading phone detection…' }));
        } catch (error) {
          console.warn('Face landmark model unavailable; face presence monitoring will continue:', error);
          setState((current) => ({ ...current, modelStatus: 'partial', message: 'Face presence monitoring is active; head-pose monitoring is unavailable on this device.' }));
        }

        // Load the lightweight COCO-SSD variant separately so it does not delay
        // face tracking startup. Phone scans are throttled to protect low-power laptops.
        void cocoSsd.load({ base: 'lite_mobilenet_v2' }).then((model) => {
          if (cancelled) { model.dispose(); return; }
          objectModelRef.current = model;
          setState((current) => ({ ...current, modelStatus: 'ready', message: 'Face, head-turn and mobile-phone monitoring are active.' }));
          void scanForPhone();
        }).catch((error) => {
          console.warn('Phone/object detection model unavailable:', error);
          if (!cancelled) setState((current) => ({ ...current, modelStatus: 'partial', message: 'Face and head-pose monitoring are active; phone detection could not be loaded.' }));
        });

        void detect();
      } catch (error) {
        const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError');
        setState((current) => ({ ...current, cameraStatus: denied ? 'denied' : 'error', modelStatus: 'error', message: denied ? 'Camera permission was denied.' : 'Unable to start the camera or load the face detector.' }));
      }
    };

    void start();
    return () => {
      cancelled = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (phoneTimerRef.current !== null) window.clearTimeout(phoneTimerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      faceModelRef.current?.dispose?.();
      meshModelRef.current?.dispose();
      faceModelRef.current = null;
      meshModelRef.current = null;
      objectModelRef.current?.dispose();
      objectModelRef.current = null;
    };
  }, [report]);

  return { videoRef, cameraStream, ...state };
}
