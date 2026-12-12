import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface CollapsibleSectionProps {
  title: string;
  kicker?: string;
  subtitle?: string;
  badge?: ReactNode;
  headerRight?: ReactNode;
  defaultOpen?: boolean;
  variant?: 'parent' | 'nested';
  className?: string;
  children: ReactNode;
}

export default function CollapsibleSection({
  title,
  kicker,
  subtitle,
  badge,
  headerRight,
  defaultOpen = true,
  variant = 'parent',
  className = '',
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [isAnimating, setIsAnimating] = useState(false);

  const rootClass =
    variant === 'nested'
      ? `cod-collapsible cod-collapsible-nested ${open ? 'is-open' : 'is-collapsed'} ${className}`.trim()
      : `content-card cod-collapsible cod-collapsible-parent ${open ? 'is-open' : 'is-collapsed'} ${className}`.trim();

  function handleToggle() {
    setIsAnimating(true);
    setOpen((prev) => !prev);
  }

  return (
    <section className={rootClass}>
      <div className="cod-collapsible-header">
        <button
          type="button"
          className="cod-collapsible-toggle"
          aria-expanded={open}
          onClick={handleToggle}
        >
          <motion.span
            className="cod-collapsible-chevron"
            aria-hidden="true"
            animate={{ rotate: open ? 0 : -90 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <ChevronDown size={16} />
          </motion.span>
          <div className="cod-collapsible-titles">
            {kicker && <span className="section-kicker">{kicker}</span>}
            <div className="cod-collapsible-title-row">
              {variant === 'parent' ? <h2>{title}</h2> : <h3>{title}</h3>}
              {badge && <span className="cod-collapsible-badge">{badge}</span>}
            </div>
            {subtitle && open && <p className="cod-collapsible-subtitle">{subtitle}</p>}
          </div>
        </button>

        {headerRight && (
          <div className="cod-collapsible-right" onClick={(e) => e.stopPropagation()}>
            {headerRight}
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="collapsible-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={() => setIsAnimating(false)}
            style={{ overflow: open && !isAnimating ? 'visible' : 'hidden' }}
          >
            <div className="cod-collapsible-body">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
