import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { proctoringService } from '../../services/proctoring';

export default function ExamSecurityGuard({ attemptId }: { attemptId: string }) {
  const [maskScreen, setMaskScreen] = useState(false);
  const lastReportRef = useRef<Record<string, number>>({});
  const maskTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const report = (eventType: string, message: string, severity: 'WARNING' | 'HIGH' = 'WARNING') => {
      const now = Date.now();
      if (now - (lastReportRef.current[eventType] ?? 0) < 8_000) return;
      lastReportRef.current[eventType] = now;
      void proctoringService.createEvent({ attemptId, eventType, severity, message }).catch((error) => {
        console.warn(`Unable to record ${eventType}:`, error);
      });
    };

    const withinExam = (target: EventTarget | null) => {
      const node = target instanceof Node ? target : null;
      const element = node instanceof Element ? node : node?.parentElement;
      return Boolean(element?.closest('.exam-shell'));
    };
    const isEditable = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

    const onCopy = (event: ClipboardEvent) => {
      const selectedNode = window.getSelection()?.anchorNode ?? null;
      if ((!withinExam(event.target) && !withinExam(selectedNode)) || isEditable(event.target)) return;
      event.preventDefault();
      report('COPY_ATTEMPT', 'A copy action was attempted while the examination question area was active.');
    };
    const onCut = (event: ClipboardEvent) => {
      const selectedNode = window.getSelection()?.anchorNode ?? null;
      if ((!withinExam(event.target) && !withinExam(selectedNode)) || isEditable(event.target)) return;
      event.preventDefault();
      report('CUT_ATTEMPT', 'A cut action was attempted while the examination question area was active.');
    };
    const onContextMenu = (event: MouseEvent) => {
      if (!withinExam(event.target)) return;
      event.preventDefault();
      report('CONTEXT_MENU_ATTEMPT', 'The context menu was blocked during the examination.');
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // This guard only mounts on the live exam route, so screenshot/print
      // shortcuts are checked even when keyboard focus is on the page body.
      const key = event.key.toLowerCase();
      const captureShortcut = key === 'printscreen'
        || (event.metaKey && event.shiftKey && ['3', '4', '5', 's'].includes(key));
      if (captureShortcut) {
        event.preventDefault();
        setMaskScreen(true);
        if (maskTimerRef.current !== null) window.clearTimeout(maskTimerRef.current);
        maskTimerRef.current = window.setTimeout(() => {
          if (active) setMaskScreen(false);
        }, 1400);
        report('SCREEN_CAPTURE_SHORTCUT', 'A supported screenshot keyboard shortcut was detected. The examination view was temporarily obscured.', 'HIGH');
        return;
      }
      if ((event.ctrlKey || event.metaKey) && ['p', 's'].includes(key)) {
        event.preventDefault();
        report('PRINT_OR_SAVE_ATTEMPT', 'Printing or saving the examination page was blocked.');
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        report('EXAM_TAB_HIDDEN', 'The examination page was moved to the background or the tab was switched.');
      }
    };
    const onBeforePrint = () => document.body.classList.add('exam-print-blocked');
    const onAfterPrint = () => document.body.classList.remove('exam-print-blocked');

    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCut, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      active = false;
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('cut', onCut, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.classList.remove('exam-print-blocked');
      if (maskTimerRef.current !== null) window.clearTimeout(maskTimerRef.current);
    };
  }, [attemptId]);

  if (!maskScreen) return null;
  return <div className="exam-capture-mask" role="alert" aria-live="assertive">
    <div><ShieldCheck size={34} /><AlertTriangle size={21} /><strong>Screen capture shortcut detected</strong><span>Your examination view has been temporarily obscured. This activity has been recorded.</span></div>
  </div>;
}
