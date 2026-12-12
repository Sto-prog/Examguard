import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTheme } from './ThemeContext';

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Pull cord to switch to daylight mode' : 'Pull cord to switch to dark mode';

  const [pullOffset, setPullOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const startYRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const toggledInGestureRef = useRef(false);

  function triggerSpringPull() {
    setSnapping(true);
    setPullOffset(18);
    window.setTimeout(() => {
      toggleTheme();
      setPullOffset(0);
    }, 150);
    window.setTimeout(() => {
      setSnapping(false);
    }, 520);
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startYRef.current = event.clientY;
    didDragRef.current = false;
    toggledInGestureRef.current = false;
    setDragging(true);
    setSnapping(false);
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (startYRef.current === null) return;
    const delta = Math.max(0, Math.min(26, event.clientY - startYRef.current));
    if (delta > 3) didDragRef.current = true;
    setPullOffset(delta);
    if (delta >= 16 && !toggledInGestureRef.current) {
      toggledInGestureRef.current = true;
      toggleTheme();
    }
  }

  function handlePointerEnd(event: PointerEvent<HTMLButtonElement>) {
    if (startYRef.current === null) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const wasDrag = didDragRef.current;
    const alreadyToggled = toggledInGestureRef.current;
    startYRef.current = null;
    setDragging(false);

    if (!wasDrag) {
      triggerSpringPull();
      return;
    }

    if (!alreadyToggled && pullOffset >= 10) {
      toggleTheme();
    }
    setSnapping(true);
    setPullOffset(0);
    window.setTimeout(() => setSnapping(false), 460);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      triggerSpringPull();
    }
  }

  return (
    <button
      type="button"
      className={`theme-toggle pull-cord-toggle ${dark ? 'is-dark' : 'is-light'} ${dragging ? 'is-dragging' : ''} ${snapping ? 'is-snapping' : ''} ${className}`.trim()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      title={label}
      aria-label={label}
      aria-pressed={dark}
      style={{ '--eg-cord-pull': `${pullOffset}px` } as React.CSSProperties}
    >
      <span className="pull-cord-fixture" aria-hidden="true">
        <span className="pull-cord-cap" />
        <span className="pull-cord-bulb">
          <span className="pull-cord-filament" />
        </span>
      </span>
      <span className="pull-cord-assembly" aria-hidden="true">
        <span className="pull-cord-string" />
        <span className="pull-cord-bead" />
        <span className="pull-cord-knob" />
      </span>
    </button>
  );
}
