import { useEffect } from 'react';

const revealSelector = [
  '.landing-shell .hero-copy > *',
  '.landing-shell .hero-panel',
  '.landing-highlights > article',
  '.auth-art-panel',
  '.auth-card',
  '.main-content > .stat-grid',
  '.main-content > .stat-grid > .stat-card',
  '.main-content > .admin-user-summary > *',
  '.main-content > .admin-landing-grid > *',
  '.main-content > .admin-grid > *',
  '.main-content > .admin-academic-intro',
  '.main-content > .cod-hero',
  '.main-content > .content-card',
  '.main-content > .teaching-unit-cards > .teaching-unit-card',
  '.main-content > .question-bank-layout > .question-bank-actions',
  '.main-content .bank-question-form',
  '.main-content > .marking-layout > .marking-sidebar',
  '.main-content > .results-hero',
  '.main-content .admin-account-row',
  '.main-content .catalog-school',
  '.main-content .cod-programme-block',
  '.main-content .cod-student-row',
  '.main-content .record-row',
  '.main-content .bank-question-card',
  '.main-content .marking-exam-card',
  '.main-content .marking-student',
  '.main-content .marking-question',
  '.main-content .result-row',
  '.main-content .approval-record',
  '.main-content .profile-settings-layout > *',
  '.main-content .profile-review-history article',
  '.main-content .live-room-card',
  '.main-content .participant-tile',
  '.exam-workspace > *',
  '.exam-question-column > *',
  '.exam-sidebar > *',
].join(',');

const magneticSelector = '.primary-button, .role-card, .theme-toggle, .notification-trigger, .admin-landing-card, .teaching-unit-card';

export default function MotionSystem() {
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (reduceMotion) return;

    const observed = new Set<HTMLElement>();
    const magneticHandlers = new Map<HTMLElement, (event: PointerEvent) => void>();
    const resetHandlers = new Map<HTMLElement, () => void>();
    const crosshairSelector = '.auth-art-panel, .question-bank-hero, .cod-hero, .admin-academic-intro';

    const revealElement = (element: HTMLElement) => {
      element.classList.add('is-visible');
      intersection?.unobserve(element);
    };

    let intersection: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      intersection = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          revealElement(entry.target as HTMLElement);
        });
      }, { threshold: 0.01, rootMargin: '0px 0px 40px 0px' });
    }

    const attach = () => {
      observed.forEach((element) => {
        if (element.isConnected) return;
        intersection?.unobserve(element);
        element.classList.remove('eg-motion-item', 'is-visible');
        element.style.removeProperty('--eg-motion-delay');
        observed.delete(element);
      });
      magneticHandlers.forEach((handler, element) => {
        if (element.isConnected) return;
        element.removeEventListener('pointermove', handler);
        const reset = resetHandlers.get(element);
        if (reset) element.removeEventListener('pointerleave', reset);
        element.classList.remove('eg-magnetic-item');
        element.style.removeProperty('--eg-magnetic-x');
        element.style.removeProperty('--eg-magnetic-y');
        magneticHandlers.delete(element);
        resetHandlers.delete(element);
      });

      document.querySelectorAll<HTMLElement>(revealSelector).forEach((element) => {
        if (observed.has(element)) return;
        observed.add(element);
        const siblingIndex = element.parentElement ? Array.from(element.parentElement.children).indexOf(element) : 0;
        element.style.setProperty('--eg-motion-delay', `${Math.min(Math.max(siblingIndex, 0), 6) * 42}ms`);
        element.classList.add('eg-motion-item');
        const rect = element.getBoundingClientRect();
        const isInOrAboveViewport = rect.top < window.innerHeight && rect.bottom > 0;
        const isTallerThanViewport = rect.height >= window.innerHeight * 0.85 && rect.top < window.innerHeight;
        if (!intersection || isInOrAboveViewport || isTallerThanViewport) {
          requestAnimationFrame(() => revealElement(element));
        } else {
          intersection.observe(element);
        }
      });

      document.querySelectorAll<HTMLElement>(crosshairSelector).forEach((element) => element.classList.add('eg-crosshair'));

      if (!finePointer) return;
      document.querySelectorAll<HTMLElement>(magneticSelector).forEach((element) => {
        if (magneticHandlers.has(element)) return;
        element.classList.add('eg-magnetic-item');
        const onMove = (event: PointerEvent) => {
          const rect = element.getBoundingClientRect();
          const x = (event.clientX - rect.left) / Math.max(rect.width, 1) - .5;
          const y = (event.clientY - rect.top) / Math.max(rect.height, 1) - .5;
          element.style.setProperty('--eg-magnetic-x', `${Math.max(-3, Math.min(3, x * 6))}px`);
          element.style.setProperty('--eg-magnetic-y', `${Math.max(-3, Math.min(3, y * 6))}px`);
        };
        const onLeave = () => {
          element.style.setProperty('--eg-magnetic-x', '0px');
          element.style.setProperty('--eg-magnetic-y', '0px');
        };
        element.addEventListener('pointermove', onMove, { passive: true });
        element.addEventListener('pointerleave', onLeave);
        magneticHandlers.set(element, onMove);
        resetHandlers.set(element, onLeave);
      });
    };

    attach();
    const root = document.getElementById('root') ?? document.body;
    const mutations = new MutationObserver(() => attach());
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      intersection?.disconnect();
      magneticHandlers.forEach((handler, element) => element.removeEventListener('pointermove', handler));
      resetHandlers.forEach((handler, element) => element.removeEventListener('pointerleave', handler));
      observed.forEach((element) => {
        element.classList.remove('eg-motion-item', 'is-visible');
        element.style.removeProperty('--eg-motion-delay');
      });
      document.querySelectorAll<HTMLElement>(crosshairSelector).forEach((element) => element.classList.remove('eg-crosshair'));
      magneticHandlers.forEach((_handler, element) => {
        element.classList.remove('eg-magnetic-item');
        element.style.removeProperty('--eg-magnetic-x');
        element.style.removeProperty('--eg-magnetic-y');
      });
    };
  }, []);

  return null;
}
