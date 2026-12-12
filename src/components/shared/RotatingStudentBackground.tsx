import { useEffect, useState } from 'react';
import '../../styles/student-ambient.css';

type AmbientVariant = 'workspace' | 'auth' | 'landing' | 'question-bank';
type ImageLayer = { current: string; previous: string | null };
type AmbientState = { left: ImageLayer; right: ImageLayer };

const STUDENT_IMAGES = [
  '/images/student-ambience/andrea-buccelli-AqFetkKjCC8-unsplash.webp',
  '/images/student-ambience/christina-wocintechchat-com-m-rBYYsIQcPBE-unsplash.webp',
  '/images/student-ambience/joecalih-WyBizVgCrDY-unsplash.webp',
  '/images/student-ambience/kojo-kwarteng-KUzlAah2dog-unsplash.webp',
  '/images/student-ambience/kojo-kwarteng-xl-x9IB6wxc-unsplash.webp',
  '/images/student-ambience/linkedin-sales-solutions-EI50ZDA-l8Y-unsplash.webp',
  '/images/student-ambience/michael-odida-WNgd2_Q4TA0-unsplash.webp',
  '/images/student-ambience/nqobile-vundla-zOt6a59k2BE-unsplash.webp',
  '/images/student-ambience/oladimeji-ajegbile-DNVNvFE5oms-unsplash.webp',
  '/images/student-ambience/rut-miit-3EMw3T-ZjkE-unsplash.webp',
  '/images/student-ambience/x-IgUR1iX0mqM-unsplash.webp',
];

function chooseImage(excluded: string[] = []) {
  const available = STUDENT_IMAGES.filter((image) => !excluded.includes(image));
  return available[Math.floor(Math.random() * available.length)] ?? STUDENT_IMAGES[0];
}

function initialState(): AmbientState {
  const left = chooseImage();
  const right = chooseImage([left]);
  return {
    left: { current: left, previous: null },
    right: { current: right, previous: null },
  };
}

export default function RotatingStudentBackground({ variant = 'workspace' }: { variant?: AmbientVariant }) {
  const [images, setImages] = useState<AmbientState>(initialState);

  useEffect(() => {
    if (variant !== 'question-bank') return undefined;

    const root = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) {
      root.style.setProperty('--eg-qb-scroll-fade', '1');
      root.style.setProperty('--eg-qb-image-shift', '0px');
      return undefined;
    }

    const previousFade = root.style.getPropertyValue('--eg-qb-scroll-fade');
    const previousShift = root.style.getPropertyValue('--eg-qb-image-shift');
    let frame = 0;

    const updateScrollFade = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const fadeDistance = Math.max(window.innerHeight * 1.15, 640);
        const progress = Math.min(1, Math.max(0, window.scrollY / fadeDistance));
        root.style.setProperty('--eg-qb-scroll-fade', (1 - progress).toFixed(3));
        root.style.setProperty('--eg-qb-image-shift', `${-Math.min(window.scrollY * 0.045, 44).toFixed(1)}px`);
      });
    };

    updateScrollFade();
    window.addEventListener('scroll', updateScrollFade, { passive: true });
    window.addEventListener('resize', updateScrollFade, { passive: true });

    return () => {
      window.removeEventListener('scroll', updateScrollFade);
      window.removeEventListener('resize', updateScrollFade);
      if (frame) window.cancelAnimationFrame(frame);
      if (previousFade) root.style.setProperty('--eg-qb-scroll-fade', previousFade);
      else root.style.removeProperty('--eg-qb-scroll-fade');
      if (previousShift) root.style.setProperty('--eg-qb-image-shift', previousShift);
      else root.style.removeProperty('--eg-qb-image-shift');
    };
  }, [variant]);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) return undefined;

    let rotationTimer = 0;
    let cleanupTimer = 0;

    const rotate = () => {
      if (document.visibilityState === 'hidden') {
        rotationTimer = window.setTimeout(rotate, 5000);
        return;
      }

      setImages((current) => {
        const nextLeft = chooseImage([current.left.current, current.right.current]);
        const nextRight = chooseImage([current.right.current, nextLeft]);
        return {
          left: { current: nextLeft, previous: current.left.current },
          right: { current: nextRight, previous: current.right.current },
        };
      });

      cleanupTimer = window.setTimeout(() => {
        setImages((current) => ({
          left: { ...current.left, previous: null },
          right: { ...current.right, previous: null },
        }));
      }, 1500);
      rotationTimer = window.setTimeout(rotate, 9200);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(rotationTimer);
        rotationTimer = window.setTimeout(rotate, 1800);
      }
    };

    rotationTimer = window.setTimeout(rotate, 7200);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(rotationTimer);
      window.clearTimeout(cleanupTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div className={`eg-student-ambient eg-student-ambient--${variant}`} aria-hidden="true">
      <div className="eg-student-ambient__wing eg-student-ambient__wing--left">
        {images.left.previous && <img key={`left-out-${images.left.previous}`} className="eg-student-ambient__image eg-student-ambient__image--outgoing" src={images.left.previous} alt="" />}
        <img key={`left-current-${images.left.current}`} className="eg-student-ambient__image eg-student-ambient__image--current" src={images.left.current} alt="" />
        <span className="eg-student-ambient__wash" />
      </div>
      <div className="eg-student-ambient__wing eg-student-ambient__wing--right">
        {images.right.previous && <img key={`right-out-${images.right.previous}`} className="eg-student-ambient__image eg-student-ambient__image--outgoing" src={images.right.previous} alt="" />}
        <img key={`right-current-${images.right.current}`} className="eg-student-ambient__image eg-student-ambient__image--current" src={images.right.current} alt="" />
        <span className="eg-student-ambient__wash" />
      </div>
    </div>
  );
}
