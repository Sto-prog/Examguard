import { useEffect, useRef, useState } from 'react';

export default function ExamTimer({ deadline, onExpire }: { deadline: string; onExpire: () => void }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000)));
  const onExpireRef = useRef(onExpire);
  const expiredDeadlineRef = useRef<string | null>(null);
  onExpireRef.current = onExpire;

  useEffect(() => {
    const update = () => setRemaining(Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  useEffect(() => {
    if (remaining === 0 && expiredDeadlineRef.current !== deadline) {
      expiredDeadlineRef.current = deadline;
      onExpireRef.current();
    }
  }, [remaining, deadline]);

  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  return <div className={`exam-timer ${remaining < 300 ? 'timer-warning' : ''}`}><span>TIME REMAINING</span><strong>{[hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')}</strong></div>;
}
